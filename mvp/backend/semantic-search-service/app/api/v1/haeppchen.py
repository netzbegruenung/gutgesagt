"""
Kontern-Haeppchen der Woche (services/haeppchen_service.py, Schalter ``haeppchen``).

- ``router`` unter /api/v1/haeppchen, ohne Anmeldung: ``GET /woche`` liefert die
  Haeppchen dieser Woche, ``{"haeppchen": [], "aktiv": false}``, solange der Schalter
  nicht wirkt. Nie 404: Die Startseite fragt bei jedem Aufruf, und ein 404 je Aufruf
  sperrte am Gateway ein ganzes Saal-WLAN (docs/ARCHITECTURE.md). Nur oeffentlicher
  Uebungstext, nichts zur Person; der Tipp wird nur im Browser ausgewertet.
- ``admin_router`` unter /api/v1/moderation/haeppchen, nur Admins: Haeppchen ab dieser
  Woche lesen, je Woche und Art festlegen und entfernen, dazu der Startinhalt als
  Vorlage. Das geht auch bei Schalter aus, damit die Haeppchen vorher bereitstehen.
"""

import asyncio
from datetime import date
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from core.fehler import INTERNER_FEHLER, UNGUELTIGE_ANFRAGE
from core.logging import get_logger, log_pseudonym
from dependencies import require_admin
from services.haeppchen_service import (
    ARTEN,
    GRENZEN,
    STARTINHALT,
    Haeppchen,
    HaeppchenService,
    HaeppchenUngueltig,
    get_haeppchen_service,
)
from services.schalter_service import schalter_wirksam

logger = get_logger(__name__)

SCHALTER = "haeppchen"

router = APIRouter()
admin_router = APIRouter()

# Grobe Grenze gegen sehr grosse Anfragen; die genaue Pruefung macht HaeppchenInhalt
ANFRAGE_MAX_BYTES = 16 * 1024


class HaeppchenEintrag(BaseModel):
    woche: date
    art: str
    inhalt: Dict[str, Any]


class WocheResponse(BaseModel):
    # false: Schalter haeppchen aus (statt 404, die Startseite fragt automatisch)
    aktiv: bool = True
    # Montag dieser Woche (deutsche Zeit); null bei Schalter aus
    woche: Optional[date] = None
    # In der Reihenfolge antworten, nachfragen, einladen; leer ohne Haeppchen
    haeppchen: List[HaeppchenEintrag] = []
    # Verschiedene Regeln aller Haeppchen bis heute (Spickzettel "N von M")
    regeln_gesamt: int = 0


class AdminListeResponse(BaseModel):
    haeppchen: List[HaeppchenEintrag]
    schalter_wirksam: bool
    # Montag dieser Woche, frueher laesst sich nichts festlegen
    woche: date
    arten: List[str]
    grenzen: Dict[str, int]
    # Startinhalt je Art (Klickdummy 08.12.2026) zum Uebernehmen ins Formular
    vorlagen: Dict[str, Dict[str, Any]]


def _service() -> HaeppchenService:
    return get_haeppchen_service()


def _eintrag(h: Haeppchen) -> HaeppchenEintrag:
    return HaeppchenEintrag(woche=h.woche, art=h.art, inhalt=h.inhalt.model_dump())


def _liste(service: HaeppchenService) -> AdminListeResponse:
    return AdminListeResponse(
        haeppchen=[_eintrag(h) for h in service.kommende()],
        schalter_wirksam=schalter_wirksam(SCHALTER),
        woche=service.diese_woche(),
        arten=list(ARTEN),
        grenzen=dict(GRENZEN),
        vorlagen=STARTINHALT,
    )


@router.get("/woche", response_model=WocheResponse)
async def woche(service: HaeppchenService = Depends(_service)) -> WocheResponse:
    # schalter_wirksam liest bei abgelaufenem Cache die Schalter aus der Datenbank
    if not await asyncio.to_thread(schalter_wirksam, SCHALTER):
        return WocheResponse(aktiv=False)
    # aktuelle() faengt Lesefehler selbst ab: dann keine Haeppchen statt 500
    liste, regeln = await asyncio.to_thread(service.aktuelle)
    return WocheResponse(
        woche=service.diese_woche(),
        haeppchen=[_eintrag(h) for h in liste],
        regeln_gesamt=regeln,
    )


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
