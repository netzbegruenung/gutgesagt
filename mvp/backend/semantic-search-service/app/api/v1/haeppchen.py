"""
Kontern-Haeppchen der Woche (services/haeppchen_service.py, Schalter ``haeppchen``).

- ``router`` unter /api/v1/haeppchen, ohne Anmeldung: ``GET /woche`` liefert die
  Haeppchen dieser Woche, ``{"haeppchen": [], "aktiv": false}``, solange der Schalter
  nicht wirkt. Nie 404: Die Startseite fragt bei jedem Aufruf, und ein 404 je Aufruf
  sperrte am Gateway ein ganzes Saal-WLAN (docs/ARCHITECTURE.md). Nur oeffentlicher
  Uebungstext, nichts zur Person; der Tipp wird nur im Browser ausgewertet.
  ``POST /gezaehlt`` zaehlt ein geuebtes Haeppchen als reine Wochenzahl (#935).
  ``GET /regeln`` liefert Regel, beste Antwort und Masche aller freigegebenen Haeppchen bis
  heute fuer den Reiter "Spickzettel"; welche davon im Spickzettel stehen, weiss nur der
  Browser.
- Mit Schalter ``haeppchen_punkte`` (services/haeppchen_punkte_service.py), nur
  angemeldet: ``POST /geuebt`` meldet ein zu Ende geuebtes Haeppchen (Woche, Art und ob
  der erste Tipp der beste war; nie der Tipp selbst) und antwortet mit dem eigenen
  Stand; ohne wirksamen Schalter mit 200 und ``aktiv: false``.
- Mit Schalter ``wochen_serie`` (wirkt nur mit ``haeppchen_punkte``): ``GET /serie`` liefert
  die eigene Wochen-Serie fuer die Tuer "Spielen" der Startseite, gerechnet aus den
  Punkte-Zeilen. Die Startseite fragt automatisch, nur angemeldet (das BFF laesst den Pfad
  ohne Anmeldung nicht durch, 401): immer 200, ohne Spielgefuehl ab "Nur fuer mich", ohne
  Art.-9-Einwilligung oder bei einem Lesefehler mit ``sichtbar: false``.
- ``admin_router`` unter /api/v1/moderation/haeppchen, nur Admins: Haeppchen ab dieser
  Woche mit Status lesen, je Woche und Art als Entwurf festlegen (auch ein Skript, das
  Entwuerfe schreibt), mit einem Klick freigeben (``POST .../freigabe``) und entfernen,
  dazu je Art das naechste ungelaufene Haeppchen aus dem Vorrat als Vorlage und der
  Schnellweg ``POST .../vorrat`` (aus dem Vorrat festlegen und gleich freigeben). Das geht
  auch bei Schalter aus, damit die Haeppchen vorher bereitstehen.
"""

import asyncio
from datetime import date
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict

from core.fehler import INTERNER_FEHLER, UNGUELTIGE_ANFRAGE
from core.logging import get_logger, log_pseudonym
from dependencies import (
    get_current_user_optional,
    get_haeppchen_rate_limiter,
    get_punkteflug_messer,
    require_admin,
    require_art9_einwilligung,
    require_user,
)
from utils.utc_tag import heute_utc
from repositories.haeppchen_zaehler_repository import (
    HaeppchenZaehlerRepository,
    get_haeppchen_zaehler_repository,
)
from utils.rate_limiter import RateLimiter
from domain.team_emoji import EMOJI_KATEGORIEN, EMOJI_MOTIVE
from services.haeppchen_service import (
    ARTEN,
    GRENZEN,
    Auffrischen,
    Haeppchen,
    HaeppchenService,
    HaeppchenInzwischenGeaendert,
    HaeppchenUngueltig,
    SpickzettelRegel,
    get_haeppchen_service,
)
from services.haeppchen_punkte_service import (
    MEILENSTEIN_NAME,
    MEILENSTEIN_SCHWELLE,
    HaeppchenPunkteService,
    Haeppchenstand,
    get_haeppchen_punkte_service,
    wochen_serie_wirksam,
)
from services.schalter_service import schalter_wirksam
from services.punkteflug_service import PunkteflugMesser
from domain.models.punkteflug import PunkteflugResponse

