"""
Rangliste miteinander (Schalter ``rangliste_miteinander``, GLOSSARY.md "Kleine
Rangliste", "Rangliste im Team", "Herausforderung"; ADR 0004, Ergaenzung 22.12.2026):

- ``klein``: Solange weniger als zehn in der Rangliste mitspielen, sehen die, die dem
  zugestimmt haben, einander schon mit Name, Platz und Punkten, dazu den Abstand zum
  naechsten Platz.
- ``team``: Wer im selben Team zugestimmt hat, sieht voneinander, wie viele Antworten
  jede Person in der laufenden Woche geschrieben hat, und was sie zusammen haben.
- ``herausforderung``: Zwei Leute verabreden sich bis Sonntag zu je ``ZIEL`` Antworten
  auf offene Fragen aus dem Thema mit dem meisten Bedarf.

Drei eigene Einwilligungen, jede mit ihrem Wortlaut. Alle sind gegenseitig: Sehen kann
nur, wer selbst zugestimmt hat. Dieses Modul ist rein (keine Datenbank, keine Uhr).

Wer einen Wortlaut aendert, legt eine neue Kennung an und laesst die alte stehen.
"""

import hashlib
from dataclasses import dataclass
from datetime import date
from enum import Enum
from typing import Collection, Dict, Iterable, List, Optional, Tuple

from domain.rangliste import (
    FORTSCHRITT_AB,
    MIN_TEILNEHMENDE,
    Rangliste,
    UnbekannterWortlaut,
    rangliste_bilden,
)


class Freigabe(str, Enum):
    KLEIN = "klein"
    TEAM = "team"
    HERAUSFORDERUNG = "herausforderung"


# So viele Antworten braucht jede der beiden Personen (Entwurf 22.12.2026)
ZIEL = 3
# Weniger offene Fragen im Thema: keine Herausforderung, sie waere nicht zu schaffen
MINDEST_FRAGEN = ZIEL
# So viele Einladungen darf eine Person je Woche schicken
EINLADUNGEN_JE_WOCHE = 3
# So viele Leute schlaegt die App je Woche zum Einladen vor
KANDIDATEN_MAX = 10
# Gemeinsames Wochenziel im Team: so viele Antworten je Person in der Liste
TEAM_ZIEL_JE_PERSON = 5

_WIDERRUF = (
    " Ich kann die Einwilligung jederzeit hier oder im Profilmenü unter "
    "„Datenschutz-Einstellungen“ widerrufen; das wirkt sofort."
)

# Entwurf, vor dem Einschalten zur juristischen Pruefung (Fachfrage im PR)
AKTUELL: Dict[Freigabe, str] = {
    Freigabe.KLEIN: "rangliste-klein-2026-12-22",
    Freigabe.TEAM: "rangliste-team-2026-12-22",
    Freigabe.HERAUSFORDERUNG: "herausforderung-2026-12-22",
}

WORTLAUTE: Dict[Freigabe, Dict[str, str]] = {
    Freigabe.KLEIN: {
        "rangliste-klein-2026-12-22": (
            "Ich willige ausdrücklich ein, dass ich schon in der Rangliste stehe, solange "
            "weniger als zehn mitspielen, mit meinem Namen in der Rangliste, meinem Platz "
            "und meinen Punkten der Saison (Art. 9 Abs. 2 lit. a DSGVO). Sehen können das "
            "nur Angemeldete, die hier selbst zugestimmt haben; das kann auch nur eine "
            "einzige Person sein. In einer so kleinen Runde lässt sich leichter erraten, "
            "wer ich bin und wie stark ich mich bei Gut gesagt engagiere." + _WIDERRUF
        ),
    },
    Freigabe.TEAM: {
        "rangliste-team-2026-12-22": (
            "Ich willige ausdrücklich ein, dass Mitglieder dieses Teams meinen Namen in "
            "der Rangliste sehen und wie viele Antworten ich in der laufenden Woche "
            "geschrieben habe (Art. 9 Abs. 2 lit. a DSGVO). Sehen können das nur "
            "Mitglieder, die für dieses Team selbst zugestimmt haben; das kann auch nur "
            "eine einzige Person sein. Wer mich aus dem Team kennt, kann erkennen, wer "
            "ich bin." + _WIDERRUF
        ),
    },
    Freigabe.HERAUSFORDERUNG: {
        "herausforderung-2026-12-22": (
            "Ich willige ausdrücklich ein, dass andere, die hier selbst zugestimmt haben, "
            "meinen Namen in der Rangliste sehen und mich herausfordern können (Art. 9 "
            "Abs. 2 lit. a DSGVO). Läuft eine Herausforderung zwischen uns, sehen wir "
            "beide voneinander, wie viele der drei Fragen jede Person beantwortet hat. "
            "Wer wen herausgefordert hat, speichert Gut gesagt bis zum Ende der Woche."
            + _WIDERRUF
        ),
    },
}


