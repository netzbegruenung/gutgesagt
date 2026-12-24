"""
``GET /api/v1/metrics/wochenzahlen`` (nur Admins): neue Beitraege, Einwuerfe, Saetze und
geuebte Haeppchen je Kalenderwoche, unter ``/wochenzahlen/tage`` je Tag ohne Haeppchen
(services/wochenzahlen_service.py). Nur Zahlen, ohne Aufschluesselung.
"""

from dataclasses import asdict
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from core.fehler import INTERNER_FEHLER
from core.logging import get_logger
from dependencies import get_wochenzahlen_service, require_admin
from services.wochenzahlen_service import (
    TAGE,
    TAGE_MAX,
    WOCHEN,
    WOCHEN_MAX,
    WochenzahlenService,
)

logger = get_logger(__name__)

router = APIRouter()


class WochenzahlResponse(BaseModel):
    woche_ab: date
    laeuft: bool
    beitraege: int
    einwuerfe: int
    saetze: int
    haeppchen: int


class WochenzahlenResponse(BaseModel):
    """Die letzten Kalenderwochen (Montag, UTC), die laufende zuerst."""

    wochen: List[WochenzahlResponse]


class TageszahlResponse(BaseModel):
    tag: date
    laeuft: bool
    beitraege: int
    einwuerfe: int
    saetze: int
    haeppchen: Optional[int] = None


class TageszahlenResponse(BaseModel):
    """Die letzten UTC-Tage, der heutige zuerst."""

    tage: List[TageszahlResponse]


@router.get("/wochenzahlen", response_model=WochenzahlenResponse)
async def wochenzahlen(
    wochen: int = Query(WOCHEN, ge=1, le=WOCHEN_MAX),
    admin_user: str = Depends(require_admin),
    dienst: WochenzahlenService = Depends(get_wochenzahlen_service),
) -> WochenzahlenResponse:
    try:
        zeilen = await dienst.wochen(wochen)
    except Exception as e:
        logger.error(f"Wochenzahlen nicht gelesen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return WochenzahlenResponse(
        wochen=[WochenzahlResponse(**asdict(z)) for z in zeilen]
    )


@router.get("/wochenzahlen/tage", response_model=TageszahlenResponse)
async def tageszahlen(
    tage: int = Query(TAGE, ge=1, le=TAGE_MAX),
    admin_user: str = Depends(require_admin),
    dienst: WochenzahlenService = Depends(get_wochenzahlen_service),
) -> TageszahlenResponse:
    try:
        zeilen = await dienst.tage(tage)
    except Exception as e:
        logger.error(f"Tageszahlen nicht gelesen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return TageszahlenResponse(tage=[TageszahlResponse(**asdict(z)) for z in zeilen])
