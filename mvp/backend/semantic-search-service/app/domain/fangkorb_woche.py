"""
Fangkorb diese Woche: grobe Zahlen fuer den Kasten oben auf der Startseite.

Ein Lebenszeichen des Fangkorbs auch fuer Besucher, ohne einen Einwurf zu zeigen
(Jura-Grenze 07.12.2026): nur Zahlen, keine Saetze, Zitate, Links oder Namen. Die Zahlen
sind grob, damit ein einzelner Einwurf bei kleinen Zahlen ("einige") und grossen
(gerundet) nicht auffaellt. Zwischen 3 und 9 stehen sie genau da (Auftrag: "3 warten"):
Wer den Kasten beobachtet, sieht dort jeden neuen Einwurf, auch je Thema. Mit dem Wissen,
wer gerade etwas eingeworfen hat, liesse sich das einer Person zuordnen; mehr als den
Zeitpunkt und das Thema verraten die Zahlen dabei nicht.

- 0: keine
- 1 und 2: "einige", ohne Zahl
- 3 bis 9: die Zahl
- ab 10: auf 5 gerundet ("rund 10"), ab 100 auf 10

Ein Thema bekommt einen Chip erst ab ``THEMA_AB`` Einwuerfen dieser Woche. Unter
``RUND_AB`` steht im Chip keine Zahl, nur das Thema ("einige"); ab ``RUND_AB`` wird
gerundet wie oben (Jura, 08.12.2026): Je Thema sind die Zahlen klein, eine genaue Zahl
zeigte dort jeden neuen Einwurf. Die Gesamtzahlen bleiben von 3 bis 9 genau.
Verworfene Einwuerfe zaehlen nicht mit (``EinwurfRepository.seit_zaehlen``).

"Diese Woche" heisst wie bei "Diese Woche oft genutzt" (api/v1/usage.py): die letzten
sieben Tage.
"""

from dataclasses import dataclass
from typing import Dict, List, Literal, Optional, Tuple

from domain.themen import THEMEN

WOCHE_TAGE = 7
"""So viele Tage zaehlen als "diese Woche"."""

GENAU_AB = 3
"""Kleinere Zahlen (ausser 0) heissen nur "einige"."""

RUND_AB = 10
"""Ab hier wird gerundet."""

THEMA_AB = 3
"""Ein Thema mit weniger Einwuerfen in dieser Woche bekommt keinen Chip."""

Art = Literal["keine", "einige", "genau", "rund"]


@dataclass(frozen=True)
class GrobeZahl:
    """Eine Zahl, wie der Kasten sie zeigen darf: ``zahl`` nur bei "genau" und "rund"."""

    art: Art
    zahl: Optional[int] = None


def grob(anzahl: int) -> GrobeZahl:
    """Die grobe Form einer Anzahl (Regeln im Moduldocstring)."""
    if anzahl <= 0:
        return GrobeZahl("keine")
    if anzahl < GENAU_AB:
        return GrobeZahl("einige")
    if anzahl < RUND_AB:
        return GrobeZahl("genau", anzahl)
    schritt = 10 if anzahl >= 100 else 5
    # Halbe Schritte runden auf: 12,5 gibt es nicht, 12 -> 10, 13 -> 15.
    return GrobeZahl("rund", (anzahl + schritt // 2) // schritt * schritt)


def grob_thema(anzahl: int) -> GrobeZahl:
    """Die Anzahl im Themen-Chip: unter ``RUND_AB`` ohne Zahl ("einige"), sonst ``grob``."""
    if 0 < anzahl < RUND_AB:
        return GrobeZahl("einige")
    return grob(anzahl)


@dataclass(frozen=True)
class FangkorbWoche:
    """Was der Kasten zeigt: eingeworfen, davon wartend, Themen ab ``THEMA_AB``."""

    gefangen: GrobeZahl
    warten: GrobeZahl
    # (Schluessel, grobe Anzahl) in der Reihenfolge der Themenliste
    themen: List[Tuple[str, GrobeZahl]]


def fangkorb_woche(
    gefangen: int, warten: int, je_thema: Dict[str, int]
) -> FangkorbWoche:
    """
    Die groben Zahlen aus den genauen.

    ``je_thema`` zaehlt Einwuerfe je Themenschluessel; Schluessel, die nicht (mehr) in
    der Themenliste stehen, fallen weg, ebenso Themen unter ``THEMA_AB``.
    """
    themen = [
        (thema.schluessel, grob_thema(je_thema[thema.schluessel]))
        for thema in THEMEN
        if je_thema.get(thema.schluessel, 0) >= THEMA_AB
    ]
    return FangkorbWoche(gefangen=grob(gefangen), warten=grob(warten), themen=themen)
