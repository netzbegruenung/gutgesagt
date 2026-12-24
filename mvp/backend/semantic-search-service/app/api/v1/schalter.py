"""
Schalter mit Obergrenze und Admin-Wert (#708, GLOSSARY.md "Schalter"), nur fuer
Admins: Stand aller Schalter lesen und den Admin-Wert setzen. Logik:
services/schalter_service.py.

Anteils-Schalter (#1097): ``PUT /{name}/stufe`` setzt eine der Stufen aus, intern,
haelfte (50/50), an, mit Verlauf wie das An/Aus. Die intern-Liste (nur Kennungen) pflegen
``POST /intern`` und ``DELETE /intern/{kennung}``; die Liste steht in jeder Antwort mit
dem Anzeigenamen, soweit bekannt, damit der Admin sieht, wen er eingetragen hat.
Die Widerspruchsliste (Art. 21 DSGVO, Widerspruch per Mail) pflegen ``POST /widerspruch``
(Kennung und Tag des Eingangs) und ``DELETE /widerspruch/{kennung}``.
"""

from datetime import date, datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import get_settings, require_admin
from services.einstellungen_service import (
    AKTUELLE_SAISON,
    EinstellungenService,
    UnbekannteEinstellung,
    UngueltigerWert,
    get_einstellungen_service,
)
from services.saison_service import get_saison_service
from services.anzeigename_service import get_anzeigename_service
from services.schalter_service import (
    BereichTeilweiseGesetzt,
    ObergrenzeAus,
    SchalterService,
    UnbekannteStufe,
    UnbekannterBereich,
    UnbekannterSchalter,
    get_schalter_service,
    heute_berlin,
)

logger = get_logger(__name__)

router = APIRouter()

OBERGRENZE_AUS = (
    "Der Server erlaubt diesen Schalter nicht (Umgebungsvariable aus). "
    "Einschalten geht erst, wenn die Obergrenze an ist."
)


class SchalterResponse(BaseModel):
    name: str
    erklaerung: str
    umgebungsvariable: str
    obergrenze: bool
    admin_wert: bool
    wirksam: bool
    dsfa_hinweis: Optional[str]
    # Bereich der Admin-Seite (schalter_service.GRUPPEN)
    gruppe: str
    # Hinweis steht und der Schalter ist nicht rechtlich freigegeben
    wartet_auf_recht: bool
    # Name auf der Admin-Seite
    titel: str = ""
    # Eigener Schalter, den der Bereichsschalter nicht mitsetzt
    einzeln: bool = False
    # Paket, von dem andere Schalter im Bereich abhaengen
    paket: bool = False
    # Schalter, ohne den dieser nicht wirkt
    voraussetzung: Optional[str] = None
    # Stufe: aus, intern, haelfte (50/50), an; admin_wert und wirksam meinen "an"
    stufe: str = "aus"
    # Ob intern und 50/50 gehen
    gestaffelt: bool = True
    # "release" (Release-Schalter) oder "option" (Instanz-Option)
    zweck: str


class InternEintrag(BaseModel):
    kennung: str
    # Anzeigename, soweit der Dienst ihn kennt (die Person war schon angemeldet)
    anzeigename: Optional[str] = None
    eingetragen_am: datetime


class WiderspruchEintrag(BaseModel):
    kennung: str
    anzeigename: Optional[str] = None
    # Tag, an dem der Widerspruch einging
    eingegangen_am: date


class EinstellungResponse(BaseModel):
    name: str
    erklaerung: str
    wert: str
    standard: str
    max_laenge: int
    # Warum der Wert gerade nicht gilt, etwa weil eine Saison laeuft (#782)
    hinweis: Optional[str] = None
    # True: Der Wert gilt gerade nicht, weil eine Saison ihn ersetzt; die Admin-Seite
    # klappt ihn dann zu (Rundgang 2, 28.11.2026: zwei Dinge namens "Saison")
    ersetzt: bool = False


