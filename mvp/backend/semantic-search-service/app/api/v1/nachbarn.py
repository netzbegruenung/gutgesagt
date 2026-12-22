"""
Das Netz (GLOSSARY.md "Netz", Schalter ``detail_netz``): die Aussageseite /aussage/:id
und die Nachbarn eines Beitrags fuer /beitrag/:id. Oeffentlich wie die Suche
(BFF: EndpointPolicy.AllowAnonymous), nur lesend, nichts wird gespeichert. Angemeldet
fehlen die Antworten blockierter Personen (GLOSSARY.md "Blockieren").

Die Seiten fragen automatisch: Ist der Schalter aus, antworten beide Pfade 200 mit
``aktiv: false`` (CODING_STANDARDS.md "Endpoints"); 404 nur fuer eine unbekannte oder
nicht sichtbare Aussage bzw. einen solchen Beitrag.
"""

import asyncio
import logging
import time
import uuid
from typing import FrozenSet, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from core.fehler import INTERNER_FEHLER
from dependencies import (
    get_aufrufer,
    get_aussage_themen_service,
    get_statement_service,
    get_suchen_ohne_treffer_service,
    get_themen_aussagen_service,
)
from domain.themen import NACH_SCHLUESSEL
from repositories.varianten_repository import get_varianten_repository
from services.beitrag_fuer_aufrufer import Aufrufer
from services.blockieren_service import blockierte_kennungen
from services.embeddings.qdrant_embeddings_manager import get_embeddings_manager
from services.nachbarn_service import ANTWORT, AUSSAGE, Nachbar, NachbarnService
from services.schalter_service import notaus_wirksam, schalter_wirksam
from services.suchen_ohne_treffer_service import NULL_TREFFER_ANZAHL
from services.usage_tracking_service import get_usage_service

logger = logging.getLogger(__name__)

router = APIRouter()

SCHALTER = "detail_netz"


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
    # Naehe zum Knoten, an dem die Kante haengt, 0..1 (GLOSSARY "Naehe"); None ohne Anhalt
    naehe: Optional[float] = None
    # Kante "variante": Dieser Knoten ist das Original, auf dem der andere beruht (die Seite
    # zeichnet die Richtung); sonst ist er eine Variante davon
    original: bool = False


class NachbarDto(WeiterDto):
    # Zweite Ebene: nur mit ?tiefe=2, sonst leer
    weiter: List[WeiterDto] = []


class PaarDto(BaseModel):
    """Zwei gezeigte Nachbarn ohne Kante zwischen sich, die sich nah sind."""

    a: uuid.UUID
    b: uuid.UUID
    naehe: float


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
    # Starke Paare zwischen Nachbarn (beider Ebenen), die naechsten zuerst
    paare: List[PaarDto] = []
    # "rund N-mal ohne Antwort gesucht": nur mit dem Not-Aus null_treffer_anzahl, ab drei, ab zehn
    # auf Zehner gerundet; sonst None
    gesucht: Optional[int] = None


class BeitragNetzResponse(BaseModel):
    aktiv: bool = True
    nachbarn: List[NachbarDto] = []
    paare: List[PaarDto] = []
    # Das Sternbild der Aussage, auf die der Beitrag antwortet (wie /aussage/{id}, ohne
    # "gesucht"): Die Beitragsseite zeigt es mit dem Beitrag hervorgehoben. Eine Beigabe:
    # None ohne Aussage oder bei einem Fehler.
    sternbild: Optional[AussageNetzResponse] = None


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
        naehe=n.naehe,
        original=n.original,
    )


def _nachbar(n: Nachbar) -> NachbarDto:
    return NachbarDto(**_weiter(n).model_dump(), weiter=[_weiter(w) for w in n.weiter])


# 1: nur die Nachbarn; 2: dazu je Nachbar seine Nachbarn (leicht, gedeckelt,
# services/nachbarn_service.py NachbarnService.weiter)
TIEFE = Query(1, ge=1, le=2)


