"""
Zustand der Herkuenfte fuer die Auswertung (#1094): oeffentlich, mit Schalter oder Not-Aus
aus 200 mit ``aktiv: false`` und ohne Datenbankabfrage, nie eine Adresse in der Antwort.
"""

import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import api.v1.herkunft_zustand as modul
from core.config import Settings
from dependencies import get_settings
from repositories.herkunft_pruefung_repository import HerkunftZustand

pytestmark = pytest.mark.unit

URL = "/api/v1/herkunft-zustand"
A = uuid.UUID("11111111-1111-4111-8111-111111111111")
ZEIT = datetime(2026, 12, 22, 3, 0, tzinfo=timezone.utc)


@pytest.fixture
def repository():
    repo = Mock()
    repo.zustaende.return_value = [HerkunftZustand(A, "tot", ZEIT)]
    return repo


def _client(repository, **werte):
    werte = {"herkunft_zustand_aktiv": True, **werte}
    app = FastAPI()
    app.include_router(modul.router, prefix=URL)
    app.dependency_overrides[get_settings] = lambda: Settings(**werte)
    app.dependency_overrides[modul._repository] = lambda: repository
    return TestClient(app)


def test_ohne_anmeldung_zustand_ohne_adresse(repository):
    antwort = _client(repository).get(URL, params={"id": [str(A)]})

    assert antwort.status_code == 200
    assert antwort.json() == {
        "aktiv": True,
        "zustaende": [
            {
                "herkunft_id": str(A),
                "zustand": "tot",
                "geprueft_am": "2026-12-22T03:00:00Z",
            }
        ],
    }
    ids, ab = repository.zustaende.call_args.args
    assert ids == [A]
    assert timedelta(days=6) < datetime.now(timezone.utc) - ab < timedelta(days=8)


@pytest.mark.parametrize(
    "werte", [{"herkunft_zustand_aktiv": False}, {"herkunft_pruefen_aktiv": False}]
)
def test_aus_200_ohne_abfrage(repository, werte):
    antwort = _client(repository, **werte).get(URL, params={"id": [str(A)]})

    assert antwort.status_code == 200
    assert antwort.json() == {"aktiv": False, "zustaende": []}
    repository.zustaende.assert_not_called()


def test_admin_wert_aus(repository, schalter_admin_alle_an):
    schalter_admin_alle_an["herkunft_zustand"] = False
    antwort = _client(repository).get(URL, params={"id": [str(A)]})
    assert antwort.json()["aktiv"] is False


def test_standard_ist_aus():
    assert Settings.model_fields["herkunft_zustand_aktiv"].default is False


@pytest.mark.parametrize("ids", [["kein-uuid"], [str(A)] * 51, []])
def test_ungueltige_abfrage(repository, ids):
    assert _client(repository).get(URL, params={"id": ids}).status_code == 422
    repository.zustaende.assert_not_called()


def test_datenbankfehler_nennt_nur_den_typ(repository, caplog):
    repository.zustaende.side_effect = RuntimeError("SELECT geheim")
    antwort = _client(repository).get(URL, params={"id": [str(A)]})
    assert antwort.status_code == 500
    assert "RuntimeError" in caplog.text and "geheim" not in caplog.text + antwort.text
