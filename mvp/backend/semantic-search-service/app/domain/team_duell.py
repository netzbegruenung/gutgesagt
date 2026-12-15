"""
Duell der Woche (ADR 0004, Ergaenzung 10.12.2026; GLOSSARY.md "Duell der Woche",
"Duellwert", "Doppelsieg", "Wimpel", "Bestmarke"): die Regeln, nach denen Teams gepaart
werden, ihr Duellwert entsteht und was das gepaarte Team davon sieht. Hier steht nur die
Rechnung; wer zaehlt und wann, entscheidet services/team_duell_service.py.

Leitplanken, die hier als Zahl stehen (wer eine aendert, aendert ADR 0004 und Glossar):

- Ein Team tritt erst ab ``MINDESTEINWILLIGENDE`` Mitgliedern mit Duell-Einwilligung an;
  darunter, ab ``BESTMARKE_AB``, spielt es nur gegen die eigene Bestmarke und erscheint bei
  keinem anderen Team.
- Gepaart wird nur innerhalb einer Groessenklasse (``GROESSENKLASSEN``), darin Nachbarn
  nach dem Schnitt der letzten ``SCHNITT_WOCHEN`` Wochen.
- Verglichen wird der Wert je Mitglied (``wert_je_mitglied``), auf ``WERT_SCHRITT``
  gerundet, nie die Summe; der Abstand nur als "knapp" oder "deutlich".
- Gezaehlt wird nur Wirkung bei Menschen ausserhalb beider Teams, mit Deckel je Beitrag.

Die Einwilligung ``team-duell-2026-12-10`` traegt die von Jura gepruefte Fassung (Fassung 2,
10.12.2026). Die Kennung bleibt, weil auf Prod noch keine Antwort gespeichert ist (Schalter
aus); wer den Wortlaut spaeter aendert, vergibt eine neue Kennung. Rechtlich freigegeben
ist der Schalter team_duelle erst durch den Maintainer.
"""

import math
from dataclasses import dataclass
from enum import StrEnum
from typing import Dict, List, Optional, Sequence, Tuple

# --- Einwilligung ----------------------------------------------------------------

DUELL_KENNUNG = "team-duell-2026-12-10"

# {team} steht fuer den Namen des Teams. Gepruefte Fassung (Jura 10.12.2026, woertlich);
# eine geaenderte Fassung bekommt eine neue Kennung, diese bleibt dann fuer vorhandene
# Nachweise lesbar.
DUELL_WORTLAUTE: Dict[str, str] = {
    "team-duell-2026-12-10": (
        "Auf Wunsch zählt deine Wirkung bei anderen für Team {team} im Duell der Woche. "
        "Ein zweites, ähnlich großes Team sieht dann, angemeldet und nur in der App, "
        "euren Teamnamen (bei Teams nach Ort oder Gruppe also auch diesen), euer Motiv, "
        "eure Größenklasse und euren gerundeten Wert je Mitglied, nie dich und nie eine "
        "Summe. Weil wir grüne Argumente sammeln, lässt das auf die politische Haltung "
        "eures Teams schließen (Art. 9 Abs. 2 lit. a DSGVO). Was zählt: Antworten, "
        "„Ja, gepostet“ sowie Nutzung und Zustimmung durch andere; mehr in der "
        "Datenschutzerklärung. Freiwillig; Widerruf jederzeit unter „Fortschritt“, "
        "Reiter „Teams“. Er gilt sofort; schon Gezähltes bleibt im Wert dieser Woche."
    ),
}

