"""
``GET /api/v1/metrics/einstieg`` (nur Admins): gerundete Summen, wie weit neue Konten
kommen (services/einstiegs_auswertung_service.py). Ist der Schalter ``mehr_auswertung``
aus, wird nichts gerechnet.
"""

from dataclasses import asdict
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger
from dependencies import get_einstiegs_auswertung_service, get_settings, require_admin
from services.einstiegs_auswertung_service import SCHALTER, EinstiegsAuswertungService
from services.schalter_service import schalter_wirksam

logger = get_logger(__name__)

router = APIRouter()


class EinstiegszeileResponse(BaseModel):
    von: date
    bis: date
    zugestimmt: Optional[int]
    eingewilligt: Optional[int]
    beigetragen: Optional[int]
    mehrtaegig: Optional[int]
    wieder: Optional[int]
    wieder_offen: bool
    median_tage: Optional[int]


class EinstiegResponse(BaseModel):
    aktiv: bool
    # Erster ausgewerteter Montag
    ab: Optional[date] = None
    zeilen: List[EinstiegszeileResponse]


@router.get("/einstieg", response_model=EinstiegResponse)
async def einstieg(
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: EinstiegsAuswertungService = Depends(get_einstiegs_auswertung_service),
) -> EinstiegResponse:
    if not schalter_wirksam(SCHALTER, settings):
        return EinstiegResponse(aktiv=False, zeilen=[])
    try:
        ab, zeilen = await dienst.auswerten()
    except Exception as e:
        logger.error(f"Einstieg nicht ausgewertet: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return EinstiegResponse(
        aktiv=True,
        ab=ab,
        zeilen=[EinstiegszeileResponse(**asdict(z)) for z in zeilen],
    )
