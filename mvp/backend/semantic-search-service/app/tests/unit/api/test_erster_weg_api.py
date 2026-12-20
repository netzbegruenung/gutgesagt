"""
Erster Weg je Kampagnenwort und Tag: ``POST /api/v1/erster-weg`` zaehlt nur mit Schalter
``k_erster_weg``, nur Woerter der Positivliste und bekannte Schritte, antwortet beim
Laden nie 401 oder 404 und gibt weder Kennung noch Adresse an den Dienst;
``GET /api/v1/erste-wege`` nur fuer Admins, unter 5 ohne Zahl.
"""

from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import erster_weg as erster_weg_modul
from api.v1.erster_weg import admin_router, router
from core.config import Settings
from dependencies import get_ankunft_rate_limiter, get_settings
from services.erster_weg_service import ErsterWegSumme, get_erster_weg_service
from utils.rate_limiter import RateLimiter

pytestmark = pytest.mark.unit

PFAD = "/api/v1/erster-weg"
ADMIN_PFAD = "/api/v1/erste-wege"
ADMIN = {"X-User": "admin-1", "X-Is-Admin": "true"}


def _client(dienst, limiter=None, **einstellungen):
    app = FastAPI()
    app.include_router(router, prefix=PFAD)
    app.include_router(admin_router, prefix=ADMIN_PFAD)
    werte = dict(k_erster_weg_aktiv=True)
    werte.update(einstellungen)
    app.dependency_overrides[get_settings] = lambda: Settings(**werte)
    app.dependency_overrides[get_erster_weg_service] = lambda: dienst
    drossel = limiter or RateLimiter(max_requests=100, window_seconds=1)
    app.dependency_overrides[get_ankunft_rate_limiter] = lambda: drossel
    return TestClient(app), app


@pytest.fixture
def dienst():
    return Mock()


def test_wort_und_schritt_zaehlen(dienst):
    client, _ = _client(dienst)

    antwort = client.post(PFAD, json={"k": " G1 ", "schritt": "perle_ueben"})

    assert antwort.status_code == 200
    assert antwort.json() == {"gezaehlt": True}
    dienst.zaehlen.assert_called_once_with("g1", "perle_ueben")


def test_angemeldete_zaehlen_ohne_kennung(dienst):
    client, _ = _client(dienst)

    client.post(
        PFAD, json={"k": "bdk", "schritt": "kopiert"}, headers={"X-User": "kim-1"}
    )

    dienst.zaehlen.assert_called_once_with("bdk", "kopiert")


def test_schalter_aus_200_ohne_zaehlen(dienst):
    client, _ = _client(dienst, k_erster_weg_aktiv=False)

    antwort = client.post(PFAD, json={"k": "bdk", "schritt": "gesucht"})

    assert antwort.status_code == 200
    assert antwort.json() == {"gezaehlt": False}
    dienst.zaehlen.assert_not_called()


def test_admin_wert_aus_200_ohne_zaehlen(dienst, schalter_admin_alle_an):
    schalter_admin_alle_an["k_erster_weg"] = False
    client, _ = _client(dienst)

    assert client.post(PFAD, json={"k": "bdk", "schritt": "gesucht"}).json() == {
        "gezaehlt": False
    }
    dienst.zaehlen.assert_not_called()


def test_ohne_ankuenfte_kein_erster_weg(dienst, schalter_admin_alle_an, monkeypatch):
    """Der DSE-Satz zum ersten Weg steht im Satz der Ankuenfte: ohne sie zaehlt nichts."""
    monkeypatch.setattr(
        erster_weg_modul,
        "schalter_wirksam",
        lambda name, einstellungen=None: name != "k_ankuenfte",
    )
    client, _ = _client(dienst)

    assert client.post(PFAD, json={"k": "bdk", "schritt": "gesucht"}).json() == {
        "gezaehlt": False
    }
    assert client.get(ADMIN_PFAD, headers=ADMIN).json()["aktiv"] is False
    dienst.zaehlen.assert_not_called()


