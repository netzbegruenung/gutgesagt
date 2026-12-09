"""
Wochen-Serie der Kontern-Haeppchen (GLOSSARY.md "Wochen-Serie", ADR 0004, Ergaenzung
09.12.2026 "Wochen-Serie, sanft"; Schalter ``wochen_serie``).

Gerechnet bei jedem Abruf aus den Zeilen ``haeppchen_geuebt`` (je Woche ihr Montag), nichts
wird dafuer gespeichert:

- Eine Woche zaehlt, sobald mindestens ein Haeppchen in ihr zu Ende geuebt ist.
- Fehlt eine Woche, waehrend eine Serie laeuft, und ist im Kalendermonat ihres Montags noch
  keine Pause genutzt, ueberbrueckt die Pause sie: Sie zaehlt nicht mit, unterbricht aber
  nicht. Ohne laufende Serie wird keine Pause verbraucht, und direkt nach einer Pause gibt es
  keine zweite, auch nicht im naechsten Monat (Review 09.12.2026: sonst ueberbrueckten zwei
  Pausen zwei fehlende Wochen in Folge).
- Fehlt sonst eine Woche, beginnt die Zahl neu (0, "Neue Serie"); der Rekord bleibt.
- Die laufende Woche gilt nie als verpasst; sie zaehlt erst, wenn in ihr geuebt ist.

Weil die Zeilen nach 400 Tagen gehen, reichen Serie und Rekord hoechstens so weit zurueck
(gut 57 Wochen). Die Anzeige der Wochen beginnt mit dem ersten Haeppchen: Davor hat niemand
etwas verpasst.
"""

from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Dict, Iterable, List, Literal, Set, Tuple

# So viele Wochen zeigt die Startseite als Punkte (die letzte ist die laufende)
WOCHEN_GEZEIGT = 8

Wochenstand = Literal["ja", "pause", "nein", "offen"]


@dataclass(frozen=True)
class WochenSerie:
    # Wochen in Folge, die laufende erst, wenn in ihr geuebt ist
    zahl: int
    # Laengste Serie in den vorhandenen Zeilen
    rekord: int
    # Die Pause des Monats der laufenden Woche ist schon genutzt (nur bei laufender Serie)
    pause_genutzt: bool
    # Die letzten WOCHEN_GEZEIGT Wochen ab dem ersten Haeppchen, die letzte ist die laufende
    wochen: List[Wochenstand] = field(default_factory=list)


def montag_von(tag: date) -> date:
    return tag - timedelta(days=tag.weekday())


def serie_berechnen(geuebt: Iterable[date], diese_woche: date) -> WochenSerie:
    """``geuebt``: Montage (oder Tage) der geuebten Haeppchen, auch doppelt; ``diese_woche``:
    Montag der laufenden Woche (deutsche Zeit)."""
    diese = montag_von(diese_woche)
    gespielt: Set[date] = {montag_von(t) for t in geuebt}
    gespielt = {w for w in gespielt if w <= diese}

    stand: Dict[date, Wochenstand] = {}
    zahl = 0
    rekord = 0
    pausen: Set[Tuple[int, int]] = set()
    if gespielt:
        woche = min(gespielt)
        while woche <= diese:
            monat = (woche.year, woche.month)
            if woche in gespielt:
                zahl += 1
                rekord = max(rekord, zahl)
                stand[woche] = "ja"
            elif woche == diese:
                stand[woche] = "offen"
            elif (
                zahl > 0
                and monat not in pausen
                and stand.get(woche - timedelta(weeks=1)) != "pause"
            ):
                pausen.add(monat)
                stand[woche] = "pause"
            else:
                zahl = 0
                stand[woche] = "nein"
            woche += timedelta(weeks=1)

    wochen: List[Wochenstand] = []
    for vorher in range(WOCHEN_GEZEIGT - 1, -1, -1):
        woche = diese - timedelta(weeks=vorher)
        if woche == diese:
            wochen.append(stand.get(woche, "offen"))
        elif woche in stand:
            wochen.append(stand[woche])

    return WochenSerie(
        zahl=zahl,
        rekord=rekord,
        pause_genutzt=zahl > 0 and (diese.year, diese.month) in pausen,
        wochen=wochen,
    )
