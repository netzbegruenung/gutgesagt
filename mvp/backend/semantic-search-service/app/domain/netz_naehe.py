"""
Naehe im Netz (GLOSSARY "Naehe"): wie nah sich zwei gezeigte Knoten stehen, von 0 (fern)
bis 1 (fast gleich). Das Netz legt danach Nahes dicht beieinander und Fernes weiter weg.

Eine reine Rechnung aus dem, was es schon gibt:

- der Kosinus der Einbettungen (dasselbe Mass wie die Suche), auf die Spanne gestreckt, in
  der e5 ueberhaupt unterscheidet, je Paarart (NAEHE_KOSINUS_SPANNE in core/config.py:
  Aussagen und Beitraege sind verschieden eingebettet);
- der Anteil gemeinsamer Themen (Jaccard), nur wenn beide Knoten Themen haben: Beitraege
  und Aussagen ohne Thema sind darin unbekannt, nicht fern;
- ein Zuschlag fuer eine direkte Verknuepfung (antwort, variante);
- ein Zuschlag fuer geteilte Antworten zweier Aussagen (Entscheidung 17.12.2026): Antwortet
  derselbe sichtbare Beitrag auf beide, sagen sie vermutlich Aehnliches. Eine geteilte gibt den
  Zuschlag einer direkten Verknuepfung, mehr geteilte etwas mehr, gesaettigt (geteilt_zuschlag).

Fehlt ein Bestandteil, zaehlt der andere allein. Fehlen Vektor und Themen, gilt fuer eine Kante
die Grundnaehe ihrer Art, fuer zwei Aussagen mit geteilter Antwort NAEHE_GETEILT_GRUND plus
Zuschlag, fuer ein Paar ohne beides gibt es keine Naehe.

Wer hier Knoten hineingibt, hat sie schon auf Sichtbarkeit geprueft (services/
nachbarn_service.py): Was nicht gezeigt wird, fliesst nicht ein. Nichts wird gespeichert.
"""

from collections import Counter
from dataclasses import dataclass
from typing import Callable, Dict, FrozenSet, List, Mapping, Optional, Sequence, Tuple
import uuid

import numpy as np

from core.config import (
    NAEHE_BONUS_DIREKT,
    NAEHE_BONUS_GETEILT,
    NAEHE_GETEILT_GRUND,
    NAEHE_GETEILT_PLUS,
    NAEHE_GETEILT_SATT,
    NAEHE_GEWICHT_KOSINUS,
    NAEHE_GEWICHT_THEMEN,
    NAEHE_KOSINUS_SPANNE,
    NAEHE_PAAR_AB,
    NAEHE_PAARE_HOECHSTENS,
)

DIREKT = frozenset({"antwort", "variante"})
"""Kantenarten, die eine Verknuepfung im Bestand sind (nicht nur Aehnlichkeit)."""

GRUNDNAEHE: Dict[str, float] = {
    "variante": 0.8,
    "antwort": 0.6,
    "aehnlich": 0.6,
    "thema": 0.4,
}
"""Naehe einer Kante, wenn weder Vektor noch Themen Anhalt geben."""


@dataclass(frozen=True)
class NaeheKnoten:
    id: uuid.UUID
    # Die Einbettung aus Qdrant; None, wenn der Punkt keinen Vektor hat
    vektor: Optional[Sequence[float]]
    # Themenschluessel; leer heisst unbekannt (Beitraege, Aussagen ohne Thema)
    themen: FrozenSet[str]
    # Aussage ("query: ") oder Beitrag ("passage: "): bestimmt die Spanne des Kosinus
    aussage: bool = True


@dataclass(frozen=True)
class Paar:
    """Zwei Nachbarn ohne Kante zwischen sich, die sich nah sind; a < b nach Text der ID."""

    a: uuid.UUID
    b: uuid.UUID
    naehe: float


def gestreckt(kosinus: float, aussagen: int = 2) -> float:
    """Den Kosinus auf 0..1 strecken, je nachdem wie viele der beiden Aussagen sind."""
    unten, oben = NAEHE_KOSINUS_SPANNE[aussagen]
    return min(1.0, max(0.0, (kosinus - unten) / (oben - unten)))


def jaccard(a: FrozenSet[str], b: FrozenSet[str]) -> Optional[float]:
    """Anteil gemeinsamer Themen; None, wenn einer keine hat."""
    if not a or not b:
        return None
    return len(a & b) / len(a | b)


def _gemischt(kosinus: Optional[float], themen: Optional[float]) -> Optional[float]:
    teile = []
    if kosinus is not None:
        teile.append((NAEHE_GEWICHT_KOSINUS, kosinus))
    if themen is not None:
        teile.append((NAEHE_GEWICHT_THEMEN, themen))
    if not teile:
        return None
    return sum(g * w for g, w in teile) / sum(g for g, _ in teile)


Geteilt = Mapping[FrozenSet[uuid.UUID], int]
"""Je Paar von Aussagen (frozenset der beiden IDs): wie viele sichtbare Antworten sie teilen."""


def geteilt_zuschlag(anzahl: int) -> float:
    """
    Der Zuschlag fuer ``anzahl`` geteilte Antworten: 0 ohne, NAEHE_BONUS_GETEILT fuer eine, linear
    mehr bis NAEHE_GETEILT_SATT (dort + NAEHE_GETEILT_PLUS), darueber gleich (gesaettigt).
    """
    if anzahl <= 0:
        return 0.0
    if NAEHE_GETEILT_SATT <= 1:
        return NAEHE_BONUS_GETEILT + NAEHE_GETEILT_PLUS
    anteil = min(anzahl - 1, NAEHE_GETEILT_SATT - 1) / (NAEHE_GETEILT_SATT - 1)
    return NAEHE_BONUS_GETEILT + NAEHE_GETEILT_PLUS * anteil


