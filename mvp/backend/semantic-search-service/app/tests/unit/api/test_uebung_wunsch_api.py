"""
"Das will ich" (/api/v1/uebung-wunsch) mit gemocktem Repository. Gegen
PostgreSQL: tests/integration/test_uebung_wunsch.py.
"""

from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import uebung_wunsch as api
from api.v1.uebung_wunsch import admin_router, router
from repositories import uebung_wunsch_repository

pytestmark = [pytest.mark.unit, pytest.mark.api]

URL = "/api/v1/uebung-wunsch"
ALLE = "/api/v1/moderation/uebung-wuensche"
KIM = {"X-User": "kim-1"}


class Speicher:
    def __init__(self):
        self.stimmen = set()

    def setzen(self, person):
        self.stimmen.add(person)

    def zuruecknehmen(self, person):
        self.stimmen.discard(person)

    def hat(self, person):
        return person in self.stimmen

    def anzahl(self):
        return len(self.stimmen)

    def alle_loeschen(self):
        anzahl = len(self.stimmen)
        self.stimmen.clear()
        return anzahl


@pytest.fixture
def repo(monkeypatch):
    speicher = Speicher()
    monkeypatch.setattr(uebung_wunsch_repository, "_repository", speicher)
    return speicher


def _client() -> TestClient:
    app = FastAPI()
    app.include_router(router, prefix=URL)
    app.include_router(admin_router, prefix=ALLE)
    return TestClient(app)


def test_eine_stimme_je_konto_und_ruecknahme(repo):
    client = _client()

    assert client.put(URL, headers=KIM).json()["meine"] is True
    assert client.put(URL, headers=KIM).status_code == 200
    assert repo.stimmen == {"kim-1"}

    antwort = client.delete(URL, headers=KIM)
    assert antwort.json()["meine"] is False
    assert repo.stimmen == set()


def test_mit_einreichen_keine_neue_stimme_nur_zuruecknehmen(repo, monkeypatch):
    gefragt = []
    monkeypatch.setattr(
        api, "schalter_wirksam", lambda name, *a: gefragt.append(name) or True
    )
    repo.stimmen = {"kim-1"}
    client = _client()

    assert client.put(URL, headers={"X-User": "anna-1"}).status_code == 404
    assert client.put(URL, headers=KIM).status_code == 404
    assert repo.stimmen == {"kim-1"}
    assert gefragt == ["uebung_einreichen", "uebung_einreichen"]

    assert client.get(f"{URL}/stand", headers=KIM).json()["meine"] is True
    assert client.delete(URL, headers=KIM).status_code == 200
    assert repo.stimmen == set()


@pytest.mark.parametrize("stimmen, anzahl", [(0, None), (4, None), (5, 5), (12, 12)])
def test_zahl_erst_ab_fuenf(repo, stimmen, anzahl):
    repo.stimmen = {f"p{i}" for i in range(stimmen)}

    assert _client().get(f"{URL}/stand", headers=KIM).json()["anzahl"] == anzahl


@pytest.mark.parametrize("kopf", [{}, {"X-User": "anonymous"}])
def test_ohne_konto_stand_ja_stimme_nein(repo, kopf):
    client = _client()

    stand = client.get(f"{URL}/stand", headers=kopf)
    assert stand.status_code == 200
    assert stand.json()["angemeldet"] is False
    assert stand.json()["meine"] is False
    assert client.put(URL, headers=kopf).status_code == 401
    assert client.delete(URL, headers=kopf).status_code == 401


@pytest.mark.parametrize(
    "kopf, status", [({}, 401), (KIM, 403), ({**KIM, "X-Is-Redaktion": "true"}, 403)]
)
def test_alle_stimmen_loeschen_nur_admins(repo, kopf, status):
    repo.stimmen = {"kim-1", "anna-1"}
    assert _client().delete(ALLE, headers=kopf).status_code == status
    assert len(repo.stimmen) == 2


def test_admin_loescht_alle_stimmen(repo):
    repo.stimmen = {"kim-1", "anna-1"}
    antwort = _client().delete(ALLE, headers={**KIM, "X-Is-Admin": "true"})
    assert antwort.json() == {"geloescht": 2}
    assert repo.stimmen == set()


def test_datenbank_weg(monkeypatch):
    kaputt = Mock()
    kaputt.anzahl.side_effect = RuntimeError("db")
    kaputt.setzen.side_effect = RuntimeError("db")
    monkeypatch.setattr(uebung_wunsch_repository, "_repository", kaputt)
    client = _client()

    assert client.get(f"{URL}/stand", headers=KIM).status_code == 500
    assert client.put(URL, headers=KIM).status_code == 500
