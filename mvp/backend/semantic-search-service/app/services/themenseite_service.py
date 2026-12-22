"""
Die Themenseite ueber der Liste der Aussagen (GLOSSARY.md "Themenseite", #1093): wie viele
Antworten es im Thema gibt und welche die besten sind.

Grundlage sind dieselben Aussagen wie in der Liste darunter
(services/themen_aussagen_service.py). Antworten: ihre sichtbaren Antworten, jede einmal,
auch wenn sie an mehreren Aussagen haengt.

Beste Antworten: die Kommentare mit der hoechsten Guete, bei Gleichstand die
meistgenutzten. Verglichen werden die KANDIDATEN meistgenutzten Antworten des Themas, damit
das Gegenlesen hinter der Guete begrenzt bleibt. Eine Antwort an mehreren Aussagen steht bei
der meistgenutzten.

Die Reihenfolge (nur IDs) haelt der Prozess ZWISCHENSPEICHER_SEKUNDEN lang, weil die Seite
ohne Anmeldung offen ist. Die Kommentare selbst werden bei jedem Aufruf frisch und nur
sichtbar gelesen: Ein gesperrter faellt sofort weg, und wen eine Person blockiert
(GLOSSARY.md "Blockieren"), dessen Antworten fehlen fuer sie; die naechste rueckt nach.
"""

import asyncio
import time
import uuid
from dataclasses import dataclass
from typing import (
    Any,
    Awaitable,
    Callable,
    Dict,
    FrozenSet,
    List,
    Optional,
    Protocol,
    Sequence,
    Tuple,
)

from services.blockieren_service import ohne_blockierte
from services.themen_aussagen_service import (
    ALLE_HOECHSTENS,
    AussageDesThemas,
    Nutzung,
)

BESTE_HOECHSTENS = 3
"""So viele beste Antworten zeigt die Themenseite."""

KANDIDATEN = 100
"""So viele Antworten des Themas werden nach Guete verglichen, die meistgenutzten."""

VORRAT = 10
"""So viele werden ohne Blockierte gelesen: Reserve fuer eben Gesperrtes."""

ZWISCHENSPEICHER_SEKUNDEN = 120
_uhr = time.monotonic


@dataclass(frozen=True)
class _Stand:
    antworten: int
    # Antwort und ihre Aussage, die beste zuerst.
    beste: Tuple[Tuple[uuid.UUID, AussageDesThemas], ...]


# Thema -> (gueltig bis, Stand)
_zwischenspeicher: Dict[str, Tuple[float, _Stand]] = {}
# Gleichzeitige Aufrufe nach dem Ablauf rechnen nicht alle selbst.
_sperre = asyncio.Lock()


def zwischenspeicher_leeren() -> None:
    """Fuer Tests und nach Aenderungen, die sofort sichtbar sein sollen."""
    _zwischenspeicher.clear()


class _Aussagen(Protocol):
    async def meistgenutzte(
        self, thema: str, hoechstens: int = ...
    ) -> Tuple[List[AussageDesThemas], int]: ...


class _Kommentare(Protocol):
    async def viele(self, ids: Sequence[uuid.UUID]) -> List[Any]: ...


GueteWerte = Callable[[List[Any]], Awaitable[Dict[uuid.UUID, Optional[int]]]]
"""Die Guete je Kommentar; None ohne Daten."""


@dataclass(frozen=True)
class BesteAntwort:
    kommentar: Any
    aussage: AussageDesThemas


class ThemenseiteService:
    def __init__(
        self,
        aussagen: _Aussagen,
        kommentare: _Kommentare,
        nutzung: Nutzung,
        guete: GueteWerte,
    ):
        self._aussagen = aussagen
        self._kommentare = kommentare
        self._nutzung = nutzung
        self._guete = guete

    async def ueberblick(
        self, thema: str, blockiert: FrozenSet[str] = frozenset()
    ) -> Tuple[int, List[BesteAntwort]]:
        """Die Zahl der Antworten im Thema und seine hoechstens drei besten."""
        stand = await self._stand(thema)
        aussage_zu = dict(stand.beste)
        # Mit Blockierten alle: Die ersten koennten alle von ihnen sein.
        ids = list(aussage_zu) if blockiert else list(aussage_zu)[:VORRAT]
        kommentare = ohne_blockierte(
            await self._kommentare.viele(ids), blockiert, "original_author"
        )
        return stand.antworten, [
            BesteAntwort(k, aussage_zu[k.id]) for k in kommentare[:BESTE_HOECHSTENS]
        ]

    async def _stand(self, thema: str) -> _Stand:
        eintrag = _zwischenspeicher.get(thema)
        if eintrag is None or eintrag[0] < _uhr():
            async with _sperre:
                eintrag = _zwischenspeicher.get(thema)
                if eintrag is None or eintrag[0] < _uhr():
                    stand = await self._berechnen(thema)
                    eintrag = (_uhr() + ZWISCHENSPEICHER_SEKUNDEN, stand)
                    _zwischenspeicher[thema] = eintrag
        return eintrag[1]

    async def _berechnen(self, thema: str) -> _Stand:
        aussagen, _ = await self._aussagen.meistgenutzte(thema, ALLE_HOECHSTENS)
        aussage_zu: Dict[uuid.UUID, AussageDesThemas] = {}
        for aussage in aussagen:
            for antwort_id in aussage.antwort_ids:
                aussage_zu.setdefault(antwort_id, aussage)
        if not aussage_zu:
            return _Stand(0, ())
        # Synchrone PostgreSQL-Abfrage: im Thread, nicht in der Schleife.
        nutzung = await asyncio.to_thread(self._nutzung, list(aussage_zu))
        kandidaten = sorted(aussage_zu, key=lambda i: -nutzung.get(str(i), 0))
        kommentare = await self._kommentare.viele(kandidaten[:KANDIDATEN])
        werte = await self._guete(kommentare)
        # Stabil sortiert: Bei gleicher Guete bleibt die Reihenfolge nach Nutzung.
        ids = sorted((k.id for k in kommentare), key=lambda i: -(werte.get(i) or 0))
        return _Stand(len(aussage_zu), tuple((i, aussage_zu[i]) for i in ids))
