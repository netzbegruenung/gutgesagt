"""
``GET /api/v1/metrics/wochenzahlen`` (nur Admins): neue Beitraege, Einwuerfe, Saetze und
geuebte Haeppchen je Kalenderwoche (services/wochenzahlen_service.py). Nur Zahlen.
"""

from dataclasses import asdict
from datetime import date
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.fehler import INTERNER_FEHLER
from core.logging import get_logger
from dependencies import get_wochenzahlen_service, require_admin
from services.wochenzahlen_service import WochenzahlenService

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


@router.get("/wochenzahlen", response_model=WochenzahlenResponse)
async def wochenzahlen(
    admin_user: str = Depends(require_admin),
    dienst: WochenzahlenService = Depends(get_wochenzahlen_service),
) -> WochenzahlenResponse:
    try:
        zeilen = await dienst.wochen()
    except Exception as e:
        logger.error(f"Wochenzahlen nicht gelesen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return WochenzahlenResponse(
        wochen=[WochenzahlResponse(**asdict(z)) for z in zeilen]
    )