# Fuer die Gruppenleitung eines Teams nach Gruppe (Jura 10.12.2026, woertlich): ein Satz
# in der Zustimmungsmail neuer Gruppen und die einmalige Info an bestehende. Beide schickt
# der Admin selbst, die App kennt keine Adresse einer Gruppenleitung. Ohne Antwort darf
# das Team mitmachen; ein Widerspruch wird zum Haekchen "nicht ins Duell" am Team.
DUELL_GRUPPEN_SATZ = (
    "Macht euer Team beim freiwilligen Duell der Woche mit, sieht ein zweites, ähnlich "
    "großes Team euren Teamnamen und einen gerundeten Wert je Mitglied, nie einzelne "
    "Personen. Wollt ihr das nicht, sagt kurz Bescheid, dann nimmt euer Team nicht an "
    "Duellen teil."
)

# Kennungen, die neue Einwilligungen tragen duerfen und die zaehlen
DUELL_GELTEND = frozenset({DUELL_KENNUNG})

KNOPF_JA = "Ja, mit ins Duell"
KNOPF_NEIN = "Nein, ohne Duell"

# --- Schwellen und Klassen -------------------------------------------------------

MINDESTEINWILLIGENDE = 5
# Kleine Teams: erst ab 3, mit 2 verriete jede Stufe die andere Person (Jura-Frage 5)
BESTMARKE_AB = 3

# (von, bis) Mitglieder mit Duell-Einwilligung, bis None = offen
GROESSENKLASSEN: Tuple[Tuple[int, Optional[int]], ...] = (
    (5, 9),
    (10, 24),
    (25, 99),
    (100, None),
)

SCHNITT_WOCHEN = 4

# Laenge der gemeinsamen Liste: je so viele Mitglieder beider Teams eine Aussage
LISTE_MITGLIEDER_JE_AUSSAGE = 6
LISTE_MIN = 3
LISTE_MAX = 12

# --- Gewichte und Deckel ---------------------------------------------------------


class Wirkung(StrEnum):
    """Was in den Duellwert eingeht."""

    NUTZUNG = "nutzung"
    ZUSTIMMUNG = "zustimmung"
    # Antwort eines Mitglieds auf eine Aussage der Liste, die jemand ausserhalb nutzt
    ANTWORT_MIT_ECHO = "antwort_echo"
    GEPOSTET = "gepostet"


GEWICHT: Dict[Wirkung, int] = {
    Wirkung.NUTZUNG: 1,
    Wirkung.ZUSTIMMUNG: 1,
    Wirkung.ANTWORT_MIT_ECHO: 3,
    Wirkung.GEPOSTET: 2,
}

# Hoechstens so oft je Beitrag und Woche
DECKEL_JE_BEITRAG: Dict[Wirkung, int] = {
    Wirkung.NUTZUNG: 5,
    Wirkung.ZUSTIMMUNG: 3,
}
# Nutzung ohne Anmeldung: hoechstens so viele Punkte je Autorin, Team und Woche
DECKEL_OHNE_ANMELDUNG = 10

# --- Wert, Abstand, Bestmarke ----------------------------------------------------

WERT_SCHRITT = 0.5
# "knapp" heisst: unter DEUTLICH_AB und unter DEUTLICH_ANTEIL des hoeheren Werts
DEUTLICH_AB = 1.0
DEUTLICH_ANTEIL = 0.25

# Stufen der Bestmarke: Wert je Mitglied, ab dem die Stufe 1 bis 5 erreicht ist
BESTMARKE_STUFEN: Tuple[float, ...] = (0.5, 1.0, 2.0, 4.0, 7.0)

KNAPP = "knapp"
DEUTLICH = "deutlich"


def groessenklasse(einwilligende: int) -> Optional[int]:
    """Index der Groessenklasse; None unter MINDESTEINWILLIGENDE (kein Duell)."""
    for index, (von, bis) in enumerate(GROESSENKLASSEN):
        if einwilligende >= von and (bis is None or einwilligende <= bis):
            return index
    return None


def klasse_text(index: int) -> str:
    """Die Groessenklasse als Text fuer das gepaarte Team: "5–9", "ab 100"."""
    von, bis = GROESSENKLASSEN[index]
    return f"ab {von}" if bis is None else f"{von}–{bis}"


