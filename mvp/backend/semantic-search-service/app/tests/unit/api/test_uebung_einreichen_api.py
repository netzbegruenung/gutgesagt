"""API zu "Uebungen einreichen" und zur Redaktion (api/v1/uebung_einreichen.py)."""

from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import uebung_einreichen as api
from dependencies import get_settings, require_art9_einwilligung
from services.uebung_einreichung_service import EigeneUebung

REDAKTION = {"X-User": "alex", "X-Is-Redaktion": "true"}
ADMIN = {"X-User": "alex", "X-Is-Admin": "true"}
PERSON = {"X-User": "kim"}


@pytest.fixture
def dienst():
    dienst = MagicMock()
    dienst.repository.mit_status.return_value = []
    dienst.repository.anzahl_je_status.return_value = {"freigegeben": 130}
    dienst.repository.von.return_value = []
    return dienst


@pytest.fixture
def aktiv(monkeypatch):
    stand = {"an": True}
    monkeypatch.setattr(api, "schalter_wirksam", lambda *a, **k: stand["an"])
    return stand


@pytest.fixture
def client(dienst, aktiv):
    app = FastAPI()
    app.include_router(api.router, prefix="/e")
    app.include_router(api.redaktion_router, prefix="/r")
    app.dependency_overrides[api._service] = lambda: dienst
    app.dependency_overrides[require_art9_einwilligung] = lambda: None
    app.dependency_overrides[get_settings] = lambda: None
    return TestClient(app)


@pytest.mark.parametrize("kopf", [{}, PERSON, {"X-User": "kim", "X-Is-Redaktion": "x"}])
def test_redaktion_nur_mit_rolle(client, dienst, kopf):
    for antwort in (
        client.get("/r", headers=kopf),
        client.post("/r/e1/freigabe", headers=kopf),
        client.get("/r/weitere/schlange?ab=100", headers=kopf),
    ):
        assert antwort.status_code in (401, 403)
    dienst.freigeben.assert_not_called()


@pytest.mark.parametrize("kopf", [REDAKTION, ADMIN])
def test_redaktion_und_admin_duerfen(client, dienst, kopf):
    assert client.post("/r/e1/freigabe", headers=kopf).status_code == 200
    dienst.freigeben.assert_called_once_with("alex", "e1")


def test_listen_nennen_die_zahl_und_laden_weitere(client, dienst):
    gesamt = client.get("/r", headers=REDAKTION).json()["gesamt"]
    assert gesamt == {"offen": 0, "schlange": 130, "erschienen": 0}

    assert client.get("/r/weitere/schlange?ab=100", headers=REDAKTION).json() == []
    dienst.repository.mit_status.assert_called_with("freigegeben", ab=100)
    for falsch in ("abgelehnt?ab=0", "schlange?ab=-1", "schlange"):
        antwort = client.get(f"/r/weitere/{falsch}", headers=REDAKTION)
        assert antwort.status_code == 422


def test_eigene_uebung_403(client, dienst):
    dienst.freigeben.side_effect = EigeneUebung("Jemand anderes.")
    assert client.post("/r/e1/freigabe", headers=REDAKTION).status_code == 403


def test_einreichen_ohne_schalter_404(client, dienst, aktiv):
    aktiv["an"] = False
    body = {"art": "antworten", "inhalt": {}}
    assert client.post("/e", json=body, headers=PERSON).status_code == 404
    dienst.einreichen.assert_not_called()
    # Die eigenen lesen und zuruecknehmen geht weiter
    assert client.get("/e", headers=PERSON).status_code == 200
    assert client.delete("/e/e1", headers=PERSON).status_code == 200


def test_unbekannter_cc0_wortlaut(client, dienst):
    body = {"art": "antworten", "inhalt": {}, "cc0_wortlaut": "erfunden"}
    assert client.post("/e", json=body, headers=PERSON).status_code == 422


def test_stand_ohne_anmeldung(client, dienst):
    dienst.repository.gibt_es.return_value = False
    assert client.get("/e/stand").json() == {"aktiv": True, "gespeichert": False}
