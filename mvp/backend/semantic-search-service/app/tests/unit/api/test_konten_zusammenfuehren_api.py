"""
Konten zusammenfuehren (POST /api/v1/moderation/konten-zusammenfuehren[/probelauf]):
nur Admins, JSON-Koerper, keine fremde Herkunft, Rate-Limit, ausdrueckliche
Bestaetigung, keine Mail-Adresse im Log. Der Dienst ist eine Attrappe; seine Logik
pruefen test_konten_zusammenfuehren.py (unit) und
tests/integration/test_konten_zusammenfuehren_postgres.py.
"""

import logging
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import konten_zusammenfuehren as modul
from services.wartung.konten_zusammenfuehren import (
    Konto,
    QuelleNichtGefunden,
    ZielNichtGefunden,
    Zusammenfuehrung,
)
from utils.rate_limiter import RateLimiter

pytestmark = [pytest.mark.unit, pytest.mark.api]

BASIS = "/api/v1/moderation/konten-zusammenfuehren"
ADMIN = {"X-User": "admin-1", "X-Is-Admin": "true"}
MITWIRKENDE = {"X-User": "user-1", "X-Is-Admin": "false"}
EINGABE = {"ziel": "privat@example.org", "quelle": "verein@example.org"}


def _ergebnis(ausgefuehrt=False):
    return Zusammenfuehrung(
        ausgefuehrt=ausgefuehrt,
        ziel=Konto("ziel-1", "privat@example.org", True, [], "Anna B."),
        quelle=Konto("quelle-2", "verein@example.org", True, ["netzbegruenung"]),
        zeilen={"votes.user_id": 3},
        kollisionen={"votes.user_id": 1},
        saetze_bleiben=0,
        beitraege=2,
        verknuepfungen_umziehen=["netzbegruenung"],
        quelle_stillgelegt=ausgefuehrt,
    )


@pytest.fixture
def dienst(monkeypatch):
    dienst = MagicMock()
    dienst.zusammenfuehren.side_effect = lambda z, q, a: _ergebnis(a)
    monkeypatch.setattr(modul, "get_konten_zusammenfuehren_service", lambda: dienst)
    monkeypatch.setattr(
        modul,
        "konten_zusammenfuehren_rate_limiter",
        RateLimiter(max_requests=30, window_minutes=10),
    )
    return dienst


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(modul.router, prefix=BASIS)
    return TestClient(app)


class TestZugang:
    @pytest.mark.parametrize("pfad", ["/probelauf", ""])
    def test_nur_admins(self, client, dienst, pfad):
        antwort = client.post(
            BASIS + pfad, json={**EINGABE, "bestaetigt": True}, headers=MITWIRKENDE
        )
        assert antwort.status_code == 403
        assert not dienst.method_calls

    def test_ohne_anmeldung(self, client, dienst):
        assert client.post(f"{BASIS}/probelauf", json=EINGABE).status_code == 401

    def test_fremde_herkunft(self, client, dienst):
        antwort = client.post(
            f"{BASIS}/probelauf",
            json=EINGABE,
            headers={**ADMIN, "Sec-Fetch-Site": "cross-site"},
        )
        assert antwort.status_code == 403
        assert antwort.json()["detail"] == modul.FREMDE_HERKUNFT
        assert not dienst.method_calls

    def test_formular_statt_json_wird_abgewiesen(self, client, dienst):
        """Ein Formular einer fremden Seite kann keinen JSON-Koerper schicken."""
        antwort = client.post(f"{BASIS}/probelauf", data=EINGABE, headers=ADMIN)
        assert antwort.status_code == 422
        assert not dienst.method_calls

    def test_rate_limit(self, client, dienst, monkeypatch):
        monkeypatch.setattr(
            modul,
            "konten_zusammenfuehren_rate_limiter",
            RateLimiter(max_requests=1, window_minutes=10),
        )
        assert client.post(f"{BASIS}/probelauf", json=EINGABE, headers=ADMIN).is_success
        zweite = client.post(f"{BASIS}/probelauf", json=EINGABE, headers=ADMIN)
        assert zweite.status_code == 429

    def test_ohne_keycloak_zugang_503(self, client, monkeypatch):
        monkeypatch.setattr(modul, "get_konten_zusammenfuehren_service", lambda: None)
        antwort = client.post(f"{BASIS}/probelauf", json=EINGABE, headers=ADMIN)
        assert antwort.status_code == 503
        assert antwort.json()["detail"] == modul.NICHT_EINGERICHTET


