"""
Das Netz (GLOSSARY.md "Netz", Schalter ``detail_netz``): die Aussageseite /aussage/:id
und die Nachbarn eines Beitrags fuer /beitrag/:id. Oeffentlich wie die Suche
(BFF: EndpointPolicy.AllowAnonymous), nur lesend, nichts wird gespeichert.

Die Seiten fragen automatisch: Ist der Schalter aus, antworten beide Pfade 200 mit
``aktiv: false`` (CODING_STANDARDS.md "Endpoints"); 404 nur fuer eine unbekannte oder
nicht sichtbare Aussage bzw. einen solchen Beitrag.
"""

import asyncio
import logging
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from core.fehler import INTERNER_FEHLER
from dependencies import (
    get_aussage_themen_service,
    get_statement_service,
    get_suchen_ohne_treffer_service,
    get_themen_aussagen_service,
)
from domain.themen import NACH_SCHLUESSEL
from repositories.varianten_repository import get_varianten_repository
from services.nachbarn_service import Nachbar, NachbarnService
from services.schalter_service import notaus_wirksam, schalter_wirksam
from services.suchen_ohne_treffer_service import NULL_TREFFER_ANZAHL
from services.usage_tracking_service import get_usage_service

logger = logging.getLogger(__name__)

router = APIRouter()

SCHALTER = "detail_netz"
SCHALTER_GESUCHT = "detail_netz_gesucht"


class ThemaDto(BaseModel):
    schluessel: str
    name: str
    motiv: str


class WeiterDto(BaseModel):
    """Ein Knoten der zweiten Ebene (?tiefe=2); die Kante gilt zu seinem Nachbarn."""

    id: uuid.UUID
    # "aussage" oder der Beitragstyp
    art: str
    text: str
    # antwort | variante | aehnlich | thema
    kante: str
    motiv: Optional[str] = None
    thema: Optional[ThemaDto] = None


class NachbarDto(WeiterDto):
    # Zweite Ebene: nur mit ?tiefe=2, sonst leer
    weiter: List[WeiterDto] = []


class AntwortDto(BaseModel):
    id: uuid.UUID
    content_type: str
    titel: str
    nutzung: int


class AussageDto(BaseModel):
    id: uuid.UUID
    text: str
    themen: List[ThemaDto]


class AussageNetzResponse(BaseModel):
    aktiv: bool = True
    aussage: Optional[AussageDto] = None
    # Alle sichtbaren Antworten, die beste zuerst
    antworten: List[AntwortDto] = []
    # Mehr Antworten, als die Seite nachschlaegt (ANTWORTEN_HOECHSTENS): "mehr als N"
    mehr_antworten: bool = False
    nachbarn: List[NachbarDto] = []
    # "rund N-mal ohne Antwort gesucht": nur mit detail_netz_gesucht, ab drei, ab zehn
    # auf Zehner gerundet; sonst None
    gesucht: Optional[int] = None


class BeitragNetzResponse(BaseModel):
    aktiv: bool = True
    nachbarn: List[NachbarDto] = []


def _thema(schluessel: Optional[str]) -> Optional[ThemaDto]:
    thema = NACH_SCHLUESSEL.get(schluessel) if schluessel else None
    if thema is None:
        return None
    return ThemaDto(schluessel=thema.schluessel, name=thema.name, motiv=thema.motiv)


def _weiter(n: Nachbar) -> WeiterDto:
    return WeiterDto(
        id=n.id,
        art=n.art,
        text=n.text,
        kante=n.kante,
        motiv=n.motiv,
        thema=_thema(n.thema),
    )


def _nachbar(n: Nachbar) -> NachbarDto:
    return NachbarDto(**_weiter(n).model_dump(), weiter=[_weiter(w) for w in n.weiter])


# 1: nur die Nachbarn; 2: dazu je Nachbar seine Nachbarn (leicht, gedeckelt,
# services/nachbarn_service.py NachbarnService.weiter)
TIEFE = Query(1, ge=1, le=2)


async def _zweite_ebene(service: NachbarnService, mitte: uuid.UUID, ring) -> None:
    """Eine Beigabe: Fehlt sie, bleibt die erste Ebene stehen."""
    try:
        await service.weiter(mitte, ring)
    except Exception as e:
        logger.warning(f"Second level of the Netz not readable: {type(e).__name__}")
        for n in ring:
            n.weiter = []


