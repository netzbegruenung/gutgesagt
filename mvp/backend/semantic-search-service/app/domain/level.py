"""
Level aus den Gesamtpunkten (GLOSSARY.md "Level", #564; Schalter ``punkteflug``).

Das Level ist nur eine Darstellung der Punkte: Es wird bei jedem Abruf aus den
Gesamtpunkten gerechnet und nirgends gespeichert, es entstehen keine neuen Daten je Konto
(Entscheidung Maintainer 09.12.2026). Sinken die Punkte (Sperre, Loeschen, Spielgefuehl
"Aus", Haeppchen nach 400 Tagen), sinkt das Level mit.

Die Schwellen stehen in der Konfiguration (``punkteflug_level_schwellen``): die
Gesamtpunkte, ab denen Level 2, 3, ... beginnen. Nach der letzten Schwelle waechst jedes
weitere Level um den Abstand der letzten beiden (bei nur einer Schwelle um sie selbst).

Fuer den Flug nach einer Aktion (``punkteflug_berechnen``) rechnet der Server vorher und
nachher; ein Level-up ist, wenn das Level nachher hoeher ist. Gefeiert wird damit genau
einmal, aus der Antwort der Aktion, ohne Speicher.
"""

from dataclasses import dataclass
from typing import Sequence, Tuple


@dataclass(frozen=True)
class Levelstand:
    level: int
    # Punkte seit Beginn dieses Levels
    im_level: int
    # Punkte vom Beginn dieses Levels bis zum naechsten
    spanne: int

    @property
    def bis_naechstes(self) -> int:
        return self.spanne - self.im_level

    @property
    def anteil(self) -> float:
        return self.im_level / self.spanne


@dataclass(frozen=True)
class Punkteflug:
    """Was eine Aktion an den Punkten geaendert hat, fuer Flug und Level-up."""

    # Neu dazu, nie unter 0 (sinkt der Stand, fliegt nichts)
    punkte_dazu: int
    level_vorher: int
    stand: Levelstand

    @property
    def level_up(self) -> bool:
        return self.stand.level > self.level_vorher


def _pruefen(schwellen: Sequence[int]) -> None:
    if not schwellen:
        raise ValueError("Keine Level-Schwellen")
    vorige = 0
    for schwelle in schwellen:
        if schwelle <= vorige:
            raise ValueError("Level-Schwellen muessen positiv und steigend sein")
        vorige = schwelle


def schwellen_lesen(text: str) -> Tuple[int, ...]:
    """Die Schwellen aus der Konfiguration, kommagetrennt; Kaputtes faellt sofort auf."""
    try:
        schwellen = tuple(int(teil.strip()) for teil in text.split(","))
    except ValueError:
        raise ValueError("Level-Schwellen sind keine Zahlen") from None
    _pruefen(schwellen)
    return schwellen


def level_berechnen(gesamt: int, schwellen: Sequence[int]) -> Levelstand:
    _pruefen(schwellen)
    gesamt = max(0, gesamt)
    beginn = 0
    for level, schwelle in enumerate(schwellen, start=1):
        if gesamt < schwelle:
            return Levelstand(
                level=level, im_level=gesamt - beginn, spanne=schwelle - beginn
            )
        beginn = schwelle
    letzte = schwellen[-1]
    abstand = letzte - (schwellen[-2] if len(schwellen) > 1 else 0)
    weitere, im_level = divmod(gesamt - letzte, abstand)
    return Levelstand(
        level=len(schwellen) + 1 + weitere, im_level=im_level, spanne=abstand
    )


def punkteflug_berechnen(
    vorher: int, nachher: int, schwellen: Sequence[int]
) -> Punkteflug:
    return Punkteflug(
        punkte_dazu=max(0, nachher - vorher),
        level_vorher=level_berechnen(vorher, schwellen).level,
        stand=level_berechnen(nachher, schwellen),
    )
