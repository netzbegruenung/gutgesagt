"""Namensregeln beim Umbenennen eines Teams nach Gruppe (Jura 08.12.2026)."""

import pytest

from domain.teams import gruppe_im_namen, name_normalisiert, schreibkorrektur


def test_normalisiert_gross_klein_leerraum_und_satzzeichen():
    assert name_normalisiert("  Initiative--Sonnenfeld!  e.V. ") == (
        "initiative sonnenfeld e v"
    )


@pytest.mark.parametrize(
    "gruppe, bisher, erwartet",
    [
        ("Initiative Sonnenfeld", "Team Initiative Sonnenfeld 26", True),
        ("initiative, sonnenfeld", "Team Initiative Sonnenfeld 26", True),
        ("Netzfeuerwehr", "Team Sonnenfeld 26", False),
        ("Sonnen", "Team Sonnenfeld 26", False),  # nur ganze Woerter
        ("!!", "Team Sonnenfeld 26", False),
    ],
)
def test_gruppe_im_namen(gruppe, bisher, erwartet):
    assert gruppe_im_namen(gruppe, bisher) is erwartet


@pytest.mark.parametrize(
    "alt, neu, erwartet",
    [
        ("Initiative Sonnenfeld", "Initiative Sonnefeld", True),
        ("Initiative Sonnenfeld", "initiative SONNEN-FELD", True),
        ("Initiative Sonnenfeld", "Initiativ Sonnefeld", True),
        ("Initiative Sonnenfeld", "Initiative Sonnental", False),
        ("Initiative Sonnenfeld", "Verein Talblick", False),
    ],
)
def test_schreibkorrektur_hoechstens_zwei_zeichen(alt, neu, erwartet):
    assert schreibkorrektur(alt, neu) is erwartet
