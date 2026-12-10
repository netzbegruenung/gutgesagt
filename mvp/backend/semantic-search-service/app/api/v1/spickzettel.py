"""
Spickzettel im Konto (Schalter ``spickzettel_konto``, wirkt nur mit ``haeppchen``;
GLOSSARY.md "Spickzettel", ADR 0007 Ergaenzung 10.12.2026, Jura 10.12.2026).

Dieselbe Linie wie ``haeppchen_geuebt``: Im Konto gespeichert wird nur mit
Art.-9-Einwilligung, ohne eigenen Knopf; ohne sie bleibt der Spickzettel im Browser
(haeppchen/haeppchen-geraet.ts im Frontend). Spielgefuehl "Aus" aendert nichts, der
Spickzettel ist Lernhilfe und kein Spiel. Gespeichert werden je Eintrag Kennung,
Haeppchen (Woche, Art) und Tag, kein Text; Regel, Masche und beste Antwort kommen beim
Lesen aus dem freigegebenen Haeppchen.

- ``GET ""``: der eigene Spickzettel; ohne Schalter 200 mit ``aktiv: false`` (die Seite
  fragt selbst, ein 404 je Abruf fiele im Gateway auf), mit Schalter ohne Einwilligung 403.
- ``PUT /{woche}/{art}``: nach einem geschafften Haeppchen; 404 ohne freigegebenes
  Haeppchen.
- ``POST /uebernahme``: Regeln aus dem Browser mit einem Klick uebernehmen (hoechstens
  UEBERNAHME_MAX auf einmal). Wer "Nein" sagt, ruft nichts auf; der Browser behaelt seine.
- ``DELETE /{woche}/{art}``: "Entfernen", auch ohne Einwilligung und ohne Schalter offen
  wie jedes Zuruecknehmen.
- ``GET /datenschutz``: ohne Anmeldung, ob der Absatz der Datenschutzerklaerung steht
  (Schalter an oder Eintraege gespeichert), wie bei der Merkliste.

Geloescht wird ausserdem beim Widerruf der Art.-9-Einwilligung (in derselben Transaktion,
services/art9_einwilligung_service.py), mit dem Haeppchen (HaeppchenRepository.loeschen)
und mit dem Konto (person_loeschen.sql).
"""

import asyncio
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import get_settings, require_art9_einwilligung, require_user
from repositories.spickzettel_repository import (
    SpickzettelRepository,
    get_spickzettel_repository,
)
from services.haeppchen_service import (
    ARTEN,
    get_haeppchen_service,
    heute_berlin,
    spickzettel_regel,
)
from services.schalter_service import schalter_wirksam

logger = get_logger(__name__)

router = APIRouter()

SCHALTER = "spickzettel_konto"
# Mehr Regeln haelt auch der Browser nicht (REGELN_MAX im Frontend)
UEBERNAHME_MAX = 100


class HaeppchenVerweis(BaseModel):
    model_config = ConfigDict(extra="forbid")

    woche: date
    art: str


class UebernahmeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    haeppchen: List[HaeppchenVerweis] = Field(max_length=UEBERNAHME_MAX)


class UebernahmeResponse(BaseModel):
    # Wie viele davon es als freigegebenes Haeppchen gibt (jetzt im Konto)
    uebernommen: int


class SpickzettelKontoEintrag(BaseModel):
    woche: date
    art: str
    # Tag, an dem die Regel ins Konto kam
    tag: date
    regel: str
    antwort: str
    masche: Optional[str] = None
    masche_motiv: Optional[str] = None


class SpickzettelResponse(BaseModel):
    # false: Schalter aus; dann ist die Liste leer und nichts gefragt
    aktiv: bool = True
    eintraege: List[SpickzettelKontoEintrag] = []


class DatenschutzResponse(BaseModel):
    aktiv: bool
    # Ob irgendein Spickzettel im Konto Eintraege hat
    gespeichert: bool


def _wirksam(settings: Optional[Settings] = None) -> bool:
    return schalter_wirksam(SCHALTER, settings)


def _spickzettel(
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
) -> SpickzettelRepository:
    """Ohne Schalter 404, vor der Art.-9-Pruefung: dann fragt nichts die Datenbank."""
    if not _wirksam(settings):
        raise HTTPException(status_code=404, detail="Not found")
    return get_spickzettel_repository()


def spickzettel_angeboten(
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
) -> Optional[SpickzettelRepository]:
    """
    Fuer den Abruf: ohne Schalter None statt 404; mit Schalter erst die Sperre ohne
    Einwilligung (403). tests/unit/api/test_art9_einwilligung_api.py zaehlt diese
    Abhaengigkeit als Sperre.
    """
    if not _wirksam(settings):
        return None
    require_art9_einwilligung(current_user)
    return get_spickzettel_repository()


