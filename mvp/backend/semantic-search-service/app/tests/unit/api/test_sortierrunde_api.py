"""
API-Tests fuer die Sortier-Runde (Arbeitsname, Schalter ``sortierrunde``):
GET /api/v1/statement/themen/sortierrunde und POST .../sortierrunde/zuordnen.

Der Dienst ist gemockt; was er waehlt und setzt, pruefen
tests/unit/services/test_aussage_themen_service.py ("Sortier-Runde").
"""

import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from api.v1.statement import router as statement_router
from core.config import Settings
from dependencies import (
    get_aussage_themen_service,
    get_settings,
    require_art9_einwilligung,
)
from domain.themen import ThemaUngueltig
from services.content.statement_service import AussageNichtGefunden

pytestmark = pytest.mark.api

RUNDE_URL = "/api/v1/statement/themen/sortierrunde"
ZUORDNEN_URL = "/api/v1/statement/themen/sortierrunde/zuordnen"
ANGEMELDET = {"X-User": "person-1"}

app = FastAPI()
app.include_router(statement_router, prefix="/api/v1/statement")


@pytest.fixture
def themen_service():
    service = MagicMock()
    app.dependency_overrides[get_aussage_themen_service] = lambda: service
    app.dependency_overrides[require_art9_einwilligung] = lambda: None
    app.dependency_overrides[get_settings] = lambda: Settings(sortierrunde_aktiv=True)
    yield service
    app.dependency_overrides.clear()


def _schalter_aus():
    app.dependency_overrides[get_settings] = lambda: Settings(sortierrunde_aktiv=False)


class TestRunde:
    def test_liefert_aussagen_ohne_thema_mit_antworten(self, themen_service):
        a = uuid.uuid4()
        themen_service.zum_sortieren = AsyncMock(
            return_value=(
                [SimpleNamespace(statement_id=a, text="Tempolimit?", antworten=4)],
                True,
            )
        )

        resp = TestClient(app).get(RUNDE_URL, headers=ANGEMELDET)

        assert resp.status_code == 200
        assert resp.json() == {
            "aktiv": True,
            "aussagen": [
                {
                    "statement_id": str(a),
                    "statement_text": "Tempolimit?",
                    "antworten": 4,
                }
            ],
            "weitere": True,
        }
        themen_service.zum_sortieren.assert_awaited_once_with("person-1", ab=0)

    def test_ab_nur_als_zahl(self, themen_service):
        themen_service.zum_sortieren = AsyncMock(return_value=([], False))
        client = TestClient(app)

        assert client.get(RUNDE_URL + "?ab=12", headers=ANGEMELDET).status_code == 200
        themen_service.zum_sortieren.assert_awaited_once_with("person-1", ab=12)
        assert client.get(RUNDE_URL + "?ab=-1", headers=ANGEMELDET).status_code == 422

    def test_ohne_schalter_200_aktiv_false_ohne_abfrage(self, themen_service):
        """Die Seite fragt selbst: kein 404 (Gateway-fail2ban)."""
        _schalter_aus()
        themen_service.zum_sortieren = AsyncMock()

        resp = TestClient(app).get(RUNDE_URL, headers=ANGEMELDET)

        assert resp.status_code == 200
        assert resp.json() == {"aktiv": False, "aussagen": [], "weitere": False}
        themen_service.zum_sortieren.assert_not_awaited()

    def test_nur_angemeldet(self, themen_service):
        assert TestClient(app).get(RUNDE_URL).status_code == 401

    def test_fehler_ohne_details(self, themen_service):
        themen_service.zum_sortieren = AsyncMock(side_effect=RuntimeError("geheim"))

        resp = TestClient(app).get(RUNDE_URL, headers=ANGEMELDET)

        assert resp.status_code == 500
        assert "geheim" not in resp.text


class TestZuordnen:
    def test_setzt_und_meldet_uebernommen(self, themen_service):
        a = uuid.uuid4()
        themen_service.in_der_runde_zuordnen = AsyncMock(return_value=(["klima"], True))

        resp = TestClient(app).post(
            ZUORDNEN_URL,
            json={"statement_id": str(a), "themen": ["klima"]},
            headers=ANGEMELDET,
        )

        assert resp.status_code == 200
        assert resp.json() == {
            "statement_id": str(a),
            "themen": [
                {"schluessel": "klima", "name": "Klima", "motiv": "themen/klima.svg"}
            ],
            "uebernommen": True,
        }
        themen_service.in_der_runde_zuordnen.assert_awaited_once_with(a, ["klima"])

    def test_jemand_war_schneller(self, themen_service):
        themen_service.in_der_runde_zuordnen = AsyncMock(
            return_value=(["verkehr"], False)
        )

        resp = TestClient(app).post(
            ZUORDNEN_URL,
            json={"statement_id": str(uuid.uuid4()), "themen": ["klima"]},
            headers=ANGEMELDET,
        )

        assert resp.status_code == 200
        assert resp.json()["uebernommen"] is False
        assert [t["schluessel"] for t in resp.json()["themen"]] == ["verkehr"]

    def test_ungueltige_themen_422(self, themen_service):
        themen_service.in_der_runde_zuordnen = AsyncMock(
            side_effect=ThemaUngueltig("Mindestens ein Thema")
        )

        resp = TestClient(app).post(
            ZUORDNEN_URL,
            json={"statement_id": str(uuid.uuid4()), "themen": []},
            headers=ANGEMELDET,
        )

        assert resp.status_code == 422

    def test_unbekannte_aussage_404(self, themen_service):
        themen_service.in_der_runde_zuordnen = AsyncMock(
            side_effect=AussageNichtGefunden("x")
        )

        resp = TestClient(app).post(
            ZUORDNEN_URL,
            json={"statement_id": str(uuid.uuid4()), "themen": ["klima"]},
            headers=ANGEMELDET,
        )

        assert resp.status_code == 404

    def test_ohne_schalter_404_ohne_einwilligung_zu_fragen(self, themen_service):
        _schalter_aus()
        gefragt = []

        def einwilligung():
            gefragt.append(True)

        app.dependency_overrides[require_art9_einwilligung] = einwilligung
        themen_service.in_der_runde_zuordnen = AsyncMock()

        resp = TestClient(app).post(
            ZUORDNEN_URL,
            json={"statement_id": str(uuid.uuid4()), "themen": ["klima"]},
            headers=ANGEMELDET,
        )

        assert resp.status_code == 404
        assert gefragt == []
        themen_service.in_der_runde_zuordnen.assert_not_awaited()

    def test_ohne_einwilligung_403(self, themen_service):
        def fehlt():
            raise HTTPException(status_code=403, detail="art9_einwilligung_fehlt")

        app.dependency_overrides[require_art9_einwilligung] = fehlt
        themen_service.in_der_runde_zuordnen = AsyncMock()

        resp = TestClient(app).post(
            ZUORDNEN_URL,
            json={"statement_id": str(uuid.uuid4()), "themen": ["klima"]},
            headers=ANGEMELDET,
        )

        assert resp.status_code == 403
        themen_service.in_der_runde_zuordnen.assert_not_awaited()