def gerundet(anzahl: Optional[int]) -> Optional[int]:
    """Wie der Kasten "Fangkorb diese Woche": bis neun genau, ab zehn auf Zehner."""
    if anzahl is None:
        return None
    return anzahl if anzahl < 10 else (anzahl + 5) // 10 * 10


def get_nachbarn_service() -> NachbarnService:
    statement_service = get_statement_service()
    themen = get_aussage_themen_service(statement_service)
    themen_aussagen = get_themen_aussagen_service(statement_service)

    async def meistgenutzte(thema: str, hoechstens: int):
        rangliste, _ = await themen_aussagen.meistgenutzte(thema, hoechstens)
        return rangliste

    return NachbarnService(
        statement_service,
        themen.themen_von,
        meistgenutzte,
        # Erst beim Aufruf: Das Repository baut beim ersten Zugriff eine Verbindung auf.
        lambda ids: get_usage_service().repository.get_usage_counts_batch(ids),
        get_varianten_repository(),
    )


@router.get("/aussage/{aussage_id}", response_model=AussageNetzResponse)
async def aussage_netz(
    aussage_id: uuid.UUID, tiefe: int = TIEFE
) -> AussageNetzResponse:
    """
    Die Aussageseite: Aussage mit Themen, alle sichtbaren Antworten (die beste zuerst)
    und die Nachbarn. 404 fuer eine Aussage, die nicht kuratiert ist (auch eine
    unbeantwortete Suchanfrage, freigegeben oder nicht: Die hat keine eigene Seite).
    """
    # schalter_wirksam liest bei abgelaufenem Cache die Schalter aus der Datenbank
    if not await asyncio.to_thread(schalter_wirksam, SCHALTER):
        return AussageNetzResponse(aktiv=False)
    service = get_nachbarn_service()
    try:
        netz = await service.aussage(aussage_id)
    except Exception as e:
        logger.error(f"Error in /nachbarn/aussage: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if netz is None:
        raise HTTPException(status_code=404, detail="Aussage nicht gefunden.")
    if tiefe == 2:
        await _zweite_ebene(service, netz.id, netz.nachbarn)

    gesucht = None
    if notaus_wirksam(NULL_TREFFER_ANZAHL) and await asyncio.to_thread(
        schalter_wirksam, SCHALTER_GESUCHT
    ):
        try:
            gesucht = gerundet(
                await get_suchen_ohne_treffer_service(
                    get_statement_service()
                ).schon_gesucht(netz.id)
            )
        except Exception as e:
            # Nur das Merkmal fehlt dann
            logger.warning(f"Searches without hits not readable: {type(e).__name__}")

    return AussageNetzResponse(
        aussage=AussageDto(
            id=netz.id,
            text=netz.text,
            themen=[t for t in (_thema(s) for s in netz.themen) if t is not None],
        ),
        antworten=[
            AntwortDto(
                id=a.id, content_type=a.content_type, titel=a.titel, nutzung=a.nutzung
            )
            for a in netz.antworten
        ],
        nachbarn=[_nachbar(n) for n in netz.nachbarn],
        mehr_antworten=netz.mehr_antworten,
        gesucht=gesucht,
    )


@router.get("/beitrag/{beitrag_id}", response_model=BeitragNetzResponse)
async def beitrag_netz(
    beitrag_id: uuid.UUID, tiefe: int = TIEFE
) -> BeitragNetzResponse:
    """Die Nachbarn eines sichtbaren Beitrags: seine Aussage, Original und Varianten."""
    if not await asyncio.to_thread(schalter_wirksam, SCHALTER):
        return BeitragNetzResponse(aktiv=False)
    service = get_nachbarn_service()
    try:
        nachbarn = await service.beitrag(beitrag_id)
    except Exception as e:
        logger.error(f"Error in /nachbarn/beitrag: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if nachbarn is None:
        raise HTTPException(status_code=404, detail="Beitrag nicht gefunden.")
    if tiefe == 2:
        await _zweite_ebene(service, beitrag_id, nachbarn)
    return BeitragNetzResponse(nachbarn=[_nachbar(n) for n in nachbarn])
