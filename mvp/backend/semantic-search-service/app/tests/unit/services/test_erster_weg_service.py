"""
Erster Weg je Kampagnenwort und Tag (services/erster_weg_service.py): Zaehlen mit dem
heutigen Tag, Summen der letzten 30 Tage, unter 5 ohne Zahl.
"""

from datetime import date
from unittest.mock import MagicMock

import pytest

from services.ankunft_service import ANKUNFT_TAGE
from services.erster_weg_service import (
    ERSTER_WEG_TAGE,
    MINDESTZAHL,
    SCHRITTE,
    ErsterWegService,
    ErsterWegSumme,
    schritt_pruefen,
)

pytestmark = pytest.mark.unit

HEUTE = date(2026, 12, 19)


def test_zaehlen_mit_heutigem_tag():
    repository = MagicMock()

    ErsterWegService(repository).zaehlen("g1", "gesucht", heute=HEUTE)

    repository.zaehlen.assert_called_once_with("g1", "gesucht", HEUTE)


def test_summen_ab_dem_ersten_tag_des_fensters():
    repository = MagicMock()
    repository.summen.return_value = []

    ErsterWegService(repository).summen(tage=30, heute=HEUTE)

    repository.summen.assert_called_once_with(date(2026, 11, 20))


def test_unter_fuenf_ohne_zahl():
    """Sebastian 19.12.2026: „Immer ab 5 sichtbar, nicht erst ab 10.“"""
    repository = MagicMock()
    repository.summen.return_value = [
        ("g1", "gesucht", 4),
        ("g1", "kopiert", 5),
        ("sticker", "perle_ueben", 1),
    ]

    zeilen = ErsterWegService(repository).summen(heute=HEUTE)

    assert MINDESTZAHL == 5
    assert zeilen == [
        ErsterWegSumme(k="g1", schritt="gesucht", anzahl=None),
        ErsterWegSumme(k="g1", schritt="kopiert", anzahl=5),
        ErsterWegSumme(k="sticker", schritt="perle_ueben", anzahl=None),
    ]


def test_reihenfolge_je_wort_wie_die_schritte_und_fremde_schritte_fallen_weg():
    repository = MagicMock()
    # Die Datenbank sortiert alphabetisch; angezeigt wird in der Reihenfolge der Schritte.
    repository.summen.return_value = [
        ("bdk", "gepostet", 7),
        ("bdk", "perle_finden", 9),
        ("bdk", "alt", 50),
    ]

    zeilen = ErsterWegService(repository).summen(heute=HEUTE)

    assert [z.schritt for z in zeilen] == ["perle_finden", "gepostet"]


def test_schritte_sind_die_drei_perlen_und_drei_handlungen():
    assert SCHRITTE == (
        "perle_finden",
        "perle_ueben",
        "perle_mitschreiben",
        "gesucht",
        "kopiert",
        "gepostet",
    )
    # Spalte erster_weg_je_tag.schritt
    assert all(len(s) <= 20 for s in SCHRITTE)


@pytest.mark.parametrize(
    "schritt,erwartet",
    [("gesucht", "gesucht"), ("Gesucht", None), ("", None), (None, None), ("x", None)],
)
def test_schritt_pruefen(schritt, erwartet):
    assert schritt_pruefen(schritt) == erwartet


def test_frist_wie_die_ankunft():
    assert ERSTER_WEG_TAGE == ANKUNFT_TAGE == 365
