"""
Konten zusammenfuehren (POST /api/v1/moderation/konten-zusammenfuehren[/probelauf]):
nur Admins, Content-Type JSON, Origin der App, Rate-Limit, ausdrueckliche
Bestaetigung, keine Mail-Adresse im Log, eigene Antwort bei einem Fehler nach dem
Stilllegen der Quelle. Der Dienst ist eine Attrappe; seine Logik
pruefen test_konten_zusammenfuehren.py (unit) und
tests/integration/test_konten_zusammenfuehren_postgres.py.
"""

import logging
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import konten_zusammenfuehren as modul
from core.config import Settings
from dependencies import get_settings
from services.wartung.konten_zusammenfuehren import (
    Konto,
    QuelleNichtGefunden,
    ZielNichtGefunden,
    Zusammenfuehrung,
)
from utils.rate_limiter import RateLimiter

pytestmark = [pytest.mark.unit, pytest.mark.api]

BASIS = "/api/v1/moderation/konten-zusammenfuehren"
APP = "https://gutgesagt.example"
ADMIN = {"X-User": "admin-1", "X-Is-Admin": "true", "Origin": APP}
MITWIRKENDE = {"X-User": "user-1", "X-Is-Admin": "false", "Origin": APP}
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
def einstellungen():
    return Settings(app_url=APP + "/")


@pytest.fixture
def client(einstellungen):
    app = FastAPI()
    app.include_router(modul.router, prefix=BASIS)
    app.dependency_overrides[get_settings] = lambda: einstellungen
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

    @pytest.mark.parametrize("pfad", ["/probelauf", ""])
    @pytest.mark.parametrize(
        "kopf",
        [
            {"Origin": "https://boese.example"},
            # Subdomain derselben Site: Sec-Fetch-Site waere "same-site"
            {
                "Origin": "https://moderation.gutgesagt.example",
                "Sec-Fetch-Site": "same-site",
            },
            {"Origin": "http://gutgesagt.example"},
            {"Origin": "null"},
            {"Sec-Fetch-Site": "cross-site"},
        ],
    )
    def test_fremde_herkunft(self, client, dienst, pfad, kopf):
        antwort = client.post(
            BASIS + pfad,
            json={**EINGABE, "bestaetigt": True},
            headers={**ADMIN, **kopf},
        )
        assert antwort.status_code == 403
        assert antwort.json()["detail"] == modul.FREMDE_HERKUNFT
        assert not dienst.method_calls

    @pytest.mark.parametrize("pfad", ["/probelauf", ""])
    def test_ohne_origin_abgewiesen(self, client, dienst, pfad):
        kopf = {k: v for k, v in ADMIN.items() if k != "Origin"}
        antwort = client.post(
            BASIS + pfad, json={**EINGABE, "bestaetigt": True}, headers=kopf
        )
        assert antwort.status_code == 403
        assert not dienst.method_calls

    def test_ohne_app_adresse_geht_nichts_durch(self, client, dienst, einstellungen):
        einstellungen.app_url = None
        antwort = client.post(f"{BASIS}/probelauf", json=EINGABE, headers=ADMIN)
        assert antwort.status_code == 403
        assert not dienst.method_calls

    def test_origin_in_grossbuchstaben_gilt(self, client, dienst):
        antwort = client.post(
            f"{BASIS}/probelauf",
            json=EINGABE,
            headers={**ADMIN, "Origin": "HTTPS://Gutgesagt.example"},
        )
        assert antwort.status_code == 200

    @pytest.mark.parametrize("pfad", ["/probelauf", ""])
    @pytest.mark.parametrize(
        "art", [None, "text/plain", "application/x-www-form-urlencoded"]
    )
    def test_koerper_ohne_json_kopf_wird_abgewiesen(self, client, dienst, pfad, art):
        """
        Wie fetch(..., {mode: 'no-cors', body: Blob}) einer fremden Seite: JSON im
        Koerper, aber kein Content-Type application/json. FastAPI laese das als JSON.
        """
        kopf = dict(ADMIN)
        if art:
            kopf["Content-Type"] = art
        antwort = client.post(
            BASIS + pfad,
            content=b'{"ziel": "a@example.org", "quelle": "b@example.org",'
            b' "bestaetigt": true}',
            headers=kopf,
        )
        assert antwort.status_code == 415
        assert antwort.json()["detail"] == modul.NUR_JSON
        assert not dienst.method_calls

    def test_json_mit_zeichensatz_gilt(self, client, dienst):
        antwort = client.post(
            f"{BASIS}/probelauf",
            content=b'{"ziel": "a@example.org", "quelle": "b@example.org"}',
            headers={**ADMIN, "Content-Type": "application/json; charset=utf-8"},
        )
        assert antwort.status_code == 200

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

    def test_fehler_nach_dem_stilllegen_502_mit_kennung(self, client, dienst):
        ergebnis = _ergebnis()
        ergebnis.quelle_stillgelegt = True
        ergebnis.nach_stilllegen_gescheitert = True
        dienst.zusammenfuehren.side_effect = None
        dienst.zusammenfuehren.return_value = ergebnis
        antwort = client.post(
            BASIS, json={**EINGABE, "bestaetigt": True}, headers=ADMIN
        )
        assert antwort.status_code == 502
        assert antwort.json()["detail"] == {
            "code": modul.NACH_STILLLEGEN_GESCHEITERT,
            "quelle_stillgelegt": True,
            "quelle": "quelle-2",
        }

    def test_fehler_ohne_text_der_ausnahme_im_log(self, client, dienst, caplog):
        dienst.zusammenfuehren.side_effect = RuntimeError("verein@example.org")
        with caplog.at_level(logging.ERROR):
            antwort = client.post(
                BASIS, json={**EINGABE, "bestaetigt": True}, headers=ADMIN
            )
        assert antwort.status_code == 500
        assert "RuntimeError" in caplog.text
        assert "example.org" not in caplog.text
