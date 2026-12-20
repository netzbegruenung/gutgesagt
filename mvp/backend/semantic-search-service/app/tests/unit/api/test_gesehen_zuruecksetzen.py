"""
"Mein Konto wie neu ansehen" (Admin): vergisst den gezeigten Stand des eigenen Kontos.
Nur Admins, nur das eigene Konto (die Kennung kommt aus X-User, nicht aus dem Pfad).
"""

from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.usage import router as usage_router
from repositories.gesehene_nutzung_repository import get_gesehene_nutzung_repository

pytestmark = pytest.mark.unit

URL = "/api/v1/usage/users/me/gesehen-zuruecksetzen"
ADMIN = {"X-User": "admin-1", "X-Is-Admin": "true"}


@pytest.fixture
def gesehen():
    repo = Mock()
    repo.zuruecksetzen = Mock(return_value=True)
    return repo


@pytest.fixture
def client(gesehen):
    app = FastAPI()
    app.include_router(usage_router, prefix="/api/v1/usage")
    app.dependency_overrides[get_gesehene_nutzung_repository] = lambda: gesehen
    return TestClient(app)


def test_admin_setzt_das_eigene_konto_zurueck(client, gesehen):
    antwort = client.post(URL, headers=ADMIN)

    assert antwort.status_code == 204
    gesehen.zuruecksetzen.assert_called_once_with("admin-1")


def test_ohne_admin_kopf_403_und_nichts_geloescht(client, gesehen):
    antwort = client.post(URL, headers={"X-User": "kim-1"})

    assert antwort.status_code == 403
    gesehen.zuruecksetzen.assert_not_called()


def test_ohne_anmeldung_abgewiesen(client, gesehen):
    antwort = client.post(URL, headers={"X-Is-Admin": "true"})

    assert antwort.status_code in (401, 403)
    gesehen.zuruecksetzen.assert_not_called()


def test_zweiter_aufruf_ohne_zeile_bleibt_204(client, gesehen):
    gesehen.zuruecksetzen.return_value = False

    assert client.post(URL, headers=ADMIN).status_code == 204


def test_fehler_der_datenbank_ist_500(client, gesehen):
    gesehen.zuruecksetzen.side_effect = RuntimeError("db weg")

    assert client.post(URL, headers=ADMIN).status_code == 500
