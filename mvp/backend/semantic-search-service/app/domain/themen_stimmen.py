"""
Themen gemeinsam zuordnen (GLOSSARY.md "Themen gemeinsam zuordnen", Schalter
``themen_gemeinsam``): Welche Themen aus den Stimmen mehrerer Konten gelten und wann
eine Stimme Punkte bringt. Dieses Modul ist rein; alle Schwellen stehen nur hier.
"""

from collections import Counter
from dataclasses import dataclass
from datetime import date
from typing import Collection, Dict, Iterable, List, Optional, Tuple

from domain.themen import HOECHSTENS_JE_AUSSAGE, THEMEN, Zuordnungsart

# Ein Thema gilt, sobald so viele Konten es gewaehlt haben.
GILT_AB = 2
# Eine vorhandene Zuordnung (ohne Person) weicht erst, wenn so viele Konten etwas anderes
# gewaehlt haben.
ERSETZT_AB = 3
# So lange bleibt eine Themenwahl je Konto (Jura 23.12.), dann loescht sie die Loeschfrist.
THEMEN_STIMME_TAGE = 400
# Punkte je Aussage mit Uebereinstimmung und hoechstens je ISO-Woche.
PUNKTE_JE_AUSSAGE = 1
PUNKTE_DECKEL_JE_WOCHE = 10

_REIHENFOLGE = {t.schluessel: i for i, t in enumerate(THEMEN)}


@dataclass(frozen=True)
class Stimme:
    """Die aktuelle Wahl eines Kontos zu einer Aussage; leer heisst zurueckgenommen."""

    user_id: str
    themen: Tuple[str, ...]


def _zaehlende(
    stimmen: Iterable[Stimme], ausgenommen: Collection[str], autor: Optional[str]
) -> List[set]:
    """
    Je zaehlendem Konto seine bekannten Themen. Nicht dabei: ausgenommene Konten
    (Startkonten, gesperrte), wer die Aussage selbst angelegt hat, und leere Wahlen.
    """
    je_konto = {
        s.user_id: {t for t in s.themen if t in _REIHENFOLGE}
        for s in stimmen
        if s.user_id not in ausgenommen and s.user_id != autor
    }
    return [themen for themen in je_konto.values() if themen]


def zaehlen(
    stimmen: Iterable[Stimme],
    ausgenommen: Collection[str] = (),
    autor: Optional[str] = None,
) -> Dict[str, int]:
    """Wie viele zaehlende Konten jedes Thema gewaehlt haben."""
    return dict(Counter(t for w in _zaehlende(stimmen, ausgenommen, autor) for t in w))


def geltende_themen(
    bisher: List[str],
    art: Optional[Zuordnungsart],
    stimmen: Iterable[Stimme],
    ausgenommen: Collection[str] = (),
    autor: Optional[str] = None,
) -> Optional[List[str]]:
    """
    Die neuen Themen der Aussage aus den Stimmen, oder None, wenn alles bleibt.

    ``bisher`` und ``art``: die Zuordnung, die jetzt gilt. Themen der Redaktion bleiben.
    Eine vorhandene Zuordnung ohne Stimmen (von Hand, Vorschlag) traegt keine Person und
    weicht erst, wenn ERSETZT_AB Konten etwas anderes gewaehlt haben. Es gelten die
    Themen mit mindestens GILT_AB Stimmen, die haeufigsten zuerst, hoechstens drei (bei
    Gleichstand die bisherigen, dann die Reihenfolge der Liste). Erreicht keines die
    Schwelle, bleibt die Zuordnung.
    """
    if art == Zuordnungsart.REDAKTION:
        return None
    stimmen = list(stimmen)
    wahlen = _zaehlende(stimmen, ausgenommen, autor)
    alt = {t for t in bisher if t in _REIHENFOLGE}
    if alt and art != Zuordnungsart.GEMEINSAM:
        if sum(1 for wahl in wahlen if wahl != alt) < ERSETZT_AB:
            return None
    zahlen = Counter(t for wahl in wahlen for t in wahl)
    haeufigste = sorted(
        (t for t, n in zahlen.items() if n >= GILT_AB),
        key=lambda t: (-zahlen[t], t not in alt, _REIHENFOLGE[t]),
    )[:HOECHSTENS_JE_AUSSAGE]
    if not haeufigste or set(haeufigste) == alt:
        return None
    return sorted(haeufigste, key=_REIHENFOLGE.__getitem__)


def verbleibende_themen(
    bisher: List[str],
    entfernte: Collection[str],
    stimmen: Iterable[Stimme],
    ausgenommen: Collection[str] = (),
    autor: Optional[str] = None,
) -> List[str]:
    """
    Fuer aus Stimmen geltende Themen, nachdem die Stimme eines gesperrten Kontos weg ist:
    Ein Thema, das es gewaehlt hatte, bleibt nur, wenn die uebrigen GILT_AB erreichen.
    """
    zahlen = zaehlen(stimmen, ausgenommen, autor)
    return [t for t in bisher if t not in entfernte or zahlen.get(t, 0) >= GILT_AB]


@dataclass(frozen=True)
class Punktezeile:
    """Eine eigene Stimme mit dem, was fuer die Punkte zaehlt."""

    # Tag der ersten Wahl
    tag: date
    # Die erste Wahl: Nur sie war unabhaengig, die anderen sah man erst danach
    erste_themen: Tuple[str, ...]
    # Die Themen, die gelten und von mehreren gewaehlt sind (gemeinsam oder von der
    # Redaktion bestaetigt), sonst leer
    geltende_themen: Tuple[str, ...]
    # Die Aussage zeigte bei der ersten Wahl noch kein Thema (nichts abzuschreiben)
    blind: bool


def punkte_je_tag(zeilen: Iterable[Punktezeile]) -> Dict[date, int]:
    """
    Punkte je Tag der ersten Wahl: je Aussage, bei der ein Thema der ersten Wahl aus
    den Stimmen gilt, gedeckelt je ISO-Woche. Ohne Uebereinstimmung nichts, nie Abzug.
    """
    je_tag: Dict[date, int] = {}
    je_woche: Counter = Counter()
    for zeile in sorted(zeilen, key=lambda z: z.tag):
        if not zeile.blind or not set(zeile.erste_themen) & set(zeile.geltende_themen):
            continue
        woche = zeile.tag.isocalendar()[:2]
        punkte = min(PUNKTE_JE_AUSSAGE, PUNKTE_DECKEL_JE_WOCHE - je_woche[woche])
        if punkte > 0:
            je_woche[woche] += punkte
            je_tag[zeile.tag] = je_tag.get(zeile.tag, 0) + punkte
    return je_tag
