"""
Themen fuer Aussagen ohne Thema vorschlagen und auf Wunsch setzen (Befund 08.12.
"Themen-Übersicht leer, Startaussagen haben kein Thema"); Aufruf:
mvp/scripts/manual/themen_vorschlagen.py.

Kandidaten sind die Aussagen der Admin-Seite "Themen zuordnen" (aussagen_zum_zuordnen:
sichtbar, ohne unbeantwortete Suchanfragen), die noch kein Thema haben. Je Aussage
schlaegt der ThemenVorschlagService (#401) ein Thema vor: das naechste nach den
Zuordnungen von Hand und den Namen der Themen, ab seiner Schwelle. Ohne Vorschlag
(nichts ueber der Schwelle) steht die Aussage in der Liste zum Zuordnen von Hand. Gibt es
keine Prototypen (etwa Modell defekt), bricht der Lauf ab; gesetzt wird erst, wenn alle
Vorschlaege berechnet sind.

Gesetzt wird nur mit ausfuehren=True, nur an Aussagen ohne Thema und nie
ueberschrieben (AussageThemenService.ergaenzen, Pruefen und Setzen unter der Sperre
der Aussage), als Zuordnungsart.VORSCHLAG: nicht von Hand, also nicht im Testset, aus
dem die Vorschlaege selbst lernen.

Der Bericht traegt nur Zahlen, IDs und Schluessel von Themen, keine Texte: Aussagen
koennen aus Suchanfragen stammen, und die Ausgabe landet in Terminal und Log.
"""

import uuid
from collections import Counter
from dataclasses import dataclass, field
from typing import Dict, List, Protocol

from domain.themen import Zuordnungsart
from services.aussage_themen_service import AussageMitThemen
from services.content.statement_service import AussageNichtGefunden

# Ein Thema je Aussage: das naechste. Mehr legt besser ein Mensch fest.
HOECHSTENS = 1


@dataclass
class Bericht:
    ausgefuehrt: bool
    # Zuordnungen von Hand, aus denen die Vorschlaege lernen (Testset). Die Vorschlaege
    # im Formular bleiben aus, bis es etwa 200 sind (core/config.py).
    beispiele_von_hand: int = 0
    # Kandidaten insgesamt und die ohne Thema darunter
    aussagen: int = 0
    ohne_thema: int = 0
    mit_vorschlag: int = 0
    # Mit ausfuehren: gesetzt; hatte inzwischen eins (jemand war schneller); oder war
    # beim Setzen nicht mehr sichtbar.
    gesetzt: int = 0
    schon_mit_thema: int = 0
    nicht_mehr_sichtbar: int = 0
    je_thema: Dict[str, int] = field(default_factory=dict)
    # Je Aussage mit Vorschlag ID und Schluessel, ohne Text
    vorschlaege: List[Dict[str, str]] = field(default_factory=list)
    # IDs der Aussagen ohne Vorschlag: im Admin unter "Themen zuordnen" von Hand
    von_hand: List[str] = field(default_factory=list)


class ThemenDienst(Protocol):
    async def aussagen_zum_zuordnen(self) -> List[AussageMitThemen]: ...

    async def ergaenzen(
        self,
        statement_id: uuid.UUID,
        themen: List[str],
        zuordnungsart: Zuordnungsart = ...,
    ) -> List[str]: ...


class Vorschlaeger(Protocol):
    @property
    def bereit(self) -> bool: ...

    async def vorbereiten(self) -> None: ...

    async def vorschlagen(self, text: str, hoechstens: int) -> List[str]: ...


async def vorschlagen(
    dienst: ThemenDienst, vorschlaeger: Vorschlaeger, ausfuehren: bool
) -> Bericht:
    """
    Schlaegt je Aussage ohne Thema eines vor; mit ``ausfuehren`` wird es gesetzt.
    Idempotent: Ein zweiter Lauf findet die gesetzten nicht mehr unter ohne_thema.

    Raises:
        RuntimeError: keine Prototypen, also kein Vorschlag moeglich; nichts gesetzt.
    """
    bericht = Bericht(ausgefuehrt=ausfuehren)
    aussagen = await dienst.aussagen_zum_zuordnen()
    bericht.aussagen = len(aussagen)
    ohne = [a for a in aussagen if not a.themen]
    bericht.ohne_thema = len(ohne)
    if ohne:
        await vorschlaeger.vorbereiten()
        if not vorschlaeger.bereit:
            raise RuntimeError(
                "Keine Prototypen fuer Themenvorschlaege, nichts gesetzt"
            )
    je_thema: Counter = Counter()
    for aussage in ohne:
        themen = await vorschlaeger.vorschlagen(aussage.text, HOECHSTENS)
        if not themen:
            bericht.von_hand.append(str(aussage.statement_id))
            continue
        thema = themen[0]
        bericht.mit_vorschlag += 1
        je_thema[thema] += 1
        bericht.vorschlaege.append(
            {"statement_id": str(aussage.statement_id), "thema": thema}
        )
    bericht.je_thema = dict(sorted(je_thema.items()))
    if ausfuehren:
        for v in bericht.vorschlaege:
            ergebnis = await _ergaenzen(
                dienst, uuid.UUID(v["statement_id"]), v["thema"]
            )
            setattr(bericht, ergebnis, getattr(bericht, ergebnis) + 1)
    return bericht


async def _ergaenzen(dienst: ThemenDienst, statement_id: uuid.UUID, thema: str) -> str:
    """Der Zaehler fuer diese Aussage, wie in themen_zuordnen._ergaenzen."""
    try:
        danach = await dienst.ergaenzen(
            statement_id, [thema], zuordnungsart=Zuordnungsart.VORSCHLAG
        )
    except AussageNichtGefunden:
        return "nicht_mehr_sichtbar"
    return "gesetzt" if danach == [thema] else "schon_mit_thema"