async def _zweite_ebene(
    service: NachbarnService, mitte: uuid.UUID, ring, ohne_antworten: bool = False
) -> None:
    """Eine Beigabe: Fehlt sie, bleibt die erste Ebene stehen."""
    try:
        if ohne_antworten:
            await service.weiter(mitte, ring, ohne_antworten=True)
        else:
            await service.weiter(mitte, ring)
    except Exception as e:
        logger.warning(f"Second level of the Netz not readable: {type(e).__name__}")
        for n in ring:
            n.weiter = []


async def _naehe(
    service: NachbarnService,
    mitte: uuid.UUID,
    mitte_art: str,
    ring,
    mitte_themen=None,
) -> List[PaarDto]:
    """
    Eine Beigabe wie die zweite Ebene: Fehlt sie, zeigt das Netz die Knoten ohne Naehe.
    Die Dauer steht im Debug-Log (Kosten der Naehe, ohne IDs).
    """
    start = time.perf_counter()
    try:
        paare = await service.naehe(mitte, mitte_art, ring, mitte_themen)
    except Exception as e:
        logger.warning(f"Naehe of the Netz not computable: {type(e).__name__}")
        for n in ring:
            n.naehe = None
            for w in n.weiter:
                w.naehe = None
        return []
    logger.debug(
        f"Naehe of the Netz: {1 + sum(1 + len(n.weiter) for n in ring)} nodes, "
        f"{len(paare)} pairs, {(time.perf_counter() - start) * 1000:.1f} ms"
    )
    return [PaarDto(a=p.a, b=p.b, naehe=p.naehe) for p in paare]


def gerundet(anzahl: Optional[int]) -> Optional[int]:
    """Wie der Kasten "Fangkorb diese Woche": bis neun genau, ab zehn auf Zehner."""
    if anzahl is None:
        return None
    return anzahl if anzahl < 10 else (anzahl + 5) // 10 * 10


def get_nachbarn_service(
    blockiert: FrozenSet[str] = frozenset(),
) -> NachbarnService:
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
        # Erst beim Aufruf: Der Manager startet mit dem Dienst (qdrant_lifespan).
        lambda ids: get_embeddings_manager().vektoren(ids),
        blockiert,
    )


async def _sternbild(service: NachbarnService, netz, tiefe: int) -> AussageNetzResponse:
    """Eine Aussage mit Antworten und Nachbarn, zweiter Ebene und Naehe, ohne "gesucht"."""
    if tiefe == 2:
        # Die Antworten der Mitte brauchen keine zweite Ebene: Das Sternbild zeigt sie nicht
        await _zweite_ebene(service, netz.id, netz.nachbarn, ohne_antworten=True)
    paare = await _naehe(service, netz.id, AUSSAGE, netz.nachbarn, netz.themen)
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
        paare=paare,
    )