@pytest.mark.parametrize(
    "body",
    [
        {"k": "unbekannt", "schritt": "gesucht"},
        {"k": "bdk", "schritt": "geteilt"},
        {"k": "bdk", "schritt": "GESUCHT"},
    ],
)
def test_fremdes_wort_oder_fremder_schritt_200_ohne_zaehlen(dienst, body):
    client, _ = _client(dienst)

    antwort = client.post(PFAD, json=body)

    assert antwort.status_code == 200
    assert antwort.json() == {"gezaehlt": False}
    dienst.zaehlen.assert_not_called()


@pytest.mark.parametrize(
    "body",
    [
        {"k": "bdk", "schritt": "gesucht", "suchtext": "Tempolimit"},
        {"k": "bdk", "schritt": "kopiert", "content_id": "x"},
        {"k": "bdk"},
        {"schritt": "gesucht"},
        {"k": "bdk", "schritt": ""},
    ],
)
def test_nur_wort_und_schritt_im_body(dienst, body):
    client, _ = _client(dienst)

    assert client.post(PFAD, json=body).status_code == 422
    dienst.zaehlen.assert_not_called()


def test_drosselung_mit_eigenem_schluessel(dienst):
    limiter = RateLimiter(max_requests=2, window_seconds=1)
    client, _ = _client(dienst, limiter)

    codes = [
        client.post(PFAD, json={"k": "bdk", "schritt": "gesucht"}).status_code
        for _ in range(3)
    ]

    assert codes == [200, 200, 429]
    assert set(limiter._requests) == {erster_weg_modul.DROSSEL_SCHLUESSEL}
    assert erster_weg_modul.DROSSEL_SCHLUESSEL != "ankunft"


def test_fehler_beim_zaehlen_500(dienst):
    dienst.zaehlen.side_effect = RuntimeError("weg")
    client, _ = _client(dienst)

    assert client.post(PFAD, json={"k": "bdk", "schritt": "gesucht"}).status_code == 500


def test_pfad_ohne_wort_und_ohne_query():
    _, app = _client(Mock())
    schema = app.openapi()["paths"]

    orte = {p["in"] for p in schema[PFAD]["post"].get("parameters", [])}
    assert orte <= {"header"}


def test_echte_einbindung():
    from main import app

    pfade = {
        r.path: r.methods
        for r in app.routes
        if getattr(r, "path", "").startswith(
            ("/api/v1/erster-weg", "/api/v1/erste-wege")
        )
    }
    assert pfade == {PFAD: {"POST"}, ADMIN_PFAD: {"GET"}}


class TestAdminUebersicht:
    def test_nur_admins(self, dienst):
        client, _ = _client(dienst)

        assert client.get(ADMIN_PFAD, headers={"X-User": "kim-1"}).status_code == 403
        dienst.summen.assert_not_called()

    def test_summen_unter_fuenf_ohne_zahl(self, dienst):
        dienst.summen.return_value = [
            ErsterWegSumme(k="g1", schritt="gesucht", anzahl=12),
            ErsterWegSumme(k="g1", schritt="kopiert", anzahl=None),
        ]
        client, _ = _client(dienst)

        antwort = client.get(ADMIN_PFAD, headers=ADMIN)

        assert antwort.status_code == 200
        assert antwort.json() == {
            "aktiv": True,
            "tage": 30,
            "mindestzahl": 5,
            "zeilen": [
                {"k": "g1", "schritt": "gesucht", "anzahl": 12},
                {"k": "g1", "schritt": "kopiert", "anzahl": None},
            ],
        }

    def test_schalter_aus_leer(self, dienst):
        client, _ = _client(dienst, k_erster_weg_aktiv=False)

        antwort = client.get(ADMIN_PFAD, headers=ADMIN)

        assert antwort.json()["aktiv"] is False
        assert antwort.json()["zeilen"] == []
        dienst.summen.assert_not_called()
