"""
Das Netz auf der Aussageseite und der Beitragsseite (Schalter ``detail_netz``): die
Nachbarn eines Inhalts und die Art ihrer Verbindung (GLOSSARY.md "Netz").

Nur Verknuepfungen, die es schon gibt, nichts wird neu erhoben oder gespeichert:

- ``antwort``: Beitrag antwortet auf Aussage (Antwortvorschlaege der Aussage);
- ``variante``: Variante beruht auf Original (Tabelle der Varianten);
- ``aehnlich``: aehnliche Aussagen wie unter "Nicht dabei?" (#642): gepflegte Aussagen
  ab der Vorschlagsschwelle, ohne Widerspruch nach der NLI-Stufe;
- ``thema``: die meistgenutzten Aussagen eines gemeinsamen Themas ("Alles zum Thema", #754).

Gezeigt wird nur Sichtbares, wie auf den Seiten selbst: eine Aussage nur, wenn sie
kuratiert ist (sichtbar und keine unbeantwortete Suchanfrage), ein Beitrag nur, wenn er
sichtbar ist. "Widerspricht" (zwischen Aussagen nicht gespeichert) gibt es hier nicht.
"""

import asyncio
import uuid
from dataclasses import dataclass, field
from typing import Awaitable, Callable, Dict, Iterable, List, Optional, Protocol

from domain.models.statement import AntwortKurz, StatementDbEntry
from domain.themen import NACH_SCHLUESSEL

ANTWORTEN_HOECHSTENS = 50
"""So viele Antworten einer Aussage schlaegt die Seite hoechstens nach."""

NETZ_ANTWORTEN = 4
"""So viele Antworten stehen als Nachbarn im Netz; alle stehen in der Liste der Seite."""

AEHNLICHE_HOECHSTENS = 3
THEMA_HOECHSTENS = 3
VARIANTEN_HOECHSTENS = 4

ANTWORT = "antwort"
VARIANTE = "variante"
AEHNLICH = "aehnlich"
THEMA = "thema"
AUSSAGE = "aussage"


@dataclass
class Nachbar:
    id: uuid.UUID
    # "aussage" oder der Beitragstyp (commentary, generic_text, post, image)
    art: str
    text: str
    kante: str
    # Bei Aussagen: das Motiv ihres ersten Themas; bei "thema" das gemeinsame Thema
    motiv: Optional[str] = None
    thema: Optional[str] = None


@dataclass
class AntwortMitNutzung:
    id: uuid.UUID
    content_type: str
    titel: str
    nutzung: int


@dataclass
class AussageNetz:
    id: uuid.UUID
    text: str
    themen: List[str]
    # Alle sichtbaren Antworten, die beste zuerst (Kommentare vor anderen Typen, dann
    # nach Nutzung, dann nach Relevanz an der Aussage)
    antworten: List[AntwortMitNutzung]
    nachbarn: List[Nachbar] = field(default_factory=list)


class _Aussagen(Protocol):
    settings: object

    async def kuratierte(
        self, ids: Optional[Iterable[uuid.UUID]] = None
    ) -> List[StatementDbEntry]: ...

    async def zu_antwort(self, beitrag_id: uuid.UUID) -> List[StatementDbEntry]: ...

    async def sichtbare_antworten(self, ids: List[uuid.UUID]) -> List[AntwortKurz]: ...

    async def search_filtered(self, query_text: str, limit: int = 10, **kw): ...

    async def ohne_widerspruch(self, text: str, treffer, hoechstens=None): ...


class _Varianten(Protocol):
    def varianten_von(self, original_id: uuid.UUID) -> List[uuid.UUID]: ...

    def original_von(self, variante_id: uuid.UUID) -> Optional[uuid.UUID]: ...


ThemenVon = Callable[[Iterable[uuid.UUID]], Dict[uuid.UUID, List[str]]]
Meistgenutzte = Callable[[str, int], Awaitable[list]]
Nutzung = Callable[[List[uuid.UUID]], Dict[str, int]]


def _motiv(themen: List[str]) -> Optional[str]:
    for schluessel in themen:
        thema = NACH_SCHLUESSEL.get(schluessel)
        if thema is not None:
            return thema.motiv
    return None


def beste_zuerst(
    antworten: List[AntwortKurz], nutzung: Dict[str, int]
) -> List[AntwortMitNutzung]:
    """Kommentare vor anderen Typen, dann die meistgenutzte; sonst die Reihenfolge bleibt."""
    mit = [
        AntwortMitNutzung(
            id=a.id,
            content_type=a.content_type.value,
            titel=a.titel,
            nutzung=nutzung.get(str(a.id), 0),
        )
        for a in antworten
    ]
    return sorted(
        mit, key=lambda a: (a.content_type != "commentary", -a.nutzung)
    )  # sorted ist stabil: bei Gleichstand bleibt die Relevanz-Reihenfolge


