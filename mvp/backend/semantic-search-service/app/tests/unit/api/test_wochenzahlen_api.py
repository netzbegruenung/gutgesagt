"""GET /api/v1/metrics/wochenzahlen: nur Zahlen; Zugriffsschutz in test_metrics_access.py."""

from datetime import date
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.wochenzahlen import router
from dependencies import get_wochenzahlen_service
from services.wochenzahlen_service import Wochenzahl

pytestmark = pytest.mark.unit

ADMIN = {"X-User": "admin", "X-Is-Admin": "true"}


def _client(dienst):
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/metrics")
    app.dependency_overrides[get_wochenzahlen_service] = lambda: dienst
    return TestClient(app)


def test_je_woche_nur_zahlen():
    dienst = Mock()
    dienst.wochen = AsyncMock(
        return_value=[Wochenzahl(date(2026, 12, 21), True, 1, 2, 3, 4)]
    )

    antwort = _client(dienst).get("/api/v1/metrics/wochenzahlen", headers=ADMIN)

    assert antwort.json() == {
        "wochen": [
            {
                "woche_ab": "2026-12-21",
                "laeuft": True,
                "beitraege": 1,
                "einwuerfe": 2,
                "saetze": 3,
                "haeppchen": 4,
            }
        ]
    }


def test_fehler_ohne_fehlertext():
    dienst = Mock()
    dienst.wochen = AsyncMock(side_effect=RuntimeError("geheim"))

    antwort = _client(dienst).get("/api/v1/metrics/wochenzahlen", headers=ADMIN)

    assert antwort.status_code == 500
    assert "geheim" not in antwort.text
