"""
Die eigenen Stimmen zu den Karten einer Liste (POST /voting/votes/batch, Befund 01.12.).

Das Frontend fragt sie ohne Zutun der Person, sobald eine Liste die Stimme nicht
mitliefert ("Frisch aus der Community", "Oft genutzt"). Ein solcher Endpunkt antwortet
nie 401 (CODING_STANDARDS.md, "Automatically requested endpoints"): ohne Anmeldung
200 mit {}.
"""

import uuid
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.voting import router as voting_router
from dependencies import get_voting_service

pytestmark = [pytest.mark.unit, pytest.mark.api]

EINS = uuid.UUID("11111111-1111-4111-8111-111111111111")
ZWEI = uuid.UUID("22222222-2222-4222-8222-222222222222")


@pytest.fixture
def dienst():
    dienst = MagicMock()
    dienst.get_user_votes_for_contents.return_value = {str(EINS): "like"}
    return dienst


@pytest.fixture
def client(dienst):
    app = FastAPI()
    app.include_router(voting_router, prefix="/api/v1/voting")
    app.dependency_overrides[get_voting_service] = lambda: dienst
    return TestClient(app)


def test_angemeldet_die_eigenen_stimmen(client, dienst):
    antwort = client.post(
        "/api/v1/voting/votes/batch",
        json=[str(EINS), str(ZWEI)],
        headers={"X-User": "kennung-1"},
    )

    assert antwort.status_code == 200
    assert antwort.json() == {str(EINS): "like"}
    dienst.get_user_votes_for_contents.assert_called_once_with(
        "kennung-1", [EINS, ZWEI]
    )


@pytest.mark.parametrize("kopf", [{}, {"X-User": "anonymous"}, {"X-User": "  "}])
def test_ohne_anmeldung_200_und_leer(client, dienst, kopf):
    antwort = client.post("/api/v1/voting/votes/batch", json=[str(EINS)], headers=kopf)

    assert antwort.status_code == 200
    assert antwort.json() == {}
    dienst.get_user_votes_for_contents.assert_not_called()


def test_zu_viele_kennungen_werden_abgelehnt(client, dienst):
    """Unbegrenzt viele Kennungen sprengen die Parameterzahl der Abfrage."""
    kennungen = [str(uuid.uuid4()) for _ in range(501)]

    antwort = client.post(
        "/api/v1/voting/votes/batch",
        json=kennungen,
        headers={"X-User": "kennung-1"},
    )

    assert antwort.status_code == 422
    dienst.get_user_votes_for_contents.assert_not_called()