logger = get_logger(__name__)

SCHALTER = "haeppchen"

router = APIRouter()
admin_router = APIRouter()

# Grobe Grenze gegen sehr grosse Anfragen; die genaue Pruefung macht HaeppchenInhalt
ANFRAGE_MAX_BYTES = 16 * 1024

# Eigener Schluessel der Drosselung fuer das Zaehlen, ohne Adresse und Person
DROSSEL_SCHLUESSEL = "haeppchen"


class HaeppchenEintrag(BaseModel):
    woche: date
    art: str
    inhalt: Dict[str, Any]
    # Nur in der Admin-Liste aussagekraeftig: Entwurf (false) oder freigegeben
    freigegeben: bool = True
    # Aus einer Einreichung: Die App zeigt dazu den Link "Melden"
    eingereicht: bool = False
    # Montag, von dem ein Ersatz stammt (services/haeppchen_service.py _mit_ersatz): Die
    # Meldung nennt diese Woche
    ersatz_aus: Optional[date] = None


class WocheResponse(BaseModel):
    # false: Schalter haeppchen aus (statt 404, die Startseite fragt automatisch)
    aktiv: bool = True
    # Montag dieser Woche (deutsche Zeit); null bei Schalter aus
    woche: Optional[date] = None
    # In der Reihenfolge antworten, nachfragen, einladen; leer ohne Haeppchen
    haeppchen: List[HaeppchenEintrag] = []
    # Verschiedene Regeln aller Haeppchen bis heute (Spickzettel "N von M")
    regeln_gesamt: int = 0
    # Fragen zum Auffrischen aus der Vorwoche (UX-Recherche Nr. 4); leer ohne Vorwoche
    auffrischen: List["AuffrischenEintrag"] = []


class AuffrischenEintrag(BaseModel):
    art: str
    aussage: str
    masche: str
    masche_motiv: Optional[str] = None
    # Fuer den Spickzettel: die Regel des Haeppchens der Vorwoche
    regel: str
    # Die zweite Masche zur Wahl, aus frueheren Haeppchen
    andere_masche: str
    andere_motiv: Optional[str] = None


class RegelEintrag(BaseModel):
    regel: str
    antwort: str
    masche: Optional[str] = None
    masche_motiv: Optional[str] = None
    # Das neueste Haeppchen mit dieser Regel: fuer die Uebernahme in den Spickzettel im
    # Konto (api/v1/spickzettel.py). Oeffentlich wie der Rest der Liste.
    woche: Optional[date] = None
    art: Optional[str] = None


class RegelnResponse(BaseModel):
    # false: Schalter haeppchen aus (200 statt 404 wie bei /woche)
    aktiv: bool = True
    regeln: List[RegelEintrag] = []


class MotivEintrag(BaseModel):
    schluessel: str
    name: str
    kategorie: str
    stichworte: str = ""


class MotivKategorie(BaseModel):
    schluessel: str
    name: str


class AdminListeResponse(BaseModel):
    haeppchen: List[HaeppchenEintrag]
    # Aus Einreichungen, aus frueheren Wochen: nur zum Loeschen
    eingereichte_fruehere: List[HaeppchenEintrag] = []
    schalter_wirksam: bool
    # Montag dieser Woche, frueher laesst sich nichts festlegen
    woche: date
    arten: List[str]
    grenzen: Dict[str, int]
    # Je Art das naechste Haeppchen aus dem Vorrat, das noch nicht gelaufen ist (zum
    # Uebernehmen ins Formular und fuer den Schnellweg); null: Vorrat aufgebraucht
    vorlagen: Dict[str, Optional[Dict[str, Any]]]
    # Je Art, wie viele Haeppchen im Vorrat noch nicht gelaufen sind
    vorrat_uebrig: Dict[str, int] = {}
    # Motive fuer die Masche: die feste Emoji-Liste der Team-Motive
    motive: List[MotivEintrag] = []
    motiv_kategorien: List[MotivKategorie] = []


