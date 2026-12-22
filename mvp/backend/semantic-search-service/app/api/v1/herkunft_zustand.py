"""
Zustand der Herkuenfte fuer die Auswertung auf der Seite eines Beitrags (#1094, Schalter
``herkunft_zustand``): geht, tot oder nicht pruefbar, mit dem Zeitpunkt der letzten
naechtlichen Pruefung. Oeffentlich und nur lesend (BFF: EndpointPolicy.AllowAnonymous);
hier wird nie ein Link abgerufen.

Die Seite fragt von selbst: aus antwortet er 200 mit ``aktiv: false``. Ungepruefte,
unbekannte, laenger nicht gepruefte und noch unklare Herkuenfte fehlen in der Antwort.
"""

import uuid
from datetime import datetime, timedelta, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger
from dependencies import get_settings
from domain.herkunft_einordnung import ZUSTAND_GILT_TAGE
from repositories.herkunft_pruefung_repository import (
    HerkunftPruefungRepository,
    get_herkunft_pruefung_repository,
)
from services.herkunft_pruefen import SCHALTER, SCHALTER_ZUSTAND
from services.schalter_service import notaus_wirksam, schalter_wirksam

logger = get_logger(__name__)

router = APIRouter()

HERKUENFTE_JE_ABFRAGE = 50


class ZustandDto(BaseModel):
    herkunft_id: uuid.UUID
    # geht, tot, nicht_pruefbar (domain/herkunft_einordnung.py)
    zustand: str
    geprueft_am: datetime


class HerkunftZustandResponse(BaseModel):
    aktiv: bool
    zustaende: List[ZustandDto] = []


def _repository() -> HerkunftPruefungRepository:
    return get_herkunft_pruefung_repository()


@router.get("", response_model=HerkunftZustandResponse)
def herkunft_zustand(
    id: List[uuid.UUID] = Query(..., max_length=HERKUENFTE_JE_ABFRAGE),
    settings: Settings = Depends(get_settings),
    repository: HerkunftPruefungRepository = Depends(_repository),
) -> HerkunftZustandResponse:
    # Ohne den naechtlichen Lauf ist jeder Stand veraltet
    if not notaus_wirksam(SCHALTER, settings) or not schalter_wirksam(
        SCHALTER_ZUSTAND, settings
    ):
        return HerkunftZustandResponse(aktiv=False)
    try:
        zustaende = repository.zustaende(
            id, datetime.now(timezone.utc) - timedelta(days=ZUSTAND_GILT_TAGE)
        )
    except Exception as e:
        logger.error(f"Zustand der Herkuenfte nicht gelesen: {type(e).__name__}")
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return HerkunftZustandResponse(
        aktiv=True, zustaende=[ZustandDto(**vars(z)) for z in zustaende]
    )
