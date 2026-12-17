"""
Das Netz auf der Aussageseite und der Beitragsseite (Schalter ``detail_netz``): die
Nachbarn eines Inhalts und die Art ihrer Verbindung (GLOSSARY.md "Netz").

Nur Verknuepfungen, die es schon gibt, nichts wird neu erhoben oder gespeichert:

- ``antwort``: Beitrag antwortet auf Aussage (Antwortvorschlaege der Aussage);
- ``variante``: Variante beruht auf Original (Tabelle der Varianten);
- ``aehnlich``: aehnliche Aussagen wie unter "Nicht dabei?" (#642): gepflegte Aussagen
  ab der Vorschlagsschwelle, ohne Widerspruch nach der NLI-Stufe; davor Aussagen, die mit
  der Mitte sichtbare Antworten teilen (17.12.2026, "Geteilte Antwort = nah"), die meisten
  geteilten zuerst, auch ohne Treffer der Vektorsuche;
- ``thema``: die meistgenutzten Aussagen eines gemeinsamen Themas ("Alles zum Thema", #754).

Gezeigt wird nur Sichtbares, wie auf den Seiten selbst: eine Aussage nur, wenn sie
kuratiert ist (sichtbar und keine unbeantwortete Suchanfrage), ein Beitrag nur, wenn er
sichtbar ist. "Widerspricht" (zwischen Aussagen nicht gespeichert) gibt es hier nicht.
"""

import asyncio
import logging
import time
import uuid
from dataclasses import dataclass, field
from typing import Awaitable, Callable, Dict, Iterable, List, Optional, Protocol, Tuple

from domain.models.statement import AntwortKurz, StatementDbEntry
from domain.netz_naehe import (
    Geteilt,
    NaeheKnoten,
    Paar,
    naehe_der_paare,
    naehe_im_netz,
)
from domain.themen import NACH_SCHLUESSEL

logger = logging.getLogger(__name__)

ANTWORTEN_HOECHSTENS = 50
"""So viele Antworten einer Aussage schlaegt die Seite hoechstens nach."""

NETZ_ANTWORTEN = 14
"""
So viele Antworten stehen als Nachbarn im Netz (mit Naehe): so viele, wie das Sternbild
hoechstens zeigt (breit 8 in Ebene 1 und 6 dazu in Ebene 2, frontend netz.ts PLAETZE); alle
stehen in der Liste der Seite.
"""

AUSSAGEN_HOECHSTENS = 3
"""
So viele Aussagen, auf die ein Beitrag antwortet, stehen hoechstens im Netz der Beitragsseite; ab
zwei je ein Sternbild nebeneinander, der Beitrag als Bruecke dazwischen (Entscheidung 17.12.2026).
"""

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
_geteilte_geprueft: Dict[
    uuid.UUID, Tuple[float, str, Dict[uuid.UUID, Tuple[str, bool]]]
] = {}
"""
Je Mitte das Urteil der NLI-Stufe ueber Aussagen mit geteilter Antwort (ID -> (Text,
behalten)), ebenso ZWISCHENSPEICHER_SEKUNDEN lang. Gemerkt ist nur das Urteil, nicht die
Auswahl: Welche Aussagen geteilt und sichtbar sind, fragt jeder Aufruf frisch ab, so kommt
eine gesperrte oder geloeschte nicht ueber den Speicher zurueck. Aendert sich ein Text,
urteilt das Modell neu.
"""


def zwischenspeicher_leeren() -> None:
    """Fuer Tests: die gemerkten aehnlichen Aussagen und Urteile vergessen."""
    _aehnliche_gemerkt.clear()
    _geteilte_geprueft.clear()


THEMA_HOECHSTENS = 3
VARIANTEN_HOECHSTENS = 4

WEITER_JE = 3
"""Zweite Ebene (?tiefe=2): so viele Nachbarn je Nachbar hoechstens."""
WEITER_HOECHSTENS = 24
"""Zweite Ebene: so viele Knoten insgesamt hoechstens."""
WEITER_ANTWORTEN_NACHSCHLAGEN = 6
"""Je Aussage der zweiten Ebene so viele Antwortvorschlaege pruefen (Sichtbarkeit)."""
GETEILT_NACHSCHLAGEN = 6
"""
Naehe im Netz (bis rund 31 Aussagen je Abfrage): je Aussage nur ihre so vielen relevantesten
Antwortvorschlaege auf geteilte pruefen, wie WEITER_ANTWORTEN_NACHSCHLAGEN (Review #1089).
"""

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
    # Zweite Ebene (?tiefe=2): die Nachbarn dieses Nachbarn, Kante relativ zu ihm
    weiter: List["Nachbar"] = field(default_factory=list)
    # Naehe zu dem Knoten, an dem die Kante haengt (domain/netz_naehe.py), 0..1
    naehe: Optional[float] = None
    # Kante "variante": Dieser ist das Original, auf dem der andere beruht (sonst eine Variante)
    original: bool = False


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


