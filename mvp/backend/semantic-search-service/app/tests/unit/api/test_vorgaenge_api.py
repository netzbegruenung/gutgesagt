"""GET /api/v1/metrics/vorgaenge: nur Zahlen; Zugriffsschutz in test_metrics_access.py."""

from datetime import date
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import vorgaenge
from dependencies import get_vorgaenge_service
from services.vorgaenge_service import VorgangTag

pytestmark = pytest.mark.unit

ADMIN = {"X-User": "admin", "X-Is-Admin": "true"}


def _antwort(dienst, monkeypatch, an=True):
    monkeypatch.setattr(vorgaenge, "schalter_wirksam", lambda *_: an)
    app = FastAPI()
    app.include_router(vorgaenge.router, prefix="/api/v1/metrics")
    app.dependency_overrides[get_vorgaenge_service] = lambda: dienst
    return TestClient(app).get("/api/v1/metrics/vorgaenge?tage=14", headers=ADMIN)


def test_je_tag_nur_zahlen(monkeypatch):
    dienst = Mock()
    dienst.tage.return_value = [VorgangTag(date(2026, 12, 23), "anmeldung", 2, 1)]

    antwort = _antwort(dienst, monkeypatch)

    dienst.tage.assert_called_once_with(14)
    assert antwort.json() == {
        "aktiv": True,
        "zeilen": [
            {"tag": "2026-12-23", "vorgang": "anmeldung", "angefangen": 2, "fertig": 1}
        ],
    }


def test_schalter_aus_rechnet_nicht(monkeypatch):
    dienst = Mock()

    antwort = _antwort(dienst, monkeypatch, an=False)

    assert antwort.json() == {"aktiv": False, "zeilen": []}
    dienst.tage.assert_not_called()


def test_fehler_ohne_fehlertext(monkeypatch):
    dienst = Mock()
    dienst.tage.side_effect = RuntimeError("geheim")

    antwort = _antwort(dienst, monkeypatch)

    assert antwort.status_code == 500
    assert "geheim" not in antwort.text
