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
    for antwort in (
        client.get(f"{URL}/mein-stand", headers=KIM),
        client.post(
            f"{URL}/geuebt",
            json={"woche": "2026-12-07", "art": "antworten"},
            headers=KIM,
        ),
    ):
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