def je_sternbild(anzahl: int) -> int:
    """
    So viele Antworten bekommt jedes Sternbild, wenn mehrere nebeneinander stehen: zusammen nicht
    mehr als eines allein (NETZ_ANTWORTEN), damit das Bild nicht zu voll wird.
    """
    return NETZ_ANTWORTEN // max(1, anzahl)


def fuer_die_bruecke(netz: AussageNetz, beitrag_id: uuid.UUID, hoechstens: int) -> None:
    """
    Ein Sternbild neben anderen (Beitragsseite, Beitrag antwortet auf mehrere Aussagen): nur die
    besten ``hoechstens`` Antworten ausser dem Beitrag selbst (er steht als Bruecke dazwischen),
    als Nachbarn nur diese. Weitere zeigt die Seite in ihrer Liste.
    """
    andere = [a for a in netz.antworten if a.id != beitrag_id]
    netz.mehr_antworten = netz.mehr_antworten or len(andere) > hoechstens
    netz.antworten = andere[:hoechstens]
    netz.nachbarn = [
        Nachbar(id=a.id, art=a.content_type, text=a.titel, kante=ANTWORT)
        for a in netz.antworten
    ]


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


ThemenVon = Callable[[Iterable[uuid.UUID]], Dict[uuid.UUID, List[str]]]
Vektoren = Callable[[List[uuid.UUID]], Awaitable[Dict[uuid.UUID, List[float]]]]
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
        vektoren: Optional[Vektoren] = None,
    ):
        self._vektoren = vektoren
        self._aussagen = aussagen
        self._themen_von = themen_von
        self._meistgenutzte = meistgenutzte
        self._nutzung = nutzung
        self._varianten = varianten

    async def aussage(
        self, aussage_id: uuid.UUID, nur_antworten: bool = False
    ) -> Optional[AussageNetz]:
        """
        Die Aussage mit Antworten und Nachbarn; None, wenn sie nicht kuratiert ist.

        ``nur_antworten`` (Sternbild neben anderen auf der Beitragsseite): ohne aehnliche
        Aussagen und gleiches Thema, also ohne Vektorsuche und NLI-Stufe; das Bild zeigt sie nicht.
        """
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
        if nur_antworten:
            return netz
        schon = {aussage.id}
        geteilte = await self._geteilte_nachbarn(aussage.id, antworten, schon)
        if geteilte:
            # Wie die aus der Suche: ohne die, die der Mitte widersprechen (NLI-Stufe). Ein
            # Gegenbeitrag auf zwei gegensaetzliche Aussagen macht sie nicht zu "aehnlich"
            behalten = await self._geteilte_ohne_widerspruch(aussage, geteilte)
            weg = {n.id for n in geteilte} - {n.id for n in behalten}
            schon -= weg
            geteilte = [n for n in geteilte if n.id not in weg]
        aehnliche = geteilte + await self._aehnliche(
            aussage, schon, AEHNLICHE_HOECHSTENS - len(geteilte)
        )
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

    async def _geteilte_nachbarn(
        self,
        aussage_id: uuid.UUID,
        antworten: List[AntwortMitNutzung],
        schon: set,
    ) -> List[Nachbar]:
        """
        Aussagen, die mit dieser sichtbare Antworten teilen: eine Abfrage fuer alle Antworten
        (zu_antworten, nur sichtbare Aussagen), die meisten geteilten zuerst, bei Gleichstand
        nach ID; hoechstens AEHNLICHE_HOECHSTENS. Eine Beigabe: bei einem Fehler keine.
        """
        if not antworten:
            return []
        try:
            je_antwort = await self._aussagen.zu_antworten([a.id for a in antworten])
        except Exception as e:
            logger.warning(f"Geteilte Antworten not readable: {type(e).__name__}")
            return []
        zaehler: Dict[uuid.UUID, int] = {}
        texte: Dict[uuid.UUID, str] = {}
        for aussagen in je_antwort.values():
            for a in {x.id: x for x in aussagen}.values():
                if a.id == aussage_id or a.id in schon:
                    continue
                zaehler[a.id] = zaehler.get(a.id, 0) + 1
                texte[a.id] = a.text.strip()
        beste = sorted(zaehler, key=lambda i: (-zaehler[i], str(i)))
        ergebnis = []
        for id_ in beste[:AEHNLICHE_HOECHSTENS]:
            schon.add(id_)
            ergebnis.append(
                Nachbar(
                    id=id_,
                    art=AUSSAGE,
                    text=texte[id_],
                    kante=AEHNLICH,
                )
            )
        return ergebnis

    async def _geteilte_ohne_widerspruch(
        self, aussage: StatementDbEntry, geteilte: List[Nachbar]
    ) -> List[Nachbar]:
        """
        Die geteilten ohne die, die der Mitte widersprechen; das Urteil je Aussage aus
        _geteilte_geprueft, nur neue oder geaenderte Texte gehen an das Modell.
        """
        eintrag = _geteilte_geprueft.get(aussage.id)
        if eintrag and eintrag[0] > _uhr() and eintrag[1] == aussage.text:
            urteile = eintrag[2]
        else:
            urteile = {}
            _geteilte_geprueft[aussage.id] = (
                _uhr() + ZWISCHENSPEICHER_SEKUNDEN,
                aussage.text,
                urteile,
            )
        offen = [
            n for n in geteilte if n.id not in urteile or urteile[n.id][0] != n.text
        ]
        if offen:
            behalten = {
                n.id
                for n in await self._aussagen.ohne_widerspruch(
                    aussage.text, offen, hoechstens=len(offen)
                )
            }
            for n in offen:
                urteile[n.id] = (n.text, n.id in behalten)
        return [n for n in geteilte if urteile[n.id][1]]

    async def _aehnliche(
        self,
        aussage: StatementDbEntry,
        schon: set,
        hoechstens: int = AEHNLICHE_HOECHSTENS,
    ) -> List[Nachbar]:
        if hoechstens <= 0:
            return []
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
            if id_ in schon or len(ergebnis) >= hoechstens:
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
            for a in aussagen[:AUSSAGEN_HOECHSTENS]:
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
                        id=s.id,
                        art=s.content_type.value,
                        text=s.titel,
                        kante=VARIANTE,
                        original=s.id == original,
                    )
                )
        return nachbarn

    async def weiter(
        self, mitte_id: uuid.UUID, ring: List[Nachbar], ohne_antworten: bool = False
    ) -> None:
        """
        Die zweite Ebene (?tiefe=2): fuellt ``weiter`` an jedem Nachbarn, leicht und
        gedeckelt (WEITER_JE je Nachbar, WEITER_HOECHSTENS insgesamt). Keine neue
        Vektorsuche und keine NLI-Stufe: "aehnlich" nur aus dem Zwischenspeicher der
        ersten Ebene. Je Art eine Abfrage fuer alle Nachbarn statt einer je Nachbar:

        - Aussagen im Ring: ihre sichtbaren Antworten, ihre gemerkten aehnlichen
          Aussagen, die meistgenutzten ihres Themas (je Thema einmal, zwischengespeichert);
        - Beitraege im Ring: die Aussagen, auf die sie antworten (zu_antworten).

        Varianten gibt es in der zweiten Ebene nicht (je Beitrag eine Abfrage).
        Kein Knoten kommt doppelt, die Mitte und der Ring nie.

        ``ohne_antworten`` (Aussage in der Mitte): Ihre Antworten bekommen keine zweite
        Ebene; das Sternbild zeigt sie nicht, und sie verbrauchten die Deckel vor den
        Nachbarn.
        """
        if ohne_antworten:
            ring = [n for n in ring if n.kante != ANTWORT]
        if not ring:
            return
        schon = {mitte_id} | {n.id for n in ring}
        gezeigt = 0
        aussagen = [n for n in ring if n.art == AUSSAGE]
        beitraege = [n for n in ring if n.art != AUSSAGE]

        gemerkt: Dict[uuid.UUID, List[Tuple[uuid.UUID, str]]] = {}
        for n in aussagen:
            eintrag = _aehnliche_gemerkt.get(n.id)
            if eintrag and eintrag[0] > _uhr():
                gemerkt[n.id] = eintrag[2]
        pruefen = [n.id for n in aussagen] + [
            i for liste in gemerkt.values() for i, _ in liste
        ]
        kuratiert = (
            {
                a.id: a
                for a in await self._aussagen.kuratierte(list(dict.fromkeys(pruefen)))
            }
            if pruefen
            else {}
        )

        vorschlaege: Dict[uuid.UUID, List[uuid.UUID]] = {}
        for n in aussagen:
            eintrag = kuratiert.get(n.id)
            if eintrag is not None:
                reihe = sorted(eintrag.replysuggestions, key=lambda v: -v.relevance)
                vorschlaege[n.id] = list(dict.fromkeys(v.id for v in reihe))[
                    :WEITER_ANTWORTEN_NACHSCHLAGEN
                ]
        alle_antworten = list(dict.fromkeys(i for l in vorschlaege.values() for i in l))
        sichtbar = (
            {a.id: a for a in await self._aussagen.sichtbare_antworten(alle_antworten)}
            if alle_antworten
            else {}
        )
        themen = (
            await asyncio.to_thread(self._themen_von, [n.id for n in aussagen])
            if aussagen
            else {}
        )
        zu_aussagen = (
            await self._aussagen.zu_antworten([n.id for n in beitraege])
            if beitraege
            else {}
        )
        je_thema: Dict[str, list] = {}

        def nimm(n: Nachbar, kind: Nachbar) -> bool:
            nonlocal gezeigt
            if gezeigt >= WEITER_HOECHSTENS or len(n.weiter) >= WEITER_JE:
                return False
            if kind.id in schon:
                return True
            schon.add(kind.id)
            n.weiter.append(kind)
            gezeigt += 1
            return True

        for n in ring:
            if gezeigt >= WEITER_HOECHSTENS:
                break
            if n.art != AUSSAGE:
                for a in zu_aussagen.get(n.id, [])[:WEITER_JE]:
                    nimm(
                        n,
                        Nachbar(
                            id=a.id, art=AUSSAGE, text=a.text.strip(), kante=ANTWORT
                        ),
                    )
                continue
            for i in vorschlaege.get(n.id, []):
                if i in sichtbar:
                    s = sichtbar[i]
                    nimm(
                        n,
                        Nachbar(
                            id=i, art=s.content_type.value, text=s.titel, kante=ANTWORT
                        ),
                    )
            for i, text in gemerkt.get(n.id, []):
                if i in kuratiert:
                    nimm(n, Nachbar(id=i, art=AUSSAGE, text=text, kante=AEHNLICH))
            for thema in themen.get(n.id, []):
                if len(n.weiter) >= WEITER_JE:
                    break
                if thema not in je_thema:
                    je_thema[thema] = await self._meistgenutzte(
                        thema, WEITER_JE + len(ring) + 1
                    )
                for a in je_thema[thema]:
                    nimm(
                        n,
                        Nachbar(
                            id=a.statement_id,
                            art=AUSSAGE,
                            text=a.text,
                            kante=THEMA,
                            thema=thema,
                        ),
                    )

    async def naehe(
        self,
        mitte_id: uuid.UUID,
        mitte_art: str,
        ring: List[Nachbar],
        mitte_themen: Optional[List[str]] = None,
    ) -> List[Paar]:
        """
        Die Naehe im Netz (GLOSSARY "Naehe", domain/netz_naehe.py): setzt ``naehe`` an
        jedem Nachbarn und jedem der zweiten Ebene (zu dem Knoten, an dem seine Kante
        haengt) und gibt die starken Paare zwischen Nachbarn zurueck.

        Nur die Knoten, die die Antwort zeigt: Sie sind schon auf Sichtbarkeit geprueft.
        Ein Abruf fuer alle Vektoren, einer fuer alle Themen, zwei fuer die geteilten Antworten
        (je Aussage hoechstens GETEILT_NACHSCHLAGEN, eine Beigabe); nichts wird gemerkt.
        """
        if not ring:
            return []
        alle: Dict[uuid.UUID, str] = {mitte_id: mitte_art}
        kanten: List[Tuple[uuid.UUID, uuid.UUID, str]] = []
        for n in ring:
            alle.setdefault(n.id, n.art)
            kanten.append((mitte_id, n.id, n.kante))
            for w in n.weiter:
                alle.setdefault(w.id, w.art)
                kanten.append((n.id, w.id, w.kante))
        ids = list(alle)
        vektoren = await self._vektoren(ids) if self._vektoren else {}
        mitte_bekannt = mitte_themen is not None
        aussagen = [
            i
            for i, art in alle.items()
            if art == AUSSAGE and not (mitte_bekannt and i == mitte_id)
        ]
        themen = dict(
            await asyncio.to_thread(self._themen_von, aussagen) if aussagen else {}
        )
        if mitte_bekannt:
            themen[mitte_id] = mitte_themen
        try:
            geteilt = await self.geteilte_antworten(
                [i for i, art in alle.items() if art == AUSSAGE],
                je_aussage_hoechstens=GETEILT_NACHSCHLAGEN,
            )
        except Exception as e:
            # Eine Beigabe: ohne sie bleibt die Naehe aus Vektoren und Themen
            logger.warning(f"Geteilte Antworten not countable: {type(e).__name__}")
            geteilt = {}
        an_kanten, paare = naehe_im_netz(
            [
                NaeheKnoten(
                    i,
                    vektoren.get(i),
                    frozenset(themen.get(i, [])),
                    aussage=alle[i] == AUSSAGE,
                )
                for i in ids
            ],
            kanten,
            mitte_id,
            geteilt,
        )
        for n in ring:
            n.naehe = an_kanten.get((mitte_id, n.id))
            for w in n.weiter:
                w.naehe = an_kanten.get((n.id, w.id))
        return paare

    async def geteilte_antworten(
        self,
        aussage_ids: List[uuid.UUID],
        je_aussage_hoechstens: int = ANTWORTEN_HOECHSTENS,
    ) -> Geteilt:
        """
        Je Paar der gegebenen Aussagen, wie viele sichtbare Antworten sie teilen (nur Paare mit
        mindestens einer). Zwei Abfragen fuer alle, keine je Aussage: die Aussagen mit ihren
        Antwortvorschlaegen (kuratierte, die relevantesten je_aussage_hoechstens, sonst
        ANTWORTEN_HOECHSTENS wie die Seite), dann die Sichtbarkeit aller dieser Antworten auf einmal.

        Quelle sind die Antwortvorschlaege der Aussagen (replysuggestions). Die geteilten Nachbarn
        im Sternbild (_geteilte_nachbarn) fragen umgekehrt das Payload-Feld antwort_ids
        (zu_antworten); bei Altdaten vor dessen Nachtrag (scripts/manual/antwort_ids_nachtragen.py)
        koennen Nachbarwahl und Naehe deshalb auseinanderlaufen.
        """
        ids = list(dict.fromkeys(aussage_ids))
        if len(ids) < 2:
            return {}
        je_aussage: Dict[uuid.UUID, List[uuid.UUID]] = {}
        for a in await self._aussagen.kuratierte(ids):
            vorschlaege = sorted(a.replysuggestions, key=lambda v: -v.relevance)
            je_aussage[a.id] = list(dict.fromkeys(v.id for v in vorschlaege))[
                :je_aussage_hoechstens
            ]
        alle = list(dict.fromkeys(i for v in je_aussage.values() for i in v))
        if not alle:
            return {}
        sichtbar = {s.id for s in await self._aussagen.sichtbare_antworten(alle)}
        # Umgekehrt: je Antwort ihre Aussagen, dann jedes Paar darunter einmal zaehlen
        je_antwort: Dict[uuid.UUID, List[uuid.UUID]] = {}
        for aussage_id, antworten in je_aussage.items():
            for antwort in antworten:
                if antwort in sichtbar:
                    je_antwort.setdefault(antwort, []).append(aussage_id)
        geteilt: Dict[frozenset, int] = {}
        for aussagen in je_antwort.values():
            for i, a in enumerate(aussagen):
                for b in aussagen[i + 1 :]:
                    paar = frozenset((a, b))
                    geteilt[paar] = geteilt.get(paar, 0) + 1
        return geteilt

    async def naehe_der_aussagen(self, aussage_ids: List[uuid.UUID]) -> List[Paar]:
        """
        Die Naehe jedes Paars der gegebenen Aussagen (Sternbilder der Beitragsseite, hoechstens
        AUSSAGEN_HOECHSTENS): Kosinus, Themen und geteilte Antworten, ohne Schwelle. Ein Abruf
        fuer die Vektoren, einer fuer die Themen, zwei fuer die geteilten Antworten.
        """
        ids = list(dict.fromkeys(aussage_ids))
        if len(ids) < 2:
            return []
        vektoren = await self._vektoren(ids) if self._vektoren else {}
        themen = await asyncio.to_thread(self._themen_von, ids)
        geteilt = await self.geteilte_antworten(ids)
        return naehe_der_paare(
            [
                NaeheKnoten(i, vektoren.get(i), frozenset(themen.get(i, [])))
                for i in ids
            ],
            geteilt,
        )