def _art_pruefen(art: str) -> None:
    if art not in ARTEN:
        raise HTTPException(status_code=422, detail="Unbekannte Art.")


@router.get("/datenschutz", response_model=DatenschutzResponse)
async def datenschutz(settings: Settings = Depends(get_settings)):
    """
    Fuer die Datenschutzerklaerung, ohne Anmeldung: Der Absatz steht, solange der Schalter
    an ist oder Eintraege gespeichert sind. Kann die Datenbank nicht antworten, gilt
    "gespeichert": lieber ein Absatz zu viel als einer zu wenig.
    """
    if await asyncio.to_thread(_wirksam, settings):
        return DatenschutzResponse(aktiv=True, gespeichert=True)
    try:
        gespeichert = await asyncio.to_thread(
            get_spickzettel_repository().gibt_eintraege
        )
    except Exception as e:
        logger.warning(f"Spickzettel privacy state not read: {type(e).__name__}")
        gespeichert = True
    return DatenschutzResponse(aktiv=False, gespeichert=gespeichert)


@router.get("", response_model=SpickzettelResponse)
async def lesen(
    current_user: str = Depends(require_user),
    spickzettel: Optional[SpickzettelRepository] = Depends(spickzettel_angeboten),
) -> SpickzettelResponse:
    """Der eigene Spickzettel im Konto, zuletzt hineingekommen zuerst."""
    if spickzettel is None:
        return SpickzettelResponse(aktiv=False)
    try:
        zeilen = await asyncio.to_thread(spickzettel.liste, current_user)
    except Exception as e:
        logger.error(
            f"Spickzettel von {log_pseudonym(current_user)} nicht gelesen: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    eintraege = []
    for z in zeilen:
        r = spickzettel_regel(z.inhalt)
        if r is None:
            continue
        eintraege.append(
            SpickzettelKontoEintrag(
                woche=z.woche,
                art=z.art,
                tag=z.tag,
                regel=r.regel,
                antwort=r.antwort,
                masche=r.masche,
                masche_motiv=r.masche_motiv,
            )
        )
    return SpickzettelResponse(eintraege=eintraege)


async def _eintragen(
    spickzettel: SpickzettelRepository, user_id: str, haeppchen: List[HaeppchenVerweis]
) -> int:
    for h in haeppchen:
        _art_pruefen(h.art)
    bis = get_haeppchen_service().diese_woche()
    try:
        gefunden = await asyncio.to_thread(
            spickzettel.eintragen,
            user_id,
            [(h.woche, h.art) for h in haeppchen],
            bis,
            heute_berlin(),
        )
    except Exception as e:
        logger.error(
            f"Spickzettel von {log_pseudonym(user_id)} nicht geschrieben: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return len(gefunden)


@router.put("/{woche}/{art}", status_code=204)
async def merken(
    woche: date,
    art: str,
    current_user: str = Depends(require_user),
    spickzettel: SpickzettelRepository = Depends(_spickzettel),
    _einwilligung: None = Depends(require_art9_einwilligung),
) -> Response:
    """Die Regel eines geschafften Haeppchens ins Konto; schon drin: nichts Neues."""
    anzahl = await _eintragen(
        spickzettel, current_user, [HaeppchenVerweis(woche=woche, art=art)]
    )
    if not anzahl:
        raise HTTPException(status_code=404, detail="Häppchen nicht gefunden.")
    return Response(status_code=204)


@router.post("/uebernahme", response_model=UebernahmeResponse)
async def uebernehmen(
    anfrage: UebernahmeRequest,
    current_user: str = Depends(require_user),
    spickzettel: SpickzettelRepository = Depends(_spickzettel),
    _einwilligung: None = Depends(require_art9_einwilligung),
) -> UebernahmeResponse:
    """Regeln aus dem Browser ins Konto; unbekannte Haeppchen fallen still weg."""
    anzahl = await _eintragen(spickzettel, current_user, anfrage.haeppchen)
    return UebernahmeResponse(uebernommen=anzahl)


@router.delete("/{woche}/{art}", status_code=204)
async def entfernen(
    woche: date,
    art: str,
    current_user: str = Depends(require_user),
) -> Response:
    """
    "Entfernen": einen Eintrag loeschen; war er nicht drin, ebenso 204. Ohne Einwilligung
    und ohne Schalter offen wie jedes Zuruecknehmen.
    """
    _art_pruefen(art)
    try:
        await asyncio.to_thread(
            get_spickzettel_repository().entfernen, current_user, woche, art
        )
    except Exception as e:
        logger.error(
            f"Entfernen aus dem Spickzettel von {log_pseudonym(current_user)} "
            f"gescheitert: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return Response(status_code=204)