def _service() -> HaeppchenService:
    return get_haeppchen_service()


def _eintrag(h: Haeppchen) -> HaeppchenEintrag:
    return HaeppchenEintrag(
        woche=h.woche,
        art=h.art,
        inhalt=h.inhalt.model_dump(),
        freigegeben=h.freigegeben,
        eingereicht=h.eingereicht,
        ersatz_aus=h.ersatz_aus,
    )


def _liste(service: HaeppchenService) -> AdminListeResponse:
    vorrat = service.vorlagen()
    return AdminListeResponse(
        haeppchen=[_eintrag(h) for h in service.kommende()],
        eingereichte_fruehere=[_eintrag(h) for h in service.eingereichte_fruehere()],
        schalter_wirksam=schalter_wirksam(SCHALTER),
        woche=service.diese_woche(),
        arten=list(ARTEN),
        grenzen=dict(GRENZEN),
        vorlagen={art: vorlage for art, (vorlage, _) in vorrat.items()},
        vorrat_uebrig={art: uebrig for art, (_, uebrig) in vorrat.items()},
        motive=_MOTIVE,
        motiv_kategorien=_KATEGORIEN,
    )


_MOTIVE = [
    MotivEintrag(schluessel=z, name=n, kategorie=k, stichworte=st)
    for z, n, k, st in EMOJI_MOTIVE
]
_KATEGORIEN = [MotivKategorie(schluessel=k, name=n) for k, n in EMOJI_KATEGORIEN]


def _auffrischen(a: Auffrischen) -> AuffrischenEintrag:
    return AuffrischenEintrag(
        art=a.art,
        aussage=a.aussage,
        masche=a.masche,
        masche_motiv=a.masche_motiv,
        regel=a.regel,
        andere_masche=a.andere_masche,
        andere_motiv=a.andere_motiv,
    )


@router.get("/woche", response_model=WocheResponse)
async def woche(service: HaeppchenService = Depends(_service)) -> WocheResponse:
    # schalter_wirksam liest bei abgelaufenem Cache die Schalter aus der Datenbank
    if not await asyncio.to_thread(schalter_wirksam, SCHALTER):
        return WocheResponse(aktiv=False)
    # aktuelle() faengt Lesefehler selbst ab: dann keine Haeppchen statt 500
    liste, regeln = await asyncio.to_thread(service.aktuelle)
    # auffrischen() faengt Lesefehler ebenso ab; ohne Haeppchen diese Woche keins
    fragen = await asyncio.to_thread(service.auffrischen) if liste else []
    return WocheResponse(
        woche=service.diese_woche(),
        haeppchen=[_eintrag(h) for h in liste],
        regeln_gesamt=regeln,
        auffrischen=[_auffrischen(a) for a in fragen],
    )


def _regel(r: SpickzettelRegel) -> RegelEintrag:
    return RegelEintrag(
        regel=r.regel,
        antwort=r.antwort,
        masche=r.masche,
        masche_motiv=r.masche_motiv,
        woche=r.woche,
        art=r.art,
    )


@router.get("/regeln", response_model=RegelnResponse)
async def regeln(service: HaeppchenService = Depends(_service)) -> RegelnResponse:
    # Regel, beste Antwort und Masche aller freigegebenen Haeppchen bis heute, fuer den Reiter
    # "Spickzettel" in "Meine Beitraege". Nur oeffentlicher Uebungstext; der Browser
    # schickt nicht mit, welche Regeln in seinem Spickzettel stehen.
    if not await asyncio.to_thread(schalter_wirksam, SCHALTER):
        return RegelnResponse(aktiv=False)
    liste = await asyncio.to_thread(service.spickzettel_regeln)
    return RegelnResponse(regeln=[_regel(r) for r in liste])


class GezaehltRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    woche: date
    art: str


class GezaehltResponse(BaseModel):
    gezaehlt: bool


def _zaehler() -> HaeppchenZaehlerRepository:
    return get_haeppchen_zaehler_repository()


