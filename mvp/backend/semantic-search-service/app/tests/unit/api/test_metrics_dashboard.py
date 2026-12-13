"""
GET /api/v1/metrics/teamlinks und /haeppchen-wiederkehr (Admin-Dashboard der Bilanz)
sowie der Schalter nur_oeffentliche an /suchen-ohne-treffer.

Der DashboardService ist ersetzt; seine Rechnung pruefen
tests/unit/services/test_dashboard_service.py und die Integrationstests. Hier: Zeitraum,
Felder und dass weder Code noch Kennung in der Antwort stehen. Der Zugriffsschutz steht
in test_metrics_access.py.
"""

from datetime import date
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.metrics import router as metrics_router
from dependencies import get_dashboard_service, get_suchen_ohne_treffer_service
from services.dashboard_service import (
    HaeppchenWiederkehr,
    HaeppchenWoche,
    TeamlinkZeile,
)

pytestmark = pytest.mark.unit

ADMIN = {"X-User": "admin", "X-Is-Admin": "true"}


@pytest.fixture
def dienst():
    return Mock()


@pytest.fixture
def client(dienst):
    app = FastAPI()
    app.include_router(metrics_router, prefix="/api/v1/metrics")
    app.dependency_overrides[get_dashboard_service] = lambda: dienst
    return TestClient(app)


class TestTeamlinks:
    def test_felder_ohne_code(self, client, dienst):
        dienst.teamlinks.return_value = [
            TeamlinkZeile("Erste Entdecker", True, 24, 100, True, [0, 2, 1]),
            TeamlinkZeile("Presse", False, 2, 5, False, None),
        ]

        antwort = client.get("/api/v1/metrics/teamlinks?tage=7", headers=ADMIN)

        assert antwort.status_code == 200
        assert antwort.json() == {
            "tage": 7,
            "links": [
                {
                    "name": "Erste Entdecker",
                    "ist_team": True,
                    "einloesungen": 24,
                    "plaetze": 100,
                    "aktiv": True,
                    "eintritte": [0, 2, 1],
                },
                {
                    "name": "Presse",
                    "ist_team": False,
                    "einloesungen": 2,
                    "plaetze": 5,
                    "aktiv": False,
                    "eintritte": None,
                },
            ],
        }
        dienst.teamlinks.assert_called_once_with(7)

    def test_standard_15_tage(self, client, dienst):
        dienst.teamlinks.return_value = []

        assert client.get("/api/v1/metrics/teamlinks", headers=ADMIN).json() == {
            "tage": 15,
            "links": [],
        }

    @pytest.mark.parametrize("tage", [6, 43])
    def test_zeitraum_begrenzt(self, client, tage):
        antwort = client.get(f"/api/v1/metrics/teamlinks?tage={tage}", headers=ADMIN)
        assert antwort.status_code == 422

    def test_fehler_ohne_fehlertext(self, client, dienst):
        dienst.teamlinks.side_effect = RuntimeError("geheim")

        antwort = client.get("/api/v1/metrics/teamlinks", headers=ADMIN)

        assert antwort.status_code == 500
        assert "geheim" not in antwort.text


class TestHaeppchenWiederkehr:
    def test_nur_summen_unter_fuenf_ohne_zahl(self, client, dienst):
        dienst.haeppchen_wiederkehr.return_value = HaeppchenWiederkehr(
            wochen=2,
            aktiv=True,
            woechentlich=[
                HaeppchenWoche(date(2026, 11, 30), None, True),
                HaeppchenWoche(date(2026, 12, 7), 9, False),
            ],
            mehrfach=None,
            mehrfach_unter_schwelle=True,
        )

        antwort = client.get("/api/v1/metrics/haeppchen-wiederkehr", headers=ADMIN)

        assert antwort.status_code == 200
        assert antwort.json() == {
            "wochen": 2,
            "aktiv": True,
            "woechentlich": [
                {"woche": "2026-11-30", "personen": None, "unter_schwelle": True},
                {"woche": "2026-12-07", "personen": 9, "unter_schwelle": False},
            ],
            "mehrfach": None,
            "mehrfach_unter_schwelle": True,
        }
        dienst.haeppchen_wiederkehr.assert_called_once_with(6)

    def test_aus(self, client, dienst):
        dienst.haeppchen_wiederkehr.return_value = HaeppchenWiederkehr(
            wochen=6,
            aktiv=False,
            woechentlich=[],
            mehrfach=None,
            mehrfach_unter_schwelle=False,
        )

        antwort = client.get("/api/v1/metrics/haeppchen-wiederkehr", headers=ADMIN)

        assert antwort.json()["aktiv"] is False
        assert antwort.json()["woechentlich"] == []

    @pytest.mark.parametrize("wochen", [2, 5, 12])
    def test_zeitraum_fest(self, client, dienst, wochen):
        """Jura 12.12.2026: kein wählbarer Zeitraum, aus Differenzen keine kleinen Zahlen."""
        dienst.haeppchen_wiederkehr.return_value = HaeppchenWiederkehr(
            wochen=6,
            aktiv=False,
            woechentlich=[],
            mehrfach=None,
            mehrfach_unter_schwelle=False,
        )
        antwort = client.get(
            f"/api/v1/metrics/haeppchen-wiederkehr?wochen={wochen}", headers=ADMIN
        )
        assert antwort.status_code == 200
        dienst.haeppchen_wiederkehr.assert_called_once_with(6)


class TestSuchenOhneTrefferNurOeffentliche:
    @pytest.fixture
    def suchen(self, client):
        dienst = Mock()
        dienst.haeufigste = AsyncMock(return_value=[])
        client.app.dependency_overrides[get_suchen_ohne_treffer_service] = (
            lambda: dienst
        )
        return dienst

    def test_standard_wie_bisher(self, client, suchen):
        client.get("/api/v1/metrics/suchen-ohne-treffer?wochen=1", headers=ADMIN)

        suchen.haeufigste.assert_awaited_once_with(wochen=1, ohne_verborgene=False)

    def test_nur_oeffentliche_blendet_unfreigegebene_aus(self, client, suchen):
        client.get(
            "/api/v1/metrics/suchen-ohne-treffer?wochen=1&nur_oeffentliche=true",
            headers=ADMIN,
        )

        suchen.haeufigste.assert_awaited_once_with(wochen=1, ohne_verborgene=True)
