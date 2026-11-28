"""
Themen an vorhandene Aussagen nach einer Liste zuordnen, einmalig fuer einen Bestand
(Startaussagen ohne Thema); Aufruf: mvp/scripts/manual/themen_zuordnen.py.

Die Liste nennt je Eintrag den Wortlaut einer Aussage und ihre Themen. Abgeglichen
wird exakt nach normalisiertem Wortlaut, wie in der Dublettenpruefung
(utils/text_normalisierung.py): Gross/klein, Leerraum, Anfuehrungszeichen und ein
Punkt am Ende spielen keine Rolle, sonst muss der Text gleich sein. Kein
Vektorvergleich: Eine nur aehnliche Aussage bekommt nichts.

Gesetzt wird nur an Aussagen, die noch kein Thema haben, und nie ueberschrieben.
Dafuer geht jede Zuordnung durch AussageThemenService.ergaenzen: dieselbe Pruefung
der Themen wie PUT /statement/themen/zuordnen (themen_pruefen, nur sichtbare
Aussagen, Zuordnungsart von Hand), aber Pruefen und Setzen in einem Schritt unter
der Sperre der Aussage. Kandidaten sind die Aussagen der Admin-Seite "Themen
zuordnen" (aussagen_zum_zuordnen): sichtbar, ohne unbeantwortete Suchanfragen.

Die ganze Liste wird geprueft, bevor etwas geschrieben wird: Ein unbekannter
Schluessel oder ein doppelter Wortlaut bricht den Lauf vorher ab.
"""

import uuid
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Protocol, Sequence, Tuple

from domain.themen import themen_pruefen
from services.aussage_themen_service import AussageMitThemen
from services.content.statement_service import AussageNichtGefunden
from utils.text_normalisierung import text_normalisiert


class ZuordnungUngueltig(ValueError):
    """Die Liste ist kaputt: Form, leerer Wortlaut, keine Themen oder doppelt."""


@dataclass(frozen=True)
class Eintrag:
    wortlaut: str
    themen: Tuple[str, ...]
    # Nur fuer den Bericht (etwa Teil A/B des Startbestands); aendert nichts.
    teil: Optional[str] = None


@dataclass
class Bericht:
    ausgefuehrt: bool
    eintraege: int = 0
    # Je Eintrag der Liste: Aussage gefunden oder nicht.
    gefunden: int = 0
    nicht_gefunden: int = 0
    # Je Aussage: Themen gesetzt (im Trockenlauf: wuerden gesetzt), hatte schon welche,
    # oder war beim Setzen nicht mehr sichtbar (inzwischen gesperrt oder geloescht).
    gesetzt: int = 0
    schon_mit_thema: int = 0
    nicht_mehr_sichtbar: int = 0
    # Eintraege, deren Wortlaut auf mehr als eine Aussage passt; alle ohne Thema bekommen es.
    mehrfach: int = 0
    nicht_gefunden_je_teil: Dict[str, int] = field(default_factory=dict)
    nicht_gefunden_wortlaute: List[str] = field(default_factory=list)


class ThemenDienst(Protocol):
    async def aussagen_zum_zuordnen(self) -> List[AussageMitThemen]: ...

    async def ergaenzen(
        self, statement_id: uuid.UUID, themen: List[str]
    ) -> List[str]: ...