@router.post("/gezaehlt", response_model=GezaehltResponse)
async def gezaehlt(
    body: GezaehltRequest,
    service: HaeppchenService = Depends(_service),
    zaehler: HaeppchenZaehlerRepository = Depends(_zaehler),
    limiter: RateLimiter = Depends(get_haeppchen_rate_limiter),
) -> GezaehltResponse:
    """
    Messung (#935): ein geuebtes Haeppchen zaehlen, mit oder ohne Konto. Nur +1 fuer
    Woche und Art; keine Kennung, kein Tipp, keine Richtigkeit, nichts geloggt zur
    Person. Nur fuer ein freigegebenes Haeppchen dieser Woche, sonst ``gezaehlt``
    false (nie 404, wie ``/woche``). Entdoppelt wird im Browser; gegen Missbrauch die
    Drosselung im Sekundenfenster ohne Adresse (dependencies.get_haeppchen_rate_limiter).
    """
    if not await asyncio.to_thread(schalter_wirksam, SCHALTER):
        return GezaehltResponse(gezaehlt=False)
    liste, _ = await asyncio.to_thread(service.aktuelle)
    if body.woche != service.diese_woche() or body.art not in {h.art for h in liste}:
        return GezaehltResponse(gezaehlt=False)
    if await limiter.is_rate_limited(DROSSEL_SCHLUESSEL):
        raise HTTPException(status_code=429, detail="Too many requests. Please wait.")
    try:
        await asyncio.to_thread(zaehler.zaehlen, body.woche, body.art)
    except Exception as e:
        logger.error(f"Haeppchen nicht gezaehlt: {type(e).__name__}")
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    # Je Tag nur mit der Auswertung; ein Fehler kostet nur diese Zahl.
    try:
        if await asyncio.to_thread(schalter_wirksam, "mehr_auswertung"):
            await asyncio.to_thread(zaehler.zaehlen_tag, heute_utc(), body.art)
    except Exception as e:
        logger.warning(f"Haeppchen nicht je Tag gezaehlt: {type(e).__name__}")
    return GezaehltResponse(gezaehlt=True)