def _mit_kante(
    grund: Optional[float], kante: Optional[str], geteilt: int = 0
) -> Optional[float]:
    if grund is None:
        if not geteilt:
            return GRUNDNAEHE.get(kante) if kante else None
        grund = NAEHE_GETEILT_GRUND
    if kante in DIREKT:
        grund += NAEHE_BONUS_DIREKT
    grund += geteilt_zuschlag(geteilt)
    return round(min(1.0, grund), 2)


def _kosinus_matrix(
    knoten: List[NaeheKnoten],
) -> Dict[uuid.UUID, Dict[uuid.UUID, float]]:
    """Alle Kosinus auf einmal (eine Matrixmultiplikation statt n^2 Schleifen)."""
    mit = [k for k in knoten if k.vektor is not None and len(k.vektor)]
    if len(mit) < 2:
        return {}
    # Die haeufigste Laenge gilt (im Uebergang zwischen Modellen); kleinere Laenge bei Gleichstand
    laenge = min(
        Counter(len(k.vektor) for k in mit).most_common(), key=lambda x: (-x[1], x[0])
    )[0]
    mit = [k for k in mit if len(k.vektor) == laenge]
    m = np.asarray([k.vektor for k in mit], dtype=np.float32)
    normen = np.linalg.norm(m, axis=1, keepdims=True)
    normen[normen == 0] = 1
    m = m / normen
    werte = m @ m.T
    return {
        a.id: {b.id: float(werte[i, j]) for j, b in enumerate(mit)}
        for i, a in enumerate(mit)
    }


def _rechner(
    je_id: Dict[uuid.UUID, NaeheKnoten], geteilt: Optional[Geteilt]
) -> Callable[[NaeheKnoten, NaeheKnoten, Optional[str]], Optional[float]]:
    kos = _kosinus_matrix(list(je_id.values()))
    geteilt = geteilt or {}

    def zwischen(a: NaeheKnoten, b: NaeheKnoten, kante: Optional[str]):
        k = kos.get(a.id, {}).get(b.id)
        gestreckter = (
            None if k is None else gestreckt(k, int(a.aussage) + int(b.aussage))
        )
        # Geteilte Antworten zaehlen nur zwischen zwei Aussagen
        teilen = (
            geteilt.get(frozenset((a.id, b.id)), 0) if a.aussage and b.aussage else 0
        )
        return _mit_kante(
            _gemischt(gestreckter, jaccard(a.themen, b.themen)), kante, teilen
        )

    return zwischen


def naehe_im_netz(
    knoten: List[NaeheKnoten],
    kanten: List[Tuple[uuid.UUID, uuid.UUID, str]],
    mitte: uuid.UUID,
    geteilt: Optional[Geteilt] = None,
) -> Tuple[Dict[Tuple[uuid.UUID, uuid.UUID], float], List[Paar]]:
    """
    Die Naehe jeder Kante (von, zu) und die starken Paare zwischen Nachbarn: ohne die
    Mitte, ohne schon verbundene, ab NAEHE_PAAR_AB, hoechstens NAEHE_PAARE_HOECHSTENS,
    die naechsten zuerst (bei Gleichstand nach ID, damit das Bild nicht springt).
    ``geteilt``: geteilte sichtbare Antworten je Paar von Aussagen (siehe geteilt_zuschlag).
    """
    je_id = {k.id: k for k in knoten}
    zwischen = _rechner(je_id, geteilt)

    an_kanten: Dict[Tuple[uuid.UUID, uuid.UUID], float] = {}
    verbunden = set()
    for von, zu, art in kanten:
        verbunden.add(frozenset((von, zu)))
        if von in je_id and zu in je_id:
            wert = zwischen(je_id[von], je_id[zu], art)
            if wert is not None:
                an_kanten[(von, zu)] = wert

    nachbarn = sorted(
        (k for k in je_id.values() if k.id != mitte), key=lambda k: str(k.id)
    )
    paare: List[Paar] = []
    for i, a in enumerate(nachbarn):
        for b in nachbarn[i + 1 :]:
            if frozenset((a.id, b.id)) in verbunden:
                continue
            wert = zwischen(a, b, None)
            if wert is not None and wert >= NAEHE_PAAR_AB:
                paare.append(Paar(a.id, b.id, wert))
    paare.sort(key=lambda p: (-p.naehe, str(p.a), str(p.b)))
    return an_kanten, paare[:NAEHE_PAARE_HOECHSTENS]


def naehe_der_paare(
    knoten: List[NaeheKnoten], geteilt: Optional[Geteilt] = None
) -> List[Paar]:
    """
    Die Naehe jedes Paars der gegebenen Knoten, ohne Schwelle und ohne Deckel (wenige Knoten:
    die Aussagen der Sternbilder auf der Beitragsseite, hoechstens drei). Paare ohne jeden
    Anhalt fehlen. Geordnet nach ID, damit das Bild nicht springt.
    """
    je_id = {k.id: k for k in knoten}
    zwischen = _rechner(je_id, geteilt)
    alle = sorted(je_id.values(), key=lambda k: str(k.id))
    paare: List[Paar] = []
    for i, a in enumerate(alle):
        for b in alle[i + 1 :]:
            wert = zwischen(a, b, None)
            if wert is not None:
                paare.append(Paar(a.id, b.id, wert))
    return paare