def wortlaut_pruefen(art: Freigabe, wortlaut: str, ja: bool) -> None:
    """Ein Ja nur zum aktuellen Wortlaut, ein Nein zu jedem bekannten."""
    if wortlaut not in WORTLAUTE[art] or (ja and wortlaut != AKTUELL[art]):
        raise UnbekannterWortlaut(wortlaut)


@dataclass(frozen=True)
class KleineListe:
    rangliste: Rangliste
    eigene_punkte: int
    # Punkte bis zum naechsthoeheren Platz und dessen Nummer; None ganz vorn
    abstand: Optional[int]
    naechster_platz: Optional[int]
    # Wie viele insgesamt mitspielen; None, wenn die Zahl mehr verriete als die Liste
    # und noch unter FORTSCHRITT_AB liegt
    mitspielende: Optional[int]


def kleine_liste(
    punkte: Dict[str, int],
    namen: Dict[str, str],
    ich: str,
    freigegeben: Collection[str],
) -> Optional[KleineListe]:
    """
    Die Rangliste unter MIN_TEILNEHMENDE, nur mit denen in ``freigegeben``. ``punkte``
    sind die Saisonpunkte aller Mitspielenden. None, wenn die Person selbst nicht
    zugestimmt hat oder ab zehn: Dann gilt die Rangliste wie bisher.
    """
    if len(punkte) >= MIN_TEILNEHMENDE or ich not in punkte or ich not in freigegeben:
        return None
    sichtbar = {k: p for k, p in punkte.items() if k in freigegeben}
    rangliste = rangliste_bilden(sichtbar, namen, ich, mindest=1)
    assert rangliste is not None
    eigene = sichtbar[ich]
    hoehere = [p for p in rangliste.oben if p.punkte > eigene]
    naechster = hoehere[-1] if hoehere else None
    gesamt = len(punkte)
    return KleineListe(
        rangliste=rangliste,
        eigene_punkte=eigene,
        abstand=naechster.punkte - eigene if naechster else None,
        naechster_platz=naechster.platz if naechster else None,
        mitspielende=(
            gesamt if gesamt >= FORTSCHRITT_AB or gesamt == len(sichtbar) else None
        ),
    )


@dataclass(frozen=True)
class TeamListe:
    # ``punkte`` je Platz ist hier die Zahl der Antworten der laufenden Woche
    rangliste: Rangliste
    gemeinsam: int
    ziel: int


def team_liste(
    antworten: Dict[str, int], namen: Dict[str, str], ich: str
) -> Optional[TeamListe]:
    """
    Die Rangliste im Team aus der Zahl der Antworten je sichtbarer Person. Summe und
    Ziel nur ueber die Gezeigten: Eine Summe des ganzen Teams verriete, was die anderen
    geschrieben haben.
    """
    if ich not in antworten:
        return None
    rangliste = rangliste_bilden(antworten, namen, ich, mindest=1)
    assert rangliste is not None
    return TeamListe(
        rangliste=rangliste,
        gemeinsam=sum(antworten.values()),
        ziel=TEAM_ZIEL_JE_PERSON * len(antworten),
    )


def kandidaten(
    adressen: Dict[str, str], namen: Dict[str, str], woche: date
) -> List[Tuple[str, str]]:
    """
    Wen die App zum Herausfordern vorschlaegt: hoechstens KANDIDATEN_MAX als (Adresse,
    Name). Die Auswahl wechselt je Woche und haengt nur an der zufaelligen Adresse, nie
    an Punkten: Sonst verriete die Reihenfolge, wer wie weit ist.
    """

    def los(kennung: str) -> str:
        return hashlib.sha256(
            f"{woche.isoformat()}:{adressen[kennung]}".encode()
        ).hexdigest()

    auswahl = sorted((k for k in adressen if k in namen), key=los)[:KANDIDATEN_MAX]
    return sorted(((adressen[k], namen[k]) for k in auswahl), key=lambda e: e[::-1])


def geschafft(fragen: Iterable[str], beantwortet: Iterable[str]) -> int:
    """Wie viele verschiedene Fragen der Herausforderung beantwortet sind, bis ZIEL."""
    return min(ZIEL, len(set(fragen) & set(beantwortet)))