@admin_router.get("", response_model=AdminListeResponse)
async def liste(
    admin_user: str = Depends(require_admin),
    service: HaeppchenService = Depends(_service),
) -> AdminListeResponse:
    try:
        return await asyncio.to_thread(_liste, service)
    except Exception as e:
        logger.error(f"Haeppchen nicht gelesen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@admin_router.put("/{woche}/{art}", response_model=AdminListeResponse)
async def festlegen(
    woche: date,
    art: str,
    request: Request,
    admin_user: str = Depends(require_admin),
    service: HaeppchenService = Depends(_service),
) -> AdminListeResponse:
    # Erst die angekuendigte Laenge, dann die gelesene (Review PR #929)
    laenge = request.headers.get("content-length", "")
    if laenge.isdigit() and int(laenge) > ANFRAGE_MAX_BYTES:
        raise HTTPException(status_code=413, detail=UNGUELTIGE_ANFRAGE)
    roh = await request.body()
    if len(roh) > ANFRAGE_MAX_BYTES:
        raise HTTPException(status_code=413, detail=UNGUELTIGE_ANFRAGE)
    try:
        inhalt = await request.json()
    except Exception:
        raise HTTPException(status_code=422, detail=UNGUELTIGE_ANFRAGE)
    try:
        await asyncio.to_thread(service.setzen, woche, art, inhalt)
        ergebnis = await asyncio.to_thread(_liste, service)
    except HaeppchenUngueltig as e:
        raise HTTPException(status_code=422, detail=e.antworttext)
    except Exception as e:
        logger.error(f"Haeppchen nicht gespeichert: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(f"Haeppchen {art} festgelegt von {log_pseudonym(admin_user)}")
    return ergebnis


class FreigabeRequest(BaseModel):
    # Der Inhalt, den der Admin vor sich hatte; anders als gespeichert: 409
    inhalt: Optional[Dict[str, Any]] = None


@admin_router.post("/{woche}/{art}/freigabe", response_model=AdminListeResponse)
async def freigeben(
    woche: date,
    art: str,
    body: Optional[FreigabeRequest] = None,
    admin_user: str = Depends(require_admin),
    service: HaeppchenService = Depends(_service),
) -> AdminListeResponse:
    """Der eine Klick (#933): ein Entwurf erscheint ab jetzt."""
    try:
        await asyncio.to_thread(
            service.freigeben, woche, art, body.inhalt if body else None
        )
    except HaeppchenInzwischenGeaendert as e:
        raise HTTPException(status_code=409, detail=e.antworttext)
    except HaeppchenUngueltig as e:
        raise HTTPException(status_code=422, detail=e.antworttext)
    except Exception as e:
        logger.error(f"Haeppchen nicht freigegeben: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(f"Haeppchen {art} freigegeben von {log_pseudonym(admin_user)}")
    return await asyncio.to_thread(_liste, service)


@admin_router.post("/{woche}/{art}/vorrat", response_model=AdminListeResponse)
async def aus_vorrat(
    woche: date,
    art: str,
    admin_user: str = Depends(require_admin),
    service: HaeppchenService = Depends(_service),
) -> AdminListeResponse:
    """Schnellweg: das naechste ungelaufene Haeppchen aus dem Vorrat festlegen und freigeben."""
    try:
        await asyncio.to_thread(service.aus_vorrat_freigeben, woche, art)
    except HaeppchenInzwischenGeaendert as e:
        raise HTTPException(status_code=409, detail=e.antworttext)
    except HaeppchenUngueltig as e:
        raise HTTPException(status_code=422, detail=e.antworttext)
    except Exception as e:
        logger.error(
            f"Haeppchen nicht aus dem Vorrat freigegeben: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(
        f"Haeppchen {art} aus dem Vorrat freigegeben von {log_pseudonym(admin_user)}"
    )
    try:
        return await asyncio.to_thread(_liste, service)
    except Exception as e:
        # Freigegeben ist es; die Seite laedt die Liste selbst nach
        logger.error(
            f"Liste nach dem Schnellweg nicht geladen: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@admin_router.delete("/{woche}/{art}", status_code=204)
async def entfernen(
    woche: date,
    art: str,
    admin_user: str = Depends(require_admin),
    service: HaeppchenService = Depends(_service),
) -> Response:
    try:
        await asyncio.to_thread(service.loeschen, woche, art)
    except HaeppchenUngueltig as e:
        raise HTTPException(status_code=422, detail=e.antworttext)
    except Exception as e:
        logger.error(f"Haeppchen nicht entfernt: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(f"Haeppchen {art} entfernt von {log_pseudonym(admin_user)}")
    return Response(status_code=204)


# --- Punkte (Schalter haeppchen_punkte) ------------------------------------------


class GeuebtRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Montag der laufenden Woche, die Art und ob der erste Tipp die beste Antwort war
    # (15 statt 5 Punkte, #931); den Tipp selbst erfaehrt der Server nicht
    woche: date
    art: str
    beste: bool = False


class StandResponse(BaseModel):
    # false: Schalter haeppchen_punkte wirkt nicht (statt 404, die Startseite fragt)
    aktiv: bool = True
    # false: keine Punkte (Startkonto, Spielgefuehl "Aus" oder nie gefragt)
    sammelt: bool = False
    # Mit diesem Haeppchen neu gutgeschrieben; 0: schon gezaehlt oder sammelt nicht
    punkte_dazu: int = 0
    # Alle eigenen Punkte dieser Woche; null: nicht lesbar oder sammelt nicht
    punkte_woche: Optional[int] = None
    # Was ein Haeppchen bringt (#931): beste Wahl und Dranbleiben; 0, wenn nicht gesammelt
    punkte_beste: int = 0
    punkte_dranbleiben: int = 0
    haeppchen_gesamt: int = 0
    meilenstein_name: str = MEILENSTEIN_NAME
    meilenstein_schwelle: int = MEILENSTEIN_SCHWELLE
    meilenstein_neu: bool = False
    # Arten, die diese Woche schon fuer die Punkte zaehlen
    erledigt_diese_woche: List[str] = []
    # Flug und Level (Schalter punkteflug); null ohne Schalter oder ohne Punkte
    punkteflug: Optional[PunkteflugResponse] = None


def _punkte_service() -> HaeppchenPunkteService:
    return get_haeppchen_punkte_service()


def _stand(dienst: HaeppchenPunkteService, stand: Haeppchenstand) -> StandResponse:
    return StandResponse(
        sammelt=stand.sammelt,
        punkte_dazu=stand.punkte_dazu,
        punkte_woche=stand.punkte_woche,
        punkte_beste=dienst.punkte_fuer(True) if stand.sammelt else 0,
        punkte_dranbleiben=dienst.punkte_fuer(False) if stand.sammelt else 0,
        haeppchen_gesamt=stand.haeppchen_gesamt,
        meilenstein_neu=stand.meilenstein_neu,
        erledigt_diese_woche=stand.erledigt_diese_woche,
    )


@router.post(
    "/geuebt",
    response_model=StandResponse,
    # Geuebt zu haben, verraet wie jede Mitwirkung die Haltung: nur mit Art.-9-Einwilligung
    dependencies=[Depends(require_art9_einwilligung)],
)
async def geuebt(
    anfrage: GeuebtRequest,
    current_user: str = Depends(require_user),
    dienst: HaeppchenPunkteService = Depends(_punkte_service),
    messer: PunkteflugMesser = Depends(get_punkteflug_messer),
) -> StandResponse:
    if not await asyncio.to_thread(dienst.wirksam):
        return StandResponse(aktiv=False)
    try:
        stand = await dienst.erledigt(
            current_user, anfrage.woche, anfrage.art, anfrage.beste
        )
    except HaeppchenUngueltig as e:
        raise HTTPException(status_code=422, detail=e.antworttext)
    except Exception as e:
        logger.error(f"Haeppchen not recorded: {type(e).__name__}")
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    antwort = _stand(dienst, stand)
    if stand.sammelt:
        # Die Gutschrift kennt der Dienst: ein Abruf danach genuegt (Schalter punkteflug)
        flug = await messer.nach_gutschrift(current_user, stand.punkte_dazu)
        if flug is not None:
            antwort.punkteflug = PunkteflugResponse.aus(flug)
    return antwort


# --- Wochen-Serie (Schalter wochen_serie) -------------------------------------------


class SerieResponse(BaseModel):
    # false: Schalter wochen_serie wirkt nicht (statt 404, die Startseite fragt)
    aktiv: bool = True
    # false: ohne Anmeldung, ohne Spielgefuehl ab "Nur fuer mich", ohne Art.-9-Einwilligung,
    # Startkonto, Lesefehler
    sichtbar: bool = False
    # Wochen in Folge mit mindestens einem Haeppchen, die laufende erst, wenn geuebt
    zahl: int = 0
    # Laengste Serie in den Zeilen der letzten 400 Tage
    rekord: int = 0
    # Die Pause des Monats der laufenden Woche ist genutzt
    pause_genutzt: bool = False
    # Die letzten acht Wochen, die letzte ist die laufende: ja, pause, nein, offen
    wochen: List[str] = []


def _serie_wirksam() -> bool:
    return wochen_serie_wirksam()


@router.get("/serie", response_model=SerieResponse)
async def serie(
    current_user: Optional[str] = Depends(get_current_user_optional),
    wirksam: bool = Depends(_serie_wirksam),
    dienst: HaeppchenPunkteService = Depends(_punkte_service),
) -> SerieResponse:
    if not wirksam:
        return SerieResponse(aktiv=False)
    if not current_user:
        return SerieResponse()
    try:
        stand = await dienst.serie(current_user)
    except Exception as e:
        # Beiwerk der Startseite: ohne Serie statt 500
        logger.error(f"Haeppchen series not read: {type(e).__name__}")
        return SerieResponse()
    if stand is None:
        return SerieResponse()
    return SerieResponse(
        sichtbar=True,
        zahl=stand.zahl,
        rekord=stand.rekord,
        pause_genutzt=stand.pause_genutzt,
        wochen=list(stand.wochen),
    )
