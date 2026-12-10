"""
Regeln des Duells der Woche (domain/team_duell.py, ADR 0004 Ergaenzung 10.12.2026):
Groessenklassen, Paarung nach Nachbarn, Wert je Mitglied, Abstand, Bestmarke, Liste.
"""

import pytest

from domain.team_duell import (
    DEUTLICH,
    DUELL_GELTEND,
    DUELL_KENNUNG,
    DUELL_WORTLAUTE,
    KNAPP,
    Kandidat,
    abstand,
    bestmarke_stufe,
    doppelsieg,
    groessenklasse,
    klasse_text,
    listen_laenge,
    paaren,
    spielt_bestmarke,
    tritt_an,
    wert_je_mitglied,
)

pytestmark = pytest.mark.unit


@pytest.mark.parametrize(
    "n, klasse",
    [
        (2, None),
        (4, None),
        (5, 0),
        (9, 0),
        (10, 1),
        (24, 1),
        (25, 2),
        (99, 2),
        (100, 3),
    ],
)
def test_groessenklassen(n, klasse):
    assert groessenklasse(n) == klasse
    assert tritt_an(n) is (klasse is not None)


def test_klasse_als_text():
    assert klasse_text(0) == "5–9"
    assert klasse_text(3) == "ab 100"


def test_bestmarke_erst_ab_drei():
    assert not spielt_bestmarke(2)
    assert spielt_bestmarke(3)


def test_wert_je_mitglied_auf_halbe_gerundet_nie_summe():
    assert wert_je_mitglied(12, 5) == 2.5  # 2,4
    assert wert_je_mitglied(11, 5) == 2.0  # 2,2
    assert wert_je_mitglied(0, 5) == 0.0
    assert wert_je_mitglied(5, 0) == 0.0


def test_abstand_gleichauf_knapp_deutlich():
    assert abstand(2.0, 2.0) is None
    assert abstand(4.0, 3.5) == KNAPP
    # ab 1 deutlich
    assert abstand(5.0, 4.0) == DEUTLICH
    # ab einem Viertel des hoeheren Werts deutlich, auch unter 1
    assert abstand(1.0, 0.5) == DEUTLICH


def test_bestmarke_stufen():
    assert bestmarke_stufe(0) == 0
    assert bestmarke_stufe(0.5) == 1
    assert bestmarke_stufe(3.5) == 3
    assert bestmarke_stufe(20) == 5


def test_listen_laenge():
    assert listen_laenge(5, 5, 100) == 3
    assert listen_laenge(30, 30, 100) == 10
    assert listen_laenge(200, 200, 100) == 12
    # nie mehr, als es gibt
    assert listen_laenge(30, 30, 4) == 4


def test_doppelsieg_nur_mit_ganzer_liste():
    assert doppelsieg(["a", "b"], ["b", "a"])
    assert not doppelsieg(["a", "b"], ["a"])
    assert not doppelsieg([], [])


def _k(name, n, schnitt=None):
    return Kandidat((name, "S"), n, schnitt)


def test_paaren_nur_in_derselben_klasse_und_nach_nachbarn():
    paare, allein = paaren(
        [
            _k("A", 6, 1.0),
            _k("B", 7, 3.0),
            _k("C", 8, 1.2),
            _k("D", 9, 2.9),
            _k("E", 20, 1.0),
        ]
    )
    namen = {tuple(sorted((a.schluessel[0], b.schluessel[0]))) for a, b in paare}
    assert namen == {("A", "C"), ("B", "D")}
    assert [k.schluessel[0] for k in allein] == ["E"]


def test_paaren_ohne_vorgeschichte_vorn_der_hoechste_bleibt_uebrig():
    paare, allein = paaren([_k("A", 5, 2.0), _k("B", 5), _k("C", 5, 1.0)])
    assert [k.schluessel[0] for k in allein] == ["A"]
    assert {paare[0][0].schluessel[0], paare[0][1].schluessel[0]} == {"B", "C"}


def test_kleine_teams_werden_nie_gepaart():
    paare, allein = paaren([_k("A", 3), _k("B", 4)])
    assert paare == [] and allein == []


def test_wortlaut_geprueft_und_geltend():
    """Gepruefte Fassung (Jura 10.12.2026): Ort und Gruppe, was zaehlt, "sofort", Ort."""
    assert DUELL_KENNUNG == "team-duell-2026-12-10"
    assert DUELL_KENNUNG in DUELL_GELTEND
    text = DUELL_WORTLAUTE[DUELL_KENNUNG]
    assert "{team}" in text
    assert "Art. 9" in text
    assert "(bei Teams nach Ort oder Gruppe also auch diesen)" in text
    assert "Was zählt: Antworten, „Ja, gepostet“ sowie Nutzung und Zustimmung" in text
    assert "unter „Fortschritt“, Reiter „Teams“. Er gilt sofort;" in text
    assert "Meine Teams" not in text