def zuordnung_laden(daten: Any) -> List[Eintrag]:
    """
    Die Liste aus dem geladenen JSON: eine Liste von Objekten mit "wortlaut" und
    "themen" (1 bis 3 Schluessel aus themen.json), optional "teil"; weitere Felder
    (etwa "sicherheit") werden ignoriert.

    Raises:
        ZuordnungUngueltig: Form falsch, Wortlaut leer, keine Themen, oder zwei
            Eintraege mit normalisiert gleichem Wortlaut.
        ThemaUngueltig: ein unbekannter Schluessel oder mehr als drei.
    """
    if not isinstance(daten, list):
        raise ZuordnungUngueltig("Erwartet wird eine JSON-Liste von Eintraegen")
    eintraege: List[Eintrag] = []
    gesehen: Dict[str, int] = {}
    for nummer, roh in enumerate(daten, start=1):
        if not isinstance(roh, dict):
            raise ZuordnungUngueltig(f"Eintrag {nummer}: kein Objekt")
        wortlaut = roh.get("wortlaut")
        themen = roh.get("themen")
        teil = roh.get("teil")
        if not isinstance(wortlaut, str) or not text_normalisiert(wortlaut):
            raise ZuordnungUngueltig(f"Eintrag {nummer}: Wortlaut fehlt oder ist leer")
        if (
            not isinstance(themen, list)
            or not themen
            or not all(isinstance(t, str) for t in themen)
        ):
            raise ZuordnungUngueltig(
                f"Eintrag {nummer}: themen muss eine nicht leere Liste von Schluesseln sein"
            )
        if teil is not None and not isinstance(teil, str):
            raise ZuordnungUngueltig(f"Eintrag {nummer}: teil muss Text sein")
        geprueft = themen_pruefen(themen)
        schluessel = text_normalisiert(wortlaut)
        if schluessel in gesehen:
            raise ZuordnungUngueltig(
                f"Eintrag {nummer}: derselbe Wortlaut wie Eintrag {gesehen[schluessel]}"
            )
        gesehen[schluessel] = nummer
        eintraege.append(Eintrag(wortlaut, tuple(geprueft), teil))
    return eintraege


async def zuordnen(
    dienst: ThemenDienst, eintraege: Sequence[Eintrag], ausfuehren: bool
) -> Bericht:
    """
    Ordnet die Themen der Liste den passenden Aussagen ohne Thema zu; ohne
    ``ausfuehren`` wird nur gezaehlt. Idempotent: Ein zweiter Lauf zaehlt alles
    Gesetzte unter schon_mit_thema.
    """
    bericht = Bericht(ausgefuehrt=ausfuehren, eintraege=len(eintraege))
    nach_text: Dict[str, List[AussageMitThemen]] = defaultdict(list)
    for aussage in await dienst.aussagen_zum_zuordnen():
        schluessel = text_normalisiert(aussage.text)
        if schluessel:
            nach_text[schluessel].append(aussage)

    fehlend: Counter = Counter()
    for eintrag in eintraege:
        treffer = nach_text.get(text_normalisiert(eintrag.wortlaut), [])
        if not treffer:
            bericht.nicht_gefunden += 1
            bericht.nicht_gefunden_wortlaute.append(eintrag.wortlaut)
            if eintrag.teil is not None:
                fehlend[eintrag.teil] += 1
            continue
        bericht.gefunden += 1
        if len(treffer) > 1:
            bericht.mehrfach += 1
        for aussage in treffer:
            if aussage.themen:
                bericht.schon_mit_thema += 1
            elif not ausfuehren:
                bericht.gesetzt += 1
            else:
                ergebnis = await _ergaenzen(
                    dienst, aussage.statement_id, eintrag.themen
                )
                setattr(bericht, ergebnis, getattr(bericht, ergebnis) + 1)
    bericht.nicht_gefunden_je_teil = dict(sorted(fehlend.items()))
    return bericht


async def _ergaenzen(
    dienst: ThemenDienst, statement_id: uuid.UUID, themen: Tuple[str, ...]
) -> str:
    """
    Der Zaehler des Berichts fuer diese Aussage: "gesetzt", wenn sie jetzt genau
    diese Themen hat. Hat sie inzwischen andere (jemand war schneller, oder ein
    Schluessel, der nicht mehr in der Liste steht), liefert ergaenzen diese und
    laesst sie stehen: "schon_mit_thema". Nicht mehr sichtbar: bleibt ohne.
    """
    try:
        danach = await dienst.ergaenzen(statement_id, list(themen))
    except AussageNichtGefunden:
        return "nicht_mehr_sichtbar"
    return "gesetzt" if set(danach) == set(themen) else "schon_mit_thema"