class TestProbelauf:
    def test_aendert_nichts_und_zaehlt(self, client, dienst):
        antwort = client.post(
            f"{BASIS}/probelauf",
            json={"ziel": " privat@example.org ", "quelle": "verein@example.org"},
            headers=ADMIN,
        )

        assert antwort.status_code == 200
        dienst.zusammenfuehren.assert_called_once_with(
            "privat@example.org", "verein@example.org", False
        )
        daten = antwort.json()
        assert daten["ausgefuehrt"] is False
        assert daten["zeilen"] == {"votes.user_id": 3}
        assert daten["kollisionen"] == {"votes.user_id": 1}
        assert daten["ziel"]["email"] == "privat@example.org"
        assert daten["quelle"]["identity_provider"] == ["netzbegruenung"]

    @pytest.mark.parametrize(
        "welches, fehler",
        [("ziel", ZielNichtGefunden), ("quelle", QuelleNichtGefunden)],
    )
    def test_konto_nicht_gefunden(self, client, dienst, welches, fehler):
        dienst.zusammenfuehren.side_effect = fehler()
        antwort = client.post(f"{BASIS}/probelauf", json=EINGABE, headers=ADMIN)
        assert antwort.status_code == 404
        assert antwort.json()["detail"] == {
            "code": modul.NICHT_GEFUNDEN,
            "welches": welches,
        }

    def test_leere_eingabe(self, client, dienst):
        antwort = client.post(
            f"{BASIS}/probelauf", json={"ziel": "  ", "quelle": "x"}, headers=ADMIN
        )
        assert antwort.status_code == 422


class TestAusfuehren:
    def test_braucht_die_bestaetigung(self, client, dienst):
        for koerper in (EINGABE, {**EINGABE, "bestaetigt": False}):
            antwort = client.post(BASIS, json=koerper, headers=ADMIN)
            assert antwort.status_code == 422
        assert not dienst.method_calls

    def test_fuehrt_aus_und_protokolliert_ohne_adresse(self, client, dienst, caplog):
        with caplog.at_level(logging.INFO):
            antwort = client.post(
                BASIS, json={**EINGABE, "bestaetigt": True}, headers=ADMIN
            )

        assert antwort.status_code == 200
        assert antwort.json()["quelle_stillgelegt"] is True
        dienst.zusammenfuehren.assert_called_once_with(
            "privat@example.org", "verein@example.org", True
        )
        protokoll = caplog.text
        assert "zusammengefuehrt" in protokoll
        assert "example.org" not in protokoll
        assert "quelle-2" not in protokoll and "admin-1" not in protokoll

    def test_hindernis_409_mit_gruenden(self, client, dienst):
        ergebnis = _ergebnis()
        ergebnis.hindernisse = ["offener_loeschantrag"]
        dienst.zusammenfuehren.side_effect = None
        dienst.zusammenfuehren.return_value = ergebnis
        antwort = client.post(
            BASIS, json={**EINGABE, "bestaetigt": True}, headers=ADMIN
        )
        assert antwort.status_code == 409
        assert antwort.json()["detail"]["gruende"] == ["offener_loeschantrag"]

    def test_fehler_ohne_text_der_ausnahme_im_log(self, client, dienst, caplog):
        dienst.zusammenfuehren.side_effect = RuntimeError("verein@example.org")
        with caplog.at_level(logging.ERROR):
            antwort = client.post(
                BASIS, json={**EINGABE, "bestaetigt": True}, headers=ADMIN
            )
        assert antwort.status_code == 500
        assert "RuntimeError" in caplog.text
        assert "example.org" not in caplog.text
