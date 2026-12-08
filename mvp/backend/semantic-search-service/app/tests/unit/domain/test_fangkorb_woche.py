"""
Fangkorb diese Woche: nur grobe Zahlen, Themen-Chips erst ab drei Einwuerfen
(Jura-Grenze 07.12.2026, domain/fangkorb_woche.py).
"""

import pytest

from domain.fangkorb_woche import (
    RUND_AB,
    THEMA_AB,
    GrobeZahl,
    fangkorb_woche,
    grob,
    grob_thema,
)


@pytest.mark.unit
@pytest.mark.parametrize(
    "anzahl, erwartet",
    [
        (0, GrobeZahl("keine")),
        (-1, GrobeZahl("keine")),
        (1, GrobeZahl("einige")),
        (2, GrobeZahl("einige")),
        (3, GrobeZahl("genau", 3)),
        (9, GrobeZahl("genau", 9)),
        (10, GrobeZahl("rund", 10)),
        (12, GrobeZahl("rund", 10)),
        (13, GrobeZahl("rund", 15)),
        (99, GrobeZahl("rund", 100)),
        (104, GrobeZahl("rund", 100)),
        (105, GrobeZahl("rund", 110)),
    ],
)
def test_grob(anzahl, erwartet):
    assert grob(anzahl) == erwartet


@pytest.mark.unit
def test_kleine_zahlen_ohne_zahl():
    """Unter drei steht keine Zahl in der Antwort."""
    assert grob(1).zahl is None and grob(2).zahl is None


@pytest.mark.unit
def test_thema_erst_ab_drei():
    assert THEMA_AB == 3
    woche = fangkorb_woche(
        20, 4, {"klima": 3, "verkehr": 2, "energie-heizen": 12, "gibt-es-nicht": 9}
    )

    assert woche.themen == [
        ("klima", GrobeZahl("einige")),
        ("energie-heizen", GrobeZahl("rund", 10)),
    ]
    assert woche.gefangen == GrobeZahl("rund", 20)
    assert woche.warten == GrobeZahl("genau", 4)


@pytest.mark.unit
def test_unter_drei_je_thema_kein_chip():
    assert fangkorb_woche(2, 2, {"klima": 2}).themen == []


@pytest.mark.unit
def test_themen_in_der_reihenfolge_der_liste():
    woche = fangkorb_woche(10, 0, {"verkehr": 5, "klima": 4})

    assert [s for s, _ in woche.themen] == ["klima", "verkehr"]


@pytest.mark.unit
@pytest.mark.parametrize(
    "anzahl, erwartet",
    [
        (3, GrobeZahl("einige")),
        (9, GrobeZahl("einige")),
        (10, GrobeZahl("rund", 10)),
        (13, GrobeZahl("rund", 15)),
    ],
)
def test_thema_unter_rund_ab_ohne_zahl(anzahl, erwartet):
    """Im Chip steht von 3 bis 9 keine Zahl, ab RUND_AB gerundet (Jura 08.12.2026)."""
    assert RUND_AB == 10
    assert grob_thema(anzahl) == erwartet


@pytest.mark.unit
def test_gesamtzahlen_bleiben_von_3_bis_9_genau():
    woche = fangkorb_woche(7, 5, {"klima": 7})

    assert woche.gefangen == GrobeZahl("genau", 7)
    assert woche.warten == GrobeZahl("genau", 5)
    assert woche.themen == [("klima", GrobeZahl("einige"))]
