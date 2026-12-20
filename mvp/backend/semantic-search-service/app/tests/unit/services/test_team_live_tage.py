"""
Team live als Basisfunktion (seit v1.8.0; Sebastian 19.12.2026 „A ⭐ Alltag Vortag, Stunden
nur an Veranstaltungen“, Jura 19.12.2026 Weg A): kein Schalter und kein Enddatum mehr. Die
Admin-Einstellungen ``team_live_von`` / ``team_live_bis`` legen die Veranstaltungstage mit
Stundenbloecken fest. Einen Hinweis an Bestandsmitglieder gibt es nicht (20.12.2026).
"""

from datetime import date

import pytest

import services.team_fortschritt_service as modul
from core.config import Settings
from services.einstellungen_service import (
    EINSTELLUNGEN,
    TEAM_LIVE_BIS,
    TEAM_LIVE_VON,
    EinstellungenService,
    UngueltigerWert,
    einstellungen_service_setzen,
    wert_bereinigen,
)
from services.schalter_service import BASIS, ENDDATUM, SCHALTER, schalter_wirksam

pytestmark = pytest.mark.unit


@pytest.fixture
def gespeichert():
    werte = {}
    einstellungen_service_setzen(
        EinstellungenService(lesen=lambda: werte, setzen=lambda *a: None)
    )
    yield werte
    einstellungen_service_setzen(None)


def test_basisfunktion_ohne_schalter_und_ende():
    assert "team_live" in BASIS
    assert "team_live" not in SCHALTER
    assert ENDDATUM == {}
    assert "team_live_aktiv" not in Settings.model_fields
    assert schalter_wirksam("team_live", Settings()) is True


def test_standard_bdk_ohne_hinweis_einstellung():
    assert EINSTELLUNGEN[TEAM_LIVE_VON].standard() == "2026-12-04"
    assert EINSTELLUNGEN[TEAM_LIVE_BIS].standard() == "2026-12-06"
    # Sebastian 20.12.2026 „C Ohne Hinweis“
    assert "team_live_hinweis_ab" not in EINSTELLUNGEN


@pytest.mark.parametrize("name", [TEAM_LIVE_VON, TEAM_LIVE_BIS])
@pytest.mark.parametrize("wert", ["morgen", "06.12.2026", "2026-13-01"])
def test_einstellungen_nur_als_datum(name, wert):
    with pytest.raises(UngueltigerWert):
        wert_bereinigen(name, wert)


@pytest.mark.parametrize(
    "tag, stunden",
    [
        (date(2026, 12, 3), False),
        (date(2026, 12, 4), True),
        (date(2026, 12, 6), True),
        (date(2026, 12, 7), False),
    ],
)
def test_veranstaltungstage_je_einschliesslich(gespeichert, tag, stunden):
    assert modul._veranstaltungstag_aus_einstellungen(tag) is stunden


def test_kaputtes_datum_kein_veranstaltungstag(gespeichert):
    gespeichert[TEAM_LIVE_VON] = "kaputt"

    assert modul._veranstaltungstag_aus_einstellungen(date(2026, 12, 5)) is False
