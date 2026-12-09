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
import time
import uuid
from dataclasses import dataclass, field
from typing import Awaitable, Callable, Dict, Iterable, List, Optional, Protocol, Tuple

from domain.models.statement import AntwortKurz, StatementDbEntry
from domain.themen import NACH_SCHLUESSEL

ANTWORTEN_HOECHSTENS = 50
"""So viele Antworten einer Aussage schlaegt die Seite hoechstens nach."""

NETZ_ANTWORTEN = 4
"""So viele Antworten stehen als Nachbarn im Netz; alle stehen in der Liste der Seite."""

AEHNLICHE_HOECHSTENS = 3
ZWISCHENSPEICHER_SEKUNDEN = 300
"""
So lange haelt der Prozess die aehnlichen Aussagen je Aussage: Sie kosten eine
Vektorsuche und die NLI-Stufe, und die Seite ist ohne Anmeldung aufrufbar. Bei jedem
Aufruf prueft der Dienst die gemerkten Aussagen erneut auf Sichtbarkeit (eine Abfrage
in PostgreSQL), so fallen gesperrte sofort heraus.
"""
_uhr = time.monotonic
_aehnliche_gemerkt: Dict[uuid.UUID, Tuple[float, str, List[Tuple[uuid.UUID, str]]]] = {}


def zwischenspeicher_leeren() -> None:
    """Fuer Tests: die gemerkten aehnlichen Aussagen vergessen."""
    _aehnliche_gemerkt.clear()
    _anzahl_gemerkt.clear()


THEMA_HOECHSTENS = 3
VARIANTEN_HOECHSTENS = 4
AUSSAGEN_JE_BEITRAG = 3
"""So viele Aussagen, auf die ein Beitrag antwortet, stehen in seinem Netz."""

ANZAHL_GEMERKT_HOECHSTENS = 5000
"""
So viele Zahlen haelt der Prozess hoechstens (``anzahl_je_beitrag``); darueber faellt
zuerst Abgelaufenes heraus, dann alles.
"""
_anzahl_gemerkt: Dict[uuid.UUID, Tuple[float, int]] = {}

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
    # Die Aussage hat mehr Antwortvorschlaege, als die Seite nachschlaegt
    mehr_antworten: bool = False


class _Aussagen(Protocol):
    settings: object

    async def kuratierte(
        self, ids: Optional[Iterable[uuid.UUID]] = None
    ) -> List[StatementDbEntry]: ...

    async def zu_antwort(self, beitrag_id: uuid.UUID) -> List[StatementDbEntry]: ...

    async def zu_antworten(
        self, beitrag_ids: List[uuid.UUID]
    ) -> Dict[uuid.UUID, List[StatementDbEntry]]: ...

    async def sichtbare_antworten(self, ids: List[uuid.UUID]) -> List[AntwortKurz]: ...

    async def search_filtered(self, query_text: str, limit: int = 10, **kw): ...

    async def ohne_widerspruch(self, text: str, treffer, hoechstens=None): ...


