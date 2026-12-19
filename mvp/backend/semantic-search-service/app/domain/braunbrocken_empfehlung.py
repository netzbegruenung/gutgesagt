"""
Welcher Weg bei einem Braunbrocken empfohlen ist (Fundstueck-Feature, Sebastian 17.12.2026).

Die Empfehlung ist ein Vorschlag: ein Weg, ein Satz Grund und woher sie kommt. Heute liefert
sie eine feste Regel aus Stichworten und der Zahl passender Antworten (``RegelEmpfehlung``),
ohne KI und ohne externen Dienst (ADR 0003, 0005). Die Stelle ist die Schnittstelle
``Empfehlungsquelle``: Ein eigenes Modell auf eigener Infrastruktur kann sie spaeter mit
derselben Eingabe liefern und setzt dann ``quelle = "modell"``. Die App zeigt die Quelle,
damit niemand eine Regel fuer ein Urteil haelt.

Reihenfolge der Regel, die erste passende gilt:

1. Drohung (Stichworte aus ``DROHUNG``): Anzeigen.
2. Beleidigung (``BELEIDIGUNG``): Melden.
3. Kein Text, nur ein Link oder ein Bild, oder hoechstens drei Woerter: Ignorieren.
4. Mindestens ``UEBERTOENEN_AB`` passende Antworten in Gut gesagt: Uebertoenen.
5. Sonst: Antworten (Aussage in eigenen Worten und Antwort im Beitragsformular).

Die Stichwortlisten sind bewusst kurz und grob; sie entscheiden nichts, sie schlagen nur vor.
Sie nennen keine Personen und keine Gruppen, nur Handlungen und Schimpfwoerter.
"""

import re
from dataclasses import dataclass
from typing import Optional, Protocol

from domain.models.einwurf import BraunbrockenWeg

# Ab so vielen passenden Antworten lohnt Uebertoenen: Die App zeigt drei zum Kopieren.
UEBERTOENEN_AB = 3

# Hoechstens so viele Woerter gelten als "kein Inhalt" (etwa "lol", "Opfer!!").
KEIN_INHALT_BIS = 3

# Wortanfaenge, kleingeschrieben; ein Treffer am Wortanfang genuegt ("abknallen" trifft
# auch "abgeknallt" nicht, das ist gewollt grob).
DROHUNG = (
    "umbringen",
    "abstechen",
    "abknallen",
    "erschießen",
    "erschiessen",
    "aufhängen",
    "aufhaengen",
    "abfackeln",
    "anzünden",
    "anzuenden",
    "totschlagen",
    "töten",
    "toeten",
    "wir wissen, wo du wohnst",
    "wir wissen wo du wohnst",
    "ich weiß, wo du wohnst",
    "ich weiß wo du wohnst",
    "an die wand stellen",
)

BELEIDIGUNG = (
    "arschloch",
    "fotze",
    "hure",
    "wichser",
    "missgeburt",
    "drecksau",
    "dreckssau",
    "vollidiot",
    "spast",
    "schlampe",
    "hurensohn",
    "bastard",
)


@dataclass(frozen=True)
class FundFuerEmpfehlung:
    """Was die Empfehlung ueber einen Braunbrocken weiss. Keine Person, kein Link."""

    text: Optional[str]
    # Wie viele passende Antworten die Suche ohne Spuren fand; None, wenn nicht gesucht.
    passende_antworten: Optional[int] = None


@dataclass(frozen=True)
class Empfehlung:
    weg: BraunbrockenWeg
    # Ein Satz Grund, fuer die App, ohne Zitat aus dem Fund.
    grund: str
    # "regel" heute; ein eigenes Modell spaeter "modell".
    quelle: str = "regel"


class Empfehlungsquelle(Protocol):
    """Die Naht fuer spaeter: Regel heute, eigenes Modell morgen (nie ein externer Dienst)."""

    def empfehlen(self, fund: FundFuerEmpfehlung) -> Empfehlung: ...


# Jura 17.12.2026 (Frage 5): nie "strafbar" oder eine Bewertung der Person, nur dass es ein
# Fall fuer Melden oder Anzeigen sein koennte.
FALL_FUER_MELDEN = "Könnte ein Fall für Melden oder Anzeigen sein."

GRUND = {
    BraunbrockenWeg.ANZEIGEN: FALL_FUER_MELDEN,
    BraunbrockenWeg.MELDEN: FALL_FUER_MELDEN,
    BraunbrockenWeg.IGNORIEREN: "Kein Argument, nur Lärm. Trolle wachsen mit Aufmerksamkeit.",
    BraunbrockenWeg.UEBERTOENEN: "Dazu gibt es schon gute Antworten.",
    BraunbrockenWeg.ANTWORTEN: "Dazu fehlt noch eine gute Antwort.",
}


def _klein(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower())


def _trifft(text: str, liste) -> bool:
    for wort in liste:
        if re.search(r"(?<![a-zäöüß])" + re.escape(wort), text):
            return True
    return False


def _woerter(text: str) -> int:
    return len(re.findall(r"[A-Za-zÄÖÜäöüß0-9]+", text))


class RegelEmpfehlung:
    """Die feste Regel aus der Moduldoku."""

    def empfehlen(self, fund: FundFuerEmpfehlung) -> Empfehlung:
        text = _klein(fund.text or "")
        if _trifft(text, DROHUNG):
            weg = BraunbrockenWeg.ANZEIGEN
        elif _trifft(text, BELEIDIGUNG):
            weg = BraunbrockenWeg.MELDEN
        elif _woerter(text) <= KEIN_INHALT_BIS:
            weg = BraunbrockenWeg.IGNORIEREN
        elif (fund.passende_antworten or 0) >= UEBERTOENEN_AB:
            weg = BraunbrockenWeg.UEBERTOENEN
        else:
            weg = BraunbrockenWeg.ANTWORTEN
        return Empfehlung(weg=weg, grund=GRUND[weg])


def standard_quelle() -> Empfehlungsquelle:
    return RegelEmpfehlung()