class SchalterListeResponse(BaseModel):
    schalter: List[SchalterResponse]
    # Admin-Einstellungen mit Textwert, etwa aktuelle_saison (Teams)
    einstellungen: List[EinstellungResponse] = []
    # intern-Liste (Anteils-Schalter); Admins sind ohne Eintrag intern
    intern: List[InternEintrag] = []
    # Widerspruchsliste (Art. 21): sieht bis "an" den bisherigen Stand
    widerspruch: List[WiderspruchEintrag] = []


class EinstellungSetzenRequest(BaseModel):
    wert: str


class SchalterSetzenRequest(BaseModel):
    an: bool


class StufeSetzenRequest(BaseModel):
    stufe: str


class InternEintragenRequest(BaseModel):
    kennung: str = Field(min_length=1, max_length=255)


class WiderspruchEintragenRequest(BaseModel):
    kennung: str = Field(min_length=1, max_length=255)
    # Ohne Angabe: heute (deutsche Zeit)
    eingegangen_am: Optional[date] = None


def _service() -> SchalterService:
    return get_schalter_service()


def _einstellungen() -> EinstellungenService:
    return get_einstellungen_service()


def _ersetzt(name: str) -> bool:
    """aktuelle_saison gilt nicht, solange eine Saison die aktuelle der Teams ist."""
    return (
        name == AKTUELLE_SAISON and get_saison_service().saison_fuer_teams() is not None
    )


def _hinweis(name: str) -> Optional[str]:
    """
    Eine Saison ersetzt die Einstellung aktuelle_saison (#782): die laufende, in einer
    Luecke zwischen zwei Saisons die zuletzt beendete. Vor der ersten Saison gilt die
    Einstellung, neue Teamlinks bekommen aber schon die naechste geplante als Vorschlag.
    """
    if name != AKTUELLE_SAISON:
        return None
    saisons = get_saison_service()
    saison = saisons.saison_fuer_teams()
    if saison is not None:
        return (
            f"Gilt gerade nicht: Die Saison „{saison}“ ist die aktuelle Saison der "
            "Teams, bis die nächste beginnt (Reiter Saisons)."
        )
    naechste = saisons.vorschlag()
    if naechste is None:
        return None
    return (
        f"Gilt bis zum Beginn der Saison „{naechste}“. Neue Teamlinks bekommen "
        "schon sie als Vorschlag (Reiter Saisons)."
    )


def _intern_liste(dienst: SchalterService) -> List[InternEintrag]:
    """Die intern-Liste mit Anzeigenamen; ein Lesefehler laesst sie leer (geloggt)."""
    try:
        eintraege = dienst.intern_eintraege()
        if not eintraege:
            return []
        namen = get_anzeigename_service().namen(k for k, _ in eintraege)
    except Exception as e:
        logger.error(f"intern-Liste nicht gelesen: {type(e).__name__}", exc_info=True)
        return []
    return [
        InternEintrag(kennung=k, anzeigename=namen.get(k), eingetragen_am=am)
        for k, am in eintraege
    ]


def _widerspruch_liste(dienst: SchalterService) -> List[WiderspruchEintrag]:
    """Die Widerspruchsliste mit Anzeigenamen; ein Lesefehler laesst sie leer (geloggt)."""
    try:
        eintraege = dienst.widerspruch_eintraege()
        if not eintraege:
            return []
        namen = get_anzeigename_service().namen(k for k, _ in eintraege)
    except Exception as e:
        logger.error(
            f"Widerspruchsliste nicht gelesen: {type(e).__name__}", exc_info=True
        )
        return []
    return [
        WiderspruchEintrag(kennung=k, anzeigename=namen.get(k), eingegangen_am=tag)
        for k, tag in eintraege
    ]