@router.get("/aussage/{aussage_id}", response_model=AussageNetzResponse)
async def aussage_netz(
    aussage_id: uuid.UUID,
    tiefe: int = TIEFE,
    aufrufer: Aufrufer = Depends(get_aufrufer),
) -> AussageNetzResponse:
    """
    Die Aussageseite: Aussage mit Themen, alle sichtbaren Antworten (die beste zuerst)
    und die Nachbarn. 404 fuer eine Aussage, die nicht kuratiert ist (auch eine
    unbeantwortete Suchanfrage, freigegeben oder nicht: Die hat keine eigene Seite).
    """
    # schalter_wirksam liest bei abgelaufenem Cache die Schalter aus der Datenbank
    if not await asyncio.to_thread(schalter_wirksam, SCHALTER):
        return AussageNetzResponse(aktiv=False)
    service = get_nachbarn_service(
        await asyncio.to_thread(blockierte_kennungen, aufrufer)
    )
    try:
        netz = await service.aussage(aussage_id)
    except Exception as e:
        logger.error(f"Error in /nachbarn/aussage: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if netz is None:
        raise HTTPException(status_code=404, detail="Aussage nicht gefunden.")
    antwort = await _sternbild(service, netz, tiefe)

    # "N-mal gesucht" gehoert seit der Schalter-Diaet (14.12.2026) zum Paket detail_netz,
    # das oben schon gefragt ist; bleibt nur der Not-Aus
    gesucht = None
    if notaus_wirksam(NULL_TREFFER_ANZAHL):
        try:
            gesucht = gerundet(
                await get_suchen_ohne_treffer_service(
                    get_statement_service()
                ).schon_gesucht(netz.id)
            )
        except Exception as e:
            # Nur das Merkmal fehlt dann
            logger.warning(f"Searches without hits not readable: {type(e).__name__}")

    antwort.gesucht = gesucht
    return antwort


@router.get("/beitrag/{beitrag_id}", response_model=BeitragNetzResponse)
async def beitrag_netz(
    beitrag_id: uuid.UUID,
    tiefe: int = TIEFE,
    aufrufer: Aufrufer = Depends(get_aufrufer),
) -> BeitragNetzResponse:
    """
    Die Nachbarn eines sichtbaren Beitrags: seine Aussage, Original und Varianten; dazu das
    Sternbild seiner Aussage (nur bei genau einer), in dem die Beitragsseite ihn hervorhebt.
    """
    if not await asyncio.to_thread(schalter_wirksam, SCHALTER):
        return BeitragNetzResponse(aktiv=False)
    service = get_nachbarn_service(
        await asyncio.to_thread(blockierte_kennungen, aufrufer)
    )
    try:
        nachbarn = await service.beitrag(beitrag_id)
    except Exception as e:
        logger.error(f"Error in /nachbarn/beitrag: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if nachbarn is None:
        raise HTTPException(status_code=404, detail="Beitrag nicht gefunden.")
    # Erst das Sternbild: Steht es da, zeigt die Seite es statt des eigenen Netzes, und die
    # Nachbarn des Beitrags (Varianten haengen dort an ihm) brauchen weder zweite Ebene noch Naehe
    sternbild = await _sternbild_zum_beitrag(service, beitrag_id, nachbarn, tiefe)
    if sternbild is not None:
        return BeitragNetzResponse(
            nachbarn=[_nachbar(n) for n in nachbarn], sternbild=sternbild
        )
    if tiefe == 2:
        await _zweite_ebene(service, beitrag_id, nachbarn)
    # Die Art der Mitte zaehlt nur als "keine Aussage" (keine Themen)
    paare = await _naehe(service, beitrag_id, "beitrag", nachbarn)
    return BeitragNetzResponse(nachbarn=[_nachbar(n) for n in nachbarn], paare=paare)


async def _sternbild_zum_beitrag(
    service: NachbarnService,
    beitrag_id: uuid.UUID,
    nachbarn: List[Nachbar],
    tiefe: int,
) -> Optional[AussageNetzResponse]:
    """
    Das Sternbild der Aussage, auf die der Beitrag antwortet; eine Beigabe. Antwortet er auf
    mehrere, keines: Dann steht er selbst in der Mitte, seine Aussagen um ihn (Entscheidung
    19.12.2026), mit zweiter Ebene und Naehe wie jedes eigene Netz. Der Beitrag selbst steht
    darin, auch wenn die Person blockiert ist: Seine eigene Seite bleibt.
    """
    aussagen = [n for n in nachbarn if n.kante == ANTWORT and n.art == AUSSAGE]
    if len(aussagen) != 1:
        return None
    aussage = aussagen[0]
    try:
        netz = await service.aussage(aussage.id, behalten=beitrag_id)
        return await _sternbild(service, netz, tiefe) if netz is not None else None
    except Exception as e:
        logger.warning(f"Sternbild of the Beitrag not readable: {type(e).__name__}")
        return None
