"""GET /api/v1/metrics/einstieg: ohne Schalter wird nichts gerechnet."""

from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import einstiegs_auswertung
from dependencies import get_einstiegs_auswertung_service

pytestmark = pytest.mark.unit

ADMIN = {"X-User": "admin", "X-Is-Admin": "true"}


@pytest.mark.parametrize("an", [False, True])
def test_schalter(monkeypatch, an):
    monkeypatch.setattr(einstiegs_auswertung, "schalter_wirksam", lambda *_: an)
    dienst = Mock()
    dienst.auswerten = AsyncMock(return_value=(None, []))
    app = FastAPI()
    app.include_router(einstiegs_auswertung.router, prefix="/api/v1/metrics")
    app.dependency_overrides[get_einstiegs_auswertung_service] = lambda: dienst

    antwort = TestClient(app).get("/api/v1/metrics/einstieg", headers=ADMIN)

    assert antwort.json() == {"aktiv": an, "ab": None, "zeilen": []}
    assert dienst.auswerten.await_count == int(an)