def _liste(
    dienst: SchalterService,
    settings: Settings,
    einstellungen: Optional[EinstellungenService] = None,
) -> SchalterListeResponse:
    # Frisch, am Cache vorbei: Mit mehreren Replikas zeigte die Seite sonst bis zu
    # CACHE_SEKUNDEN einen alten Stand, und der Umschalter spraenge zurueck.
    einstellungen = einstellungen or get_einstellungen_service()
    return SchalterListeResponse(
        intern=_intern_liste(dienst),
        widerspruch=_widerspruch_liste(dienst),
        schalter=[
            SchalterResponse(**vars(s)) for s in dienst.stand(settings, frisch=True)
        ],
        einstellungen=[
            EinstellungResponse(
                **vars(e), hinweis=_hinweis(e.name), ersetzt=_ersetzt(e.name)
            )
            for e in einstellungen.stand(frisch=True)
        ],
    )


@router.get("", response_model=SchalterListeResponse)
def schalter_liste(
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: SchalterService = Depends(_service),
    einstellungen: EinstellungenService = Depends(_einstellungen),
) -> SchalterListeResponse:
    return _liste(dienst, settings, einstellungen)


@router.put("/einstellungen/{name}", response_model=SchalterListeResponse)
def einstellung_setzen(
    name: str,
    anfrage: EinstellungSetzenRequest,
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: SchalterService = Depends(_service),
    einstellungen: EinstellungenService = Depends(_einstellungen),
) -> SchalterListeResponse:
    """Textwert einer Einstellung setzen (etwa aktuelle_saison); 404 unbekannt, 422 ungueltig."""
    try:
        einstellungen.setzen(name, anfrage.wert, admin_user)
    except UnbekannteEinstellung:
        raise HTTPException(status_code=404, detail="Einstellung nicht gefunden")
    except UngueltigerWert:
        raise HTTPException(status_code=422, detail="Ungueltiger Wert")
    except Exception as e:
        logger.error(
            f"Einstellung {name} nicht gesetzt: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(f"Einstellung {name} gesetzt von {log_pseudonym(admin_user)}")
    return _liste(dienst, settings, einstellungen)


@router.put("/bereich/{gruppe}", response_model=SchalterListeResponse)
def bereich_setzen(
    gruppe: str,
    anfrage: SchalterSetzenRequest,
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: SchalterService = Depends(_service),
) -> SchalterListeResponse:
    """Bereichsschalter: alle Schalter des Bereichs ausser den einzelnen an oder aus."""
    try:
        geaendert = dienst.bereich_setzen(gruppe, anfrage.an, admin_user, settings)
    except UnbekannterBereich:
        raise HTTPException(status_code=404, detail="Bereich nicht gefunden")
    except BereichTeilweiseGesetzt:
        # Welche gesetzt sind, protokolliert der Dienst
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    except Exception as e:
        logger.error(
            f"Bereich {gruppe} nicht gesetzt: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(
        f"Bereich {gruppe} auf {'an' if anfrage.an else 'aus'} "
        f"({', '.join(geaendert) or 'nichts geaendert'}) "
        f"von {log_pseudonym(admin_user)}"
    )
    return _liste(dienst, settings)


@router.post("/intern", response_model=SchalterListeResponse)
def intern_eintragen(
    anfrage: InternEintragenRequest,
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: SchalterService = Depends(_service),
) -> SchalterListeResponse:
    """Eine Kennung auf die intern-Liste setzen; steht sie schon dort, aendert sich nichts."""
    kennung = anfrage.kennung.strip()
    if not kennung or kennung == "anonymous":
        raise HTTPException(status_code=422, detail="Ungueltige Kennung")
    try:
        neu = dienst.intern_eintragen(kennung, admin_user)
    except Exception as e:
        logger.error(f"intern nicht eingetragen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if neu:
        logger.info(
            f"intern: {log_pseudonym(kennung)} eingetragen von {log_pseudonym(admin_user)}"
        )
    return _liste(dienst, settings)


@router.delete("/intern/{kennung}", response_model=SchalterListeResponse)
def intern_austragen(
    kennung: str,
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: SchalterService = Depends(_service),
) -> SchalterListeResponse:
    """Eine Kennung von der intern-Liste nehmen; fehlt sie, aendert sich nichts."""
    try:
        weg = dienst.intern_austragen(kennung)
    except Exception as e:
        logger.error(f"intern nicht ausgetragen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if weg:
        logger.info(
            f"intern: {log_pseudonym(kennung)} ausgetragen von {log_pseudonym(admin_user)}"
        )
    return _liste(dienst, settings)


@router.post("/widerspruch", response_model=SchalterListeResponse)
def widerspruch_eintragen(
    anfrage: WiderspruchEintragenRequest,
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: SchalterService = Depends(_service),
) -> SchalterListeResponse:
    """Eine Kennung auf die Widerspruchsliste setzen; steht sie schon dort, bleibt der erste Tag."""
    kennung = anfrage.kennung.strip()
    if not kennung or kennung == "anonymous":
        raise HTTPException(status_code=422, detail="Ungueltige Kennung")
    heute = heute_berlin()
    tag = anfrage.eingegangen_am or heute
    if tag > heute:
        raise HTTPException(status_code=422, detail="Eingang liegt in der Zukunft")
    try:
        neu = dienst.widerspruch_eintragen(kennung, tag, admin_user)
    except Exception as e:
        logger.error(
            f"Widerspruch nicht eingetragen: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if neu:
        logger.info(
            f"Widerspruch: {log_pseudonym(kennung)} eingetragen von {log_pseudonym(admin_user)}"
        )
    return _liste(dienst, settings)


@router.delete("/widerspruch/{kennung}", response_model=SchalterListeResponse)
def widerspruch_austragen(
    kennung: str,
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: SchalterService = Depends(_service),
) -> SchalterListeResponse:
    """Eine Kennung von der Widerspruchsliste nehmen (etwa ein Versehen); fehlt sie, nichts."""
    try:
        weg = dienst.widerspruch_austragen(kennung)
    except Exception as e:
        logger.error(
            f"Widerspruch nicht ausgetragen: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if weg:
        logger.info(
            f"Widerspruch: {log_pseudonym(kennung)} ausgetragen von {log_pseudonym(admin_user)}"
        )
    return _liste(dienst, settings)


@router.put("/{name}/stufe", response_model=SchalterListeResponse)
def stufe_setzen(
    name: str,
    anfrage: StufeSetzenRequest,
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: SchalterService = Depends(_service),
) -> SchalterListeResponse:
    """Stufe setzen; unbekannter Schalter 404, ungueltige Stufe 422, ueber der Obergrenze 409."""
    try:
        dienst.stufe_setzen(name, anfrage.stufe, admin_user, settings)
    except UnbekannterSchalter:
        raise HTTPException(status_code=404, detail="Schalter nicht gefunden")
    except UnbekannteStufe:
        raise HTTPException(status_code=422, detail="Ungueltige Stufe")
    except ObergrenzeAus:
        raise HTTPException(status_code=409, detail=OBERGRENZE_AUS)
    except Exception as e:
        logger.error(
            f"Stufe von {name} nicht gesetzt: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(
        f"Schalter {name} auf Stufe {anfrage.stufe} von {log_pseudonym(admin_user)}"
    )
    return _liste(dienst, settings)


@router.put("/{name}", response_model=SchalterListeResponse)
def schalter_setzen(
    name: str,
    anfrage: SchalterSetzenRequest,
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: SchalterService = Depends(_service),
) -> SchalterListeResponse:
    """Admin-Wert setzen; Einschalten ueber die Obergrenze hinaus: 409."""
    try:
        dienst.setzen(name, anfrage.an, admin_user, settings)
    except UnbekannterSchalter:
        raise HTTPException(status_code=404, detail="Schalter nicht gefunden")
    except ObergrenzeAus:
        raise HTTPException(status_code=409, detail=OBERGRENZE_AUS)
    except Exception as e:
        logger.error(
            f"Schalter {name} nicht gesetzt: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(
        f"Schalter {name} auf {'an' if anfrage.an else 'aus'} "
        f"von {log_pseudonym(admin_user)}"
    )
    return _liste(dienst, settings)