class _Varianten(Protocol):
    def varianten_von(self, original_id: uuid.UUID) -> List[uuid.UUID]: ...

    def original_von(self, variante_id: uuid.UUID) -> Optional[uuid.UUID]: ...

    def verknuepfte(
        self, beitrag_ids: Iterable[uuid.UUID]
    ) -> Dict[uuid.UUID, List[uuid.UUID]]: ...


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
        alle_ids = list(dict.fromkeys(v.id for v in vorschlaege))
        ids = alle_ids[:ANTWORTEN_HOECHSTENS]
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
            id=aussage.id,
            text=aussage.text.strip(),
            themen=themen,
            antworten=antworten,
            mehr_antworten=len(alle_ids) > ANTWORTEN_HOECHSTENS,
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
        eintrag = _aehnliche_gemerkt.get(aussage.id)
        if eintrag and eintrag[0] > _uhr() and eintrag[1] == aussage.text:
            gemerkt = eintrag[2]
            if gemerkt:
                noch = {
                    a.id
                    for a in await self._aussagen.kuratierte([i for i, _ in gemerkt])
                }
                gemerkt = [(i, t) for i, t in gemerkt if i in noch]
        else:
            gemerkt = await self._aehnliche_suchen(aussage)
            _aehnliche_gemerkt[aussage.id] = (
                _uhr() + ZWISCHENSPEICHER_SEKUNDEN,
                aussage.text,
                gemerkt,
            )
        ergebnis = []
        for id_, text in gemerkt:
            if id_ in schon or len(ergebnis) >= AEHNLICHE_HOECHSTENS:
                continue
            schon.add(id_)
            ergebnis.append(Nachbar(id=id_, art=AUSSAGE, text=text, kante=AEHNLICH))
        return ergebnis

    async def _aehnliche_suchen(
        self, aussage: StatementDbEntry
    ) -> List[Tuple[uuid.UUID, str]]:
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
        return [(t.id, t.text.strip()) for t in treffer]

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
            for a in aussagen[:AUSSAGEN_JE_BEITRAG]:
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
        # Erst nach Sichtbarkeit filtern, dann kuerzen: Versteckte belegen keinen Platz
        for s in [je_id[v] for v in kandidaten if v in je_id][
            : VARIANTEN_HOECHSTENS + 1
        ]:
            if s is not None:
                nachbarn.append(
                    Nachbar(
                        id=s.id, art=s.content_type.value, text=s.titel, kante=VARIANTE
                    )
                )
        return nachbarn

    async def anzahl_je_beitrag(
        self, beitrag_ids: Iterable[uuid.UUID]
    ) -> Dict[uuid.UUID, int]:
        """
        Wie viele Nachbarn ``beitrag`` je Beitrag zeigen wuerde, fuer viele auf einmal
        (Keimling an der Trefferkarte): dieselben Verknuepfungen und Grenzen, aber eine
        Abfrage je Quelle fuer alle statt drei je Beitrag. Die Sichtbarkeit des Beitrags
        selbst prueft sie nicht, Treffer sind sichtbar. Die Zahlen haelt der Prozess
        ZWISCHENSPEICHER_SEKUNDEN lang, wie die aehnlichen Aussagen.
        """
        ids = list(dict.fromkeys(beitrag_ids))
        jetzt = _uhr()
        ergebnis: Dict[uuid.UUID, int] = {}
        offen: List[uuid.UUID] = []
        for id_ in ids:
            eintrag = _anzahl_gemerkt.get(id_)
            if eintrag and eintrag[0] > jetzt:
                ergebnis[id_] = eintrag[1]
            else:
                offen.append(id_)
        if not offen:
            return ergebnis

        # Qdrant und PostgreSQL zugleich: beide liegen auf dem Weg der Suche.
        aussagen, verknuepft = await asyncio.gather(
            self._aussagen.zu_antworten(offen),
            asyncio.to_thread(self._varianten.verknuepfte, offen),
        )
        kandidaten = list(
            dict.fromkeys(v for id_ in offen for v in verknuepft.get(id_, []))
        )
        sichtbar = (
            {s.id for s in await self._aussagen.sichtbare_antworten(kandidaten)}
            if kandidaten
            else set()
        )
        if len(_anzahl_gemerkt) + len(offen) > ANZAHL_GEMERKT_HOECHSTENS:
            for alt in [k for k, (bis, _) in _anzahl_gemerkt.items() if bis <= jetzt]:
                del _anzahl_gemerkt[alt]
            if len(_anzahl_gemerkt) + len(offen) > ANZAHL_GEMERKT_HOECHSTENS:
                _anzahl_gemerkt.clear()
        for id_ in offen:
            varianten = [v for v in verknuepft.get(id_, []) if v in sichtbar]
            anzahl = min(len(aussagen.get(id_, [])), AUSSAGEN_JE_BEITRAG) + min(
                len(varianten), VARIANTEN_HOECHSTENS + 1
            )
            ergebnis[id_] = anzahl
            _anzahl_gemerkt[id_] = (jetzt + ZWISCHENSPEICHER_SEKUNDEN, anzahl)
        return ergebnis
