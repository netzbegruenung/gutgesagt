"""
Konto loeschen in der App (GET/POST /api/v1/konto/loeschantrag, GLOSSARY.md
"Loeschantrag") mit gemocktem Repository. Gegen PostgreSQL:
tests/integration/test_loeschantraege.py.
"""

import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.konto import router
from repositories import loeschantrag_repository as modul
from repositories.loeschantrag_repository import FRIST_TAGE, Loeschantrag

pytestmark = [pytest.mark.unit, pytest.mark.api]

BASIS = "/api/v1/konto"
PERSON = {"X-User": "person-1"}
JETZT = datetime(2026, 12, 10, 9, 0, tzinfo=timezone.utc)


def _antrag():
    return Loeschantrag(
        id=uuid.uuid4(),
        user_id="person-1",
        beantragt_am=JETZT,
        frist=JETZT + timedelta(days=FRIST_TAGE),
    )


@pytest.fixture
def repository(monkeypatch):
    repo = MagicMock()
    repo.stand.return_value = None
    repo.beantragen.return_value = _antrag()
    monkeypatch.setattr(modul, "_repository", repo)
    return repo


@pytest.fixture
def client(repository):
    app = FastAPI()
    app.include_router(router, prefix=BASIS)
    return TestClient(app, raise_server_exceptions=False)


def test_frist_ein_monat():
    """Art. 12 Abs. 3 DSGVO: binnen eines Monats."""
    assert FRIST_TAGE == 30


def test_nur_angemeldet(client, repository):
    assert client.get(f"{BASIS}/loeschantrag").status_code == 401
    antwort = client.post(
        f"{BASIS}/loeschantrag",
        json={"bestaetigt": True},
        headers={"X-User": "anonymous"},
    )
    assert antwort.status_code == 401
    repository.beantragen.assert_not_called()


def test_ohne_antrag(client, repository):
    antwort = client.get(f"{BASIS}/loeschantrag", headers=PERSON)

    assert antwort.status_code == 200
    assert antwort.json() == {"beantragt": False, "beantragt_am": None, "frist": None}
    repository.stand.assert_called_once_with("person-1")


def test_beantragen_gibt_frist_zurueck(client, repository):
    antwort = client.post(
        f"{BASIS}/loeschantrag", json={"bestaetigt": True}, headers=PERSON
    )

    assert antwort.status_code == 201
    daten = antwort.json()
    assert daten["beantragt"] is True
    assert daten["frist"].startswith("2027-01-09")
    repository.beantragen.assert_called_once_with("person-1")


def test_ohne_bestaetigung_nichts(client, repository):
    for body in ({"bestaetigt": False}, {}):
        antwort = client.post(f"{BASIS}/loeschantrag", json=body, headers=PERSON)
        assert antwort.status_code == 422
    repository.beantragen.assert_not_called()


def test_stand_nach_antrag(client, repository):
    repository.stand.return_value = _antrag()

    daten = client.get(f"{BASIS}/loeschantrag", headers=PERSON).json()

    assert daten["beantragt"] is True
    assert daten["beantragt_am"].startswith("2026-12-10")


def test_fehler_500_ohne_details(client, repository):
    repository.beantragen.side_effect = RuntimeError("Datenbank weg")

    antwort = client.post(
        f"{BASIS}/loeschantrag", json={"bestaetigt": True}, headers=PERSON
    )

    assert antwort.status_code == 500
    assert "Datenbank" not in antwort.text
