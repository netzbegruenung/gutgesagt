"""
Endpunkte der Haeppchen-Punkte (api/v1/haeppchen.py, Schalter haeppchen_punkte):
nie 404, nur angemeldet, nur Woche, Art und "beste" im Body.
"""

from datetime import date
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import haeppchen as modul
from dependencies import require_art9_einwilligung
from services.haeppchen_punkte_service import Haeppchenstand
from services.haeppchen_service import HaeppchenUngueltig

pytestmark = [pytest.mark.unit, pytest.mark.api]

KIM = {"X-User": "kim"}
URL = "/api/v1/haeppchen"


def _client(wirksam=True):
    dienst = Mock()
    dienst.wirksam.return_value = wirksam
    dienst.punkte_fuer.side_effect = lambda beste: 15 if beste else 5
    dienst.erledigt = AsyncMock(
        return_value=Haeppchenstand(sammelt=True, punkte_dazu=15, punkte_woche=40)
    )
    dienst.stand = AsyncMock(return_value=Haeppchenstand(sammelt=False))
    app = FastAPI()
    app.include_router(modul.router, prefix=URL)
    app.dependency_overrides[modul._punkte_service] = lambda: dienst
    app.dependency_overrides[require_art9_einwilligung] = lambda: None
    return TestClient(app), dienst


def test_schalter_aus_200_aktiv_false():
    client, dienst = _client(wirksam=False)
    antwort = client.post(
        f"{URL}/geuebt",
        json={"woche": "2026-12-07", "art": "antworten"},
        headers=KIM,
    )
    assert antwort.status_code == 200
    assert antwort.json()["aktiv"] is False
    dienst.erledigt.assert_not_called()


def test_geuebt_mit_bester_wahl():
    client, dienst = _client()
    antwort = client.post(
        f"{URL}/geuebt",
        json={"woche": "2026-12-07", "art": "antworten", "beste": True},
        headers=KIM,
    )
    assert antwort.status_code == 200
    daten = antwort.json()
    assert daten["punkte_dazu"] == 15
    assert (daten["punkte_beste"], daten["punkte_dranbleiben"]) == (15, 5)
    dienst.erledigt.assert_awaited_once_with(
        "kim", date(2026, 12, 7), "antworten", True
    )


def test_geuebt_ohne_anmeldung_und_mit_tipp_abgelehnt():
    client, dienst = _client()
    assert (
        client.post(
            f"{URL}/geuebt", json={"woche": "2026-12-07", "art": "antworten"}
        ).status_code
        == 401
    )
    assert (
        client.post(
            f"{URL}/geuebt",
            json={"woche": "2026-12-07", "art": "antworten", "tipp": "b"},
            headers=KIM,
        ).status_code
        == 422
    )
    dienst.erledigt.assert_not_called()


def test_geuebt_ungueltig_422():
    client, dienst = _client()
    dienst.erledigt.side_effect = HaeppchenUngueltig("Unbekannte Art.")
    antwort = client.post(
        f"{URL}/geuebt", json={"woche": "2026-12-07", "art": "x"}, headers=KIM
    )
    assert antwort.status_code == 422
    assert antwort.json()["detail"] == "Unbekannte Art."


# --- GET /serie (Schalter wochen_serie) ---------------------------------------------


def _serie_client(wirksam=True, serie=None):
    from domain.wochen_serie import WochenSerie

    dienst = Mock()
    dienst.serie = AsyncMock(
        return_value=(
            serie
            if serie is not None
            else WochenSerie(
                zahl=4,
                rekord=6,
                pause_genutzt=False,
                wochen=["ja", "ja", "nein", "nein", "ja", "ja", "ja", "ja"],
            )
        )
    )
    app = FastAPI()
    app.include_router(modul.router, prefix=URL)
    app.dependency_overrides[modul._punkte_service] = lambda: dienst
    app.dependency_overrides[modul._serie_wirksam] = lambda: wirksam
    return TestClient(app), dienst


def test_serie_schalter_aus_200_aktiv_false():
    client, dienst = _serie_client(wirksam=False)
    antwort = client.get(f"{URL}/serie", headers=KIM)
    assert antwort.status_code == 200
    assert antwort.json() == {
        "aktiv": False,
        "sichtbar": False,
        "zahl": 0,
        "rekord": 0,
        "pause_genutzt": False,
        "wochen": [],
    }
    dienst.serie.assert_not_called()


def test_serie_ohne_anmeldung_200_nicht_sichtbar():
    """Die Startseite fragt automatisch: nie 401 (Gateway-fail2ban)."""
    client, dienst = _serie_client()
    antwort = client.get(f"{URL}/serie")
    assert antwort.status_code == 200
    assert antwort.json()["aktiv"] is True
    assert antwort.json()["sichtbar"] is False
    dienst.serie.assert_not_called()


def test_serie_angemeldet():
    client, dienst = _serie_client()
    daten = client.get(f"{URL}/serie", headers=KIM).json()
    assert daten["sichtbar"] is True
    assert (daten["zahl"], daten["rekord"]) == (4, 6)
    assert len(daten["wochen"]) == 8
    dienst.serie.assert_awaited_once_with("kim")


def test_serie_ohne_einwilligung_nicht_sichtbar():
    client, dienst = _serie_client()
    dienst.serie = AsyncMock(return_value=None)
    daten = client.get(f"{URL}/serie", headers=KIM).json()
    assert (daten["aktiv"], daten["sichtbar"]) == (True, False)


def test_serie_lesefehler_200_nicht_sichtbar():
    client, dienst = _serie_client()
    dienst.serie = AsyncMock(side_effect=RuntimeError("db"))
    antwort = client.get(f"{URL}/serie", headers=KIM)
    assert antwort.status_code == 200
    assert antwort.json()["sichtbar"] is False
