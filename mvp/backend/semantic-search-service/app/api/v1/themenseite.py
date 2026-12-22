"""
GET /api/v1/search/thema/{schluessel}/ueberblick: die Themenseite ueber der Liste ihrer
Aussagen (GLOSSARY.md "Themenseite", services/themenseite_service.py). Unter /search, damit
sie wie die Suche auch fuer Besucher offen ist (BFF EndpointPolicy).

Die Zahlen sind die der Gartenansicht. Aussagen ohne Antwort kommen hier nur als Zahl, ihren
Wortlaut sehen Angemeldete ueber /statement/unbeantwortet.
"""

import asyncio
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from api.v1.garten import get_gartenansicht_service
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger
from dependencies import (
    get_aufrufer,
    get_commentary_service,
    get_reference_service,
    get_statement_service,
    get_themen_aussagen_service,
    get_voting_service,
)
from domain.themen import NACH_SCHLUESSEL
from dtos.beitrag import KommentarResponse
from repositories.varianten_repository import (
    VariantenRepository,
    get_varianten_repository,
)
from services.beitrag_fuer_aufrufer import Aufrufer, fuer_aufrufer
from services.blockieren_service import blockierte_kennungen
from services.content.commentary_service import CommentaryService
from services.content.reference_service import ReferenceService
from services.content.statement_service import StatementService
from services.gartenansicht_service import Beet, GartenansichtService
from services.guete_service import guete_ergaenzen
from services.themen_aussagen_service import ThemenAussagenService
from services.themenseite_service import BesteAntwort, ThemenseiteService
from services.usage_tracking_service import get_usage_service
from services.varianten import varianten_ergaenzen
from services.voting_service import VotingService

logger = get_logger(__name__)

router = APIRouter()


class ThemaUeberblickResponse(BaseModel):
    # Aussagen mit Antwort, ihre Antworten (nur Kommentare, jede einmal) und Aussagen ohne
    # Antwort, wie in der Gartenansicht; None, wenn gerade nicht zaehlbar.
    aussagen: Optional[int] = None
    antworten: Optional[int] = None
    ohne_antwort: Optional[int] = None
    # Hoechstens drei Kommentare, je wie /content/beitrag/{id} mit user_vote und aussage.
    beste_antworten: List[Dict[str, Any]] = []


async def _guete_werte(kommentare: List[Any]) -> Dict[uuid.UUID, Optional[int]]:
    antworten = [KommentarResponse.model_validate(k) for k in kommentare]
    return {a.id: a.guete for a in await guete_ergaenzen(antworten)}


def get_themenseite_service(
    themen_aussagen: ThemenAussagenService = Depends(get_themen_aussagen_service),
    commentary_service: CommentaryService = Depends(get_commentary_service),
    statement_service: StatementService = Depends(get_statement_service),
) -> ThemenseiteService:
    return ThemenseiteService(
        themen_aussagen,
        commentary_service,
        statement_service,
        # Erst beim Aufruf: Das Repository baut beim ersten Zugriff eine Verbindung auf.
        lambda ids: get_usage_service().repository.get_usage_counts_batch(ids),
        _guete_werte,
    )


async def _karten(
    beste: List[BesteAntwort],
    aufrufer: Aufrufer,
    reference_service: ReferenceService,
    voting_service: VotingService,
    varianten: VariantenRepository,
) -> List[Dict[str, Any]]:
    if not beste:
        return []
    for b in beste:
        await reference_service.herkunft_ergaenzen(b.kommentar)
    # Alles aus PostgreSQL ist synchron: im Thread, nicht in der Schleife.
    mit_nutzung = await asyncio.to_thread(
        get_usage_service().enrich_content_with_usage,
        [b.kommentar.model_dump() for b in beste],
    )
    # Vor fuer_aufrufer: Die Guete laesst die Stimme des Autors aus (#427).
    antworten = await asyncio.to_thread(
        fuer_aufrufer,
        await guete_ergaenzen(
            [KommentarResponse.model_validate(k) for k in mit_nutzung]
        ),
        aufrufer,
    )
    await asyncio.to_thread(varianten_ergaenzen, antworten, varianten)
    stimmen = (
        await asyncio.to_thread(
            voting_service.get_user_votes_for_contents,
            aufrufer.kennung,
            [a.id for a in antworten],
        )
        if aufrufer.angemeldet
        else {}
    )
    return [
        {
            **antwort.model_dump(mode="json"),
            "user_vote": stimmen.get(str(antwort.id)),
            "aussage": {
                "id": str(b.aussage.statement_id),
                "text": b.aussage.text,
            },
        }
        for antwort, b in zip(antworten, beste)
    ]


async def _zahlen(garten: GartenansichtService, schluessel: str) -> Optional[Beet]:
    try:
        beete = await garten.beete()
    except Exception as e:
        # Nur die Zahlen im Kopf: Die Seite kommt auch ohne sie.
        logger.warning(f"Zahlen der Themenseite fehlen: {type(e).__name__}")
        return None
    return next((b for b in beete if b.schluessel == schluessel), None)


@router.get("/thema/{schluessel}/ueberblick", response_model=ThemaUeberblickResponse)
async def thema_ueberblick(
    schluessel: str,
    service: ThemenseiteService = Depends(get_themenseite_service),
    garten: GartenansichtService = Depends(get_gartenansicht_service),
    aufrufer: Aufrufer = Depends(get_aufrufer),
    reference_service: ReferenceService = Depends(get_reference_service),
    voting_service: VotingService = Depends(get_voting_service),
    varianten: VariantenRepository = Depends(get_varianten_repository),
) -> ThemaUeberblickResponse:
    if schluessel not in NACH_SCHLUESSEL:
        raise HTTPException(status_code=404, detail="Unknown Thema")
    try:
        blockiert = await asyncio.to_thread(blockierte_kennungen, aufrufer)
        beste = await service.beste(schluessel, blockiert)
        zahlen = await _zahlen(garten, schluessel)
        return ThemaUeberblickResponse(
            aussagen=zahlen.beantwortet if zahlen else None,
            antworten=zahlen.antworten if zahlen else None,
            ohne_antwort=zahlen.ohne_antwort if zahlen else None,
            beste_antworten=await _karten(
                beste, aufrufer, reference_service, voting_service, varianten
            ),
        )
    except Exception as e:
        logger.error(f"Error in /thema/ueberblick: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
