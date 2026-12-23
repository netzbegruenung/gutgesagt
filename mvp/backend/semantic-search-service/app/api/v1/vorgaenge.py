"""
``GET /api/v1/metrics/vorgaenge`` (nur Admins): wie oft ein Vorgang je Tag begonnen und
abgeschlossen wurde (services/vorgaenge_service.py). Nur Zahlen; ist der Schalter aus,
``{"aktiv": false, "zeilen": []}``. Gezaehlt wird nicht hier, sondern in den Endpunkten
der Vorgaenge.
"""

import asyncio
from dataclasses import asdict
from datetime import date
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger
from dependencies import get_settings, get_vorgaenge_service, require_admin
from services.schalter_service import schalter_wirksam
from services.vorgaenge_service import SCHALTER, VORGAENGE_TAGE, VorgaengeService

logger = get_logger(__name__)

router = APIRouter()


class VorgangTagResponse(BaseModel):
    tag: date
    vorgang: str
    angefangen: int
    fertig: int


class VorgaengeResponse(BaseModel):
    """Die letzten UTC-Tage mit Zahlen, der juengste zuerst."""

    aktiv: bool
    zeilen: List[VorgangTagResponse]


@router.get("/vorgaenge", response_model=VorgaengeResponse)
async def vorgaenge(
    tage: int = Query(30, ge=1, le=VORGAENGE_TAGE),
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: VorgaengeService = Depends(get_vorgaenge_service),
) -> VorgaengeResponse:
    if not schalter_wirksam(SCHALTER, settings):
        return VorgaengeResponse(aktiv=False, zeilen=[])
    try:
        zeilen = await asyncio.to_thread(dienst.tage, tage)
    except Exception as e:
        logger.error(f"Vorgaenge nicht gelesen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return VorgaengeResponse(
        aktiv=True, zeilen=[VorgangTagResponse(**asdict(z)) for z in zeilen]
    )