def tritt_an(einwilligende: int) -> bool:
    return groessenklasse(einwilligende) is not None


def spielt_bestmarke(einwilligende: int) -> bool:
    """Ob ein Team die Woche mitzaehlt, mit Partner oder nur gegen die Bestmarke."""
    return einwilligende >= BESTMARKE_AB


def wert_je_mitglied(punkte: int, mitglieder: int) -> float:
    """Der Duellwert je Mitglied, auf WERT_SCHRITT gerundet (halbe Schritte aufwaerts)."""
    if mitglieder <= 0:
        return 0.0
    schritte = math.floor(punkte / mitglieder / WERT_SCHRITT + 0.5)
    return schritte * WERT_SCHRITT


def abstand(eigener: float, anderer: float) -> Optional[str]:
    """Der Abstand zweier gerundeter Werte: None bei Gleichstand, sonst knapp/deutlich."""
    differenz = abs(eigener - anderer)
    if differenz == 0:
        return None
    grenze = min(DEUTLICH_AB, DEUTLICH_ANTEIL * max(eigener, anderer))
    return DEUTLICH if differenz >= grenze else KNAPP


def bestmarke_stufe(bester_wert: float) -> int:
    """Stufe 0 bis 5 aus dem besten Wert je Mitglied der Saison."""
    return sum(1 for schwelle in BESTMARKE_STUFEN if bester_wert >= schwelle)


def listen_laenge(mitglieder_a: int, mitglieder_b: int, verfuegbar: int) -> int:
    """Wie viele Aussagen die gemeinsame Liste hat; nie mehr als es offene gibt."""
    wunsch = math.ceil((mitglieder_a + mitglieder_b) / LISTE_MITGLIEDER_JE_AUSSAGE)
    return min(verfuegbar, max(LISTE_MIN, min(LISTE_MAX, wunsch)))


def doppelsieg(liste: Sequence[str], zu: Sequence[str]) -> bool:
    """Beide zusammen haben jede Aussage der Liste beantwortet."""
    return bool(liste) and set(liste) <= set(zu)


@dataclass(frozen=True)
class Kandidat:
    """Ein Team am Montag: Schluessel, Mitglieder mit Duell-Einwilligung, Schnitt."""

    schluessel: Tuple[str, str]
    einwilligende: int
    # Schnitt des Werts je Mitglied der letzten SCHNITT_WOCHEN Wochen; None ohne Wochen
    schnitt: Optional[float] = None


def paaren(
    kandidaten: Sequence[Kandidat],
) -> Tuple[List[Tuple[Kandidat, Kandidat]], List[Kandidat]]:
    """
    Paare je Groessenklasse, Nachbarn nach Schnitt (ohne Schnitt zuerst, dann aufsteigend,
    bei Gleichstand nach Name). Bleibt in einer Klasse eins uebrig, spielt das Team mit
    dem hoechsten Schnitt gegen die eigene Bestmarke; es ist das einzige ohne Nachbarn
    darueber. Teams unter der Duell-Schwelle kommen gar nicht hierher.
    Gibt (Paare, ohne Partner) zurueck.
    """
    je_klasse: Dict[int, List[Kandidat]] = {}
    for kandidat in kandidaten:
        klasse = groessenklasse(kandidat.einwilligende)
        if klasse is not None:
            je_klasse.setdefault(klasse, []).append(kandidat)
    paare: List[Tuple[Kandidat, Kandidat]] = []
    allein: List[Kandidat] = []
    for klasse in sorted(je_klasse):
        reihe = sorted(
            je_klasse[klasse],
            key=lambda k: (
                k.schnitt is not None,
                k.schnitt or 0.0,
                k.schluessel,
            ),
        )
        if len(reihe) % 2:
            allein.append(reihe.pop())
        paare.extend((reihe[i], reihe[i + 1]) for i in range(0, len(reihe), 2))
    return paare, allein
