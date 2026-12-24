"""
Erster Weg je Kampagnenwort und Tag (services/erster_weg_service.py).

- ``POST /api/v1/erster-weg`` (ohne Anmeldung): die App meldet einmal je geoeffneter
  Seite mit ``?k=<wort>`` den ersten Schritt (eine Perle des Wegweisers, gesucht, kopiert,
  gepostet). Wort und Schritt stehen nur im Body, und der Frontend-nginx schreibt fuer
  diesen Pfad keine Zugriffszeile (nginx.protokoll.conf, wie bei /api/v1/ankunft). Wer
  fragt, liest der Endpunkt nicht. Er antwortet nie 401 oder 404: Schalter aus, Wort nicht
  auf der Positivliste oder unbekannter Schritt ist ``{"gezaehlt": false}`` mit 200.
  Unbekannte Felder werden abgewiesen (422).
- ``GET /api/v1/erste-wege`` (nur Admins): Summen der letzten 30 Tage je Wort und
  Schritt, unter 5 ohne Zahl; Schalter aus ist ``{"aktiv": false, "zeilen": []}``.

Fest eingebaut seit dem 23.12.2026; Not-Aus ``SEMANTIC_SEARCH_K_ERSTER_WEG_AKTIV=false``.
"""

import asyncio
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger
from dependencies import get_ankunft_rate_limiter, get_settings, require_admin
from services.ankunft_service import kampagnenwort_pruefen
from services.erster_weg_service import (
    ANZEIGE_TAGE,
    MINDESTZAHL,
    ErsterWegService,
    get_erster_weg_service,
    schritt_pruefen,
)
from services.schalter_service import notaus_wirksam, schalter_wirksam
from utils.rate_limiter import RateLimiter

logger = get_logger(__name__)


def _wirksam(settings: Settings) -> bool:
    """Nur zusammen mit den Ankuenften: Der DSE-Satz zum ersten Weg steht im Satz der
    Ankuenfte und baut auf ihm auf."""
    return schalter_wirksam("k_ankuenfte", settings) and notaus_wirksam(
        "k_erster_weg", settings
    )


router = APIRouter()
admin_router = APIRouter()

# Eigener Schluessel in der Drosselung der Ankuenfte: ein Schluessel fuer alle, ohne
# Adresse und Person, mit eigenem Kontingent je Sekunde.
DROSSEL_SCHLUESSEL = "erster_weg"


class ErsterWegRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    k: str = Field(min_length=1, max_length=40)
    schritt: str = Field(min_length=1, max_length=40)


class ErsterWegResponse(BaseModel):
    gezaehlt: bool


@router.post("", response_model=ErsterWegResponse)
async def erster_weg(
    body: ErsterWegRequest,
    settings: Settings = Depends(get_settings),
    limiter: RateLimiter = Depends(get_ankunft_rate_limiter),
    dienst: ErsterWegService = Depends(get_erster_weg_service),
) -> ErsterWegResponse:
    """
    Einen ersten Schritt zaehlen. Mit einem Wort ausserhalb
    der Positivliste oder einem unbekannten Schritt 200 und nichts gezaehlt; ueber der
    Drosselung 429. Geloggt wird nichts zur Person, nicht das Wort und nicht der Schritt.
    """
    if not _wirksam(settings):
        return ErsterWegResponse(gezaehlt=False)
    k = kampagnenwort_pruefen(body.k, settings.kampagnenwoerter())
    schritt = schritt_pruefen(body.schritt)
    if k is None or schritt is None:
        return ErsterWegResponse(gezaehlt=False)
    if await limiter.is_rate_limited(DROSSEL_SCHLUESSEL):
        raise HTTPException(status_code=429, detail="Too many requests. Please wait.")
    try:
        await asyncio.to_thread(dienst.zaehlen, k, schritt)
    except Exception as e:
        logger.error(f"Erster Weg nicht gezaehlt: {type(e).__name__}")
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return ErsterWegResponse(gezaehlt=True)


class ErsterWegZeile(BaseModel):
    k: str
    schritt: str
    anzahl: Optional[int] = Field(
        description=f"Summe der letzten Tage; null heisst unter {MINDESTZAHL}"
    )


class ErsteWegeResponse(BaseModel):
    aktiv: bool
    tage: int = ANZEIGE_TAGE
    mindestzahl: int = MINDESTZAHL
    zeilen: List[ErsterWegZeile]


@admin_router.get("", response_model=ErsteWegeResponse)
async def erste_wege(
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: ErsterWegService = Depends(get_erster_weg_service),
) -> ErsteWegeResponse:
    """Erste Schritte je Kampagnenwort, summiert ueber die letzten 30 Tage."""
    if not _wirksam(settings):
        return ErsteWegeResponse(aktiv=False, zeilen=[])
    try:
        summen = await asyncio.to_thread(dienst.summen)
    except Exception as e:
        logger.error(f"Erste Wege nicht gelesen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return ErsteWegeResponse(
        aktiv=True,
        zeilen=[
            ErsterWegZeile(k=z.k, schritt=z.schritt, anzahl=z.anzahl) for z in summen
        ],
    )
