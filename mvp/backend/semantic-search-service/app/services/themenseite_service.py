"""
Die besten Antworten der Themenseite (GLOSSARY.md "Themenseite", #1093). Grundlage sind
dieselben Aussagen wie in der Liste darunter (services/themen_aussagen_service.py); die
Zahlen im Kopf kommen aus der Gartenansicht (services/gartenansicht_service.py).

Beste Antworten: die Kommentare mit der hoechsten Guete, bei Gleichstand die
meistgenutzten. Verglichen werden die KANDIDATEN meistgenutzten Antworten des Themas, damit
das Gegenlesen hinter der Guete begrenzt bleibt. Eine Antwort an mehreren Aussagen steht bei
der meistgenutzten.

Die Reihenfolge (nur IDs) haelt der Prozess ZWISCHENSPEICHER_SEKUNDEN lang, weil die Seite
ohne Anmeldung offen ist. Die Kommentare selbst werden bei jedem Aufruf frisch und nur
sichtbar gelesen, ebenso ihre Aussagen: Ein gesperrter und einer an einer gesperrten Aussage
fallen sofort weg, und wen eine Person blockiert
(GLOSSARY.md "Blockieren"), dessen Antworten fehlen fuer sie; die naechste rueckt nach.
"""

import asyncio
import uuid
from dataclasses import dataclass, replace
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
from services.kurz_gemerkt import KurzGemerkt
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

_Beste = Tuple[Tuple[uuid.UUID, AussageDesThemas], ...]
"""Antwort und ihre Aussage, die beste zuerst."""

_gemerkt: KurzGemerkt[_Beste] = KurzGemerkt(ZWISCHENSPEICHER_SEKUNDEN)


def zwischenspeicher_leeren() -> None:
    """Fuer Tests und nach Aenderungen, die sofort sichtbar sein sollen."""
    _gemerkt.leeren()


class _Aussagen(Protocol):
    async def meistgenutzte(
        self, thema: str, hoechstens: int = ...
    ) -> Tuple[List[AussageDesThemas], int]: ...


class _Lesen(Protocol):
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
        kommentare: _Lesen,
        aussagen_lesen: _Lesen,
        nutzung: Nutzung,
        guete: GueteWerte,
    ):
        self._aussagen = aussagen
        self._kommentare = kommentare
        self._aussagen_lesen = aussagen_lesen
        self._nutzung = nutzung
        self._guete = guete

    async def beste(
        self, thema: str, blockiert: FrozenSet[str] = frozenset()
    ) -> List[BesteAntwort]:
        """Die hoechstens drei besten Antworten des Themas."""
        aussage_zu = dict(await _gemerkt.holen(thema, lambda: self._berechnen(thema)))
        # Mit Blockierten alle: Die ersten koennten alle von ihnen sein.
        ids = list(aussage_zu) if blockiert else list(aussage_zu)[:VORRAT]
        kommentare = ohne_blockierte(
            await self._kommentare.viele(ids), blockiert, "original_author"
        )
        sichtbar = {
            a.id: a.text.strip()
            for a in await self._aussagen_lesen.viele(
                list(dict.fromkeys(aussage_zu[k.id].statement_id for k in kommentare))
            )
        }
        return [
            BesteAntwort(k, replace(aussage, text=sichtbar[aussage.statement_id]))
            for k in kommentare
            if (aussage := aussage_zu[k.id]).statement_id in sichtbar
        ][:BESTE_HOECHSTENS]

    async def _berechnen(self, thema: str) -> _Beste:
        aussagen, _ = await self._aussagen.meistgenutzte(thema, ALLE_HOECHSTENS)
        aussage_zu: Dict[uuid.UUID, AussageDesThemas] = {}
        for aussage in aussagen:
            for antwort_id in aussage.antwort_ids:
                aussage_zu.setdefault(antwort_id, aussage)
        if not aussage_zu:
            return ()
        # Synchrone PostgreSQL-Abfrage: im Thread, nicht in der Schleife.
        nutzung = await asyncio.to_thread(self._nutzung, list(aussage_zu))
        kandidaten = sorted(aussage_zu, key=lambda i: -nutzung.get(str(i), 0))
        kommentare = await self._kommentare.viele(kandidaten[:KANDIDATEN])
        werte = await self._guete(kommentare)
        # Stabil sortiert: Bei gleicher Guete bleibt die Reihenfolge nach Nutzung.
        ids = sorted((k.id for k in kommentare), key=lambda i: -(werte.get(i) or 0))
        return tuple((i, aussage_zu[i]) for i in ids)