class NachbarnService:
    def __init__(
        self,
        aussagen: _Aussagen,
        themen_von: ThemenVon,
        meistgenutzte: Meistgenutzte,
        nutzung: Nutzung,
        varianten: _Varianten,
    ):
        self._aussagen = aussagen
        self._themen_von = themen_von
        self._meistgenutzte = meistgenutzte
        self._nutzung = nutzung
        self._varianten = varianten

    async def aussage(self, aussage_id: uuid.UUID) -> Optional[AussageNetz]:
        """Die Aussage mit Antworten und Nachbarn; None, wenn sie nicht kuratiert ist."""
        gefunden = await self._aussagen.kuratierte([aussage_id])
        aussage = next((a for a in gefunden if a.id == aussage_id), None)
        if aussage is None:
            return None

        vorschlaege = sorted(aussage.replysuggestions, key=lambda v: -v.relevance)
        ids = list(dict.fromkeys(v.id for v in vorschlaege))[:ANTWORTEN_HOECHSTENS]
        sichtbar = await self._aussagen.sichtbare_antworten(ids) if ids else []
        nutzung = (
            await asyncio.to_thread(self._nutzung, [a.id for a in sichtbar])
            if sichtbar
            else {}
        )
        antworten = beste_zuerst(sichtbar, nutzung)

        themen = (await asyncio.to_thread(self._themen_von, [aussage.id])).get(
            aussage.id, []
        )
        netz = AussageNetz(
            id=aussage.id, text=aussage.text.strip(), themen=themen, antworten=antworten
        )
        netz.nachbarn = [
            Nachbar(id=a.id, art=a.content_type, text=a.titel, kante=ANTWORT)
            for a in antworten[:NETZ_ANTWORTEN]
        ]
        schon = {aussage.id}
        aehnliche = await self._aehnliche(aussage, schon)
        nach_thema = await self._gleiches_thema(themen, schon)
        nachbar_aussagen = aehnliche + nach_thema
        if nachbar_aussagen:
            ihre_themen = await asyncio.to_thread(
                self._themen_von, [n.id for n in nachbar_aussagen]
            )
            for n in nachbar_aussagen:
                n.motiv = _motiv(ihre_themen.get(n.id, []))
        netz.nachbarn += nachbar_aussagen
        return netz

    async def _aehnliche(self, aussage: StatementDbEntry, schon: set) -> List[Nachbar]:
        # Wie POST /statement/aehnliche (vorschlaege, nur_kuratiert): dieselbe Auswahl.
        schwelle = getattr(self._aussagen.settings, "aussage_vorschlag_schwelle", None)
        treffer = await self._aussagen.search_filtered(
            aussage.text,
            (AEHNLICHE_HOECHSTENS + 1) * 3,
            nur_kuratiert=True,
            min_similarity=schwelle,
            ueber_der_schwelle=frozenset(),
        )
        treffer = [t for t in treffer if t.id != aussage.id]
        treffer = await self._aussagen.ohne_widerspruch(
            aussage.text, treffer, hoechstens=AEHNLICHE_HOECHSTENS
        )
        ergebnis = []
        for t in treffer:
            if t.id in schon or len(ergebnis) >= AEHNLICHE_HOECHSTENS:
                continue
            schon.add(t.id)
            ergebnis.append(
                Nachbar(id=t.id, art=AUSSAGE, text=t.text.strip(), kante=AEHNLICH)
            )
        return ergebnis

    async def _gleiches_thema(self, themen: List[str], schon: set) -> List[Nachbar]:
        ergebnis: List[Nachbar] = []
        for thema in themen:
            if len(ergebnis) >= THEMA_HOECHSTENS:
                break
            for a in await self._meistgenutzte(thema, THEMA_HOECHSTENS + len(schon)):
                if len(ergebnis) >= THEMA_HOECHSTENS:
                    break
                if a.statement_id in schon:
                    continue
                schon.add(a.statement_id)
                ergebnis.append(
                    Nachbar(
                        id=a.statement_id,
                        art=AUSSAGE,
                        text=a.text,
                        kante=THEMA,
                        thema=thema,
                    )
                )
        return ergebnis

    async def beitrag(self, beitrag_id: uuid.UUID) -> Optional[List[Nachbar]]:
        """Die Nachbarn eines sichtbaren Beitrags; None, wenn er nicht sichtbar ist."""
        if not await self._aussagen.sichtbare_antworten([beitrag_id]):
            return None
        nachbarn: List[Nachbar] = []

        aussagen = await self._aussagen.zu_antwort(beitrag_id)
        if aussagen:
            themen = await asyncio.to_thread(self._themen_von, [a.id for a in aussagen])
            for a in aussagen[:3]:
                nachbarn.append(
                    Nachbar(
                        id=a.id,
                        art=AUSSAGE,
                        text=a.text.strip(),
                        kante=ANTWORT,
                        motiv=_motiv(themen.get(a.id, [])),
                    )
                )

        original = await asyncio.to_thread(self._varianten.original_von, beitrag_id)
        varianten = await asyncio.to_thread(self._varianten.varianten_von, beitrag_id)
        kandidaten = ([original] if original else []) + list(varianten)
        sichtbar = (
            await self._aussagen.sichtbare_antworten(kandidaten) if kandidaten else []
        )
        je_id = {s.id: s for s in sichtbar}
        for vid in kandidaten[: VARIANTEN_HOECHSTENS + 1]:
            s = je_id.get(vid)
            if s is not None:
                nachbarn.append(
                    Nachbar(
                        id=s.id, art=s.content_type.value, text=s.titel, kante=VARIANTE
                    )
                )
        return nachbarn
