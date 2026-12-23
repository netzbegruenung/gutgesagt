"""
"Themen gemeinsam zuordnen" an den Endpunkten: Mit Schalter setzt nur die Redaktion
(Admins) allein, alle anderen geben eine Stimme ab; ohne Schalter bleibt alles wie
bisher (test_aussage_themen_api.py, test_sortierrunde_api.py).
"""

import uuid
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import api.v1.statement as modul
from core.config import Settings
from dependencies import (
    get_aussage_themen_service,
    get_settings,
    require_art9_einwilligung,
    require_nutzungsbedingungen,
)
from domain.themen import Zuordnungsart
from services.aussage_themen_service import Abstimmung

pytestmark = pytest.mark.api

BASIS = "/api/v1/statement/themen"
ANGEMELDET = {"X-User": "person-1"}
ADMIN = {"X-User": "admin-1", "X-Is-Admin": "true"}
A = str(uuid.UUID(int=1))

app = FastAPI()
app.include_router(modul.router, prefix="/api/v1/statement")


@pytest.fixture
def art9(monkeypatch):
    pruefung = MagicMock()
    monkeypatch.setattr(modul, "require_art9_einwilligung", pruefung)
    return pruefung


@pytest.fixture
def schalter(monkeypatch):
    an = {"themen_gemeinsam": True, "sortierrunde": True}
    monkeypatch.setattr(
        modul, "schalter_wirksam", lambda name, *a, **k: an.get(name, False)
    )
    return an


@pytest.fixture
def dienst(schalter):
    service = MagicMock()
    stand = Abstimmung(["klima"], ["klima"], {"verkehr": 1, "klima": 2})
    service.abstimmen = AsyncMock(return_value=stand)
    service.stimme = AsyncMock(return_value=stand)
    service.zuordnen = AsyncMock(return_value=["klima"])
    service.konto_entfernen = AsyncMock(return_value=2)
    app.dependency_overrides[get_aussage_themen_service] = lambda: service
    app.dependency_overrides[get_settings] = lambda: Settings()
    app.dependency_overrides[require_nutzungsbedingungen] = lambda: None
    app.dependency_overrides[require_art9_einwilligung] = lambda: None
    yield service
    app.dependency_overrides.clear()


def _put(headers, wahl=True):
    return TestClient(app).put(
        f"{BASIS}/zuordnen",
        json={"statement_id": A, "themen": ["klima"], "wahl": wahl},
        headers=headers,
    )


def test_put_ist_eine_stimme_und_ueberschreibt_nicht(dienst, art9):
    antwort = _put(ANGEMELDET)

    assert antwort.status_code == 200
    dienst.abstimmen.assert_awaited_once()
    dienst.zuordnen.assert_not_awaited()
    art9.assert_called_once_with("person-1")
    stimme = antwort.json()["stimme"]
    assert stimme["meine"] == ["klima"]
    # Haeufigstes zuerst, mit Zahl
    assert [(t["schluessel"], t["anzahl"]) for t in stimme["andere"]] == [
        ("klima", 2),
        ("verkehr", 1),
    ]


def test_put_ohne_art9_einwilligung(dienst, art9):
    art9.side_effect = HTTPException(403, "art9_einwilligung_fehlt")

    assert _put(ANGEMELDET).status_code == 403
    dienst.abstimmen.assert_not_awaited()


def test_admin_setzt_als_redaktion(dienst, art9):
    assert _put(ADMIN).status_code == 200

    dienst.zuordnen.assert_awaited_once_with(
        uuid.UUID(A), ["klima"], Zuordnungsart.REDAKTION
    )
    dienst.abstimmen.assert_not_awaited()


def test_runde_nutzt_denselben_weg(dienst):
    antwort = TestClient(app).post(
        f"{BASIS}/sortierrunde/zuordnen",
        json={"statement_id": A, "themen": ["klima"], "wahl": True},
        headers=ANGEMELDET,
    )

    assert antwort.status_code == 200
    assert antwort.json()["stimme"]["meine"] == ["klima"]
    dienst.abstimmen.assert_awaited_once_with(uuid.UUID(A), "person-1", ["klima"])


def test_runde_braucht_ein_thema(dienst):
    antwort = TestClient(app).post(
        f"{BASIS}/sortierrunde/zuordnen",
        json={"statement_id": A, "themen": [], "wahl": True},
        headers=ANGEMELDET,
    )

    assert antwort.status_code == 422


def test_stimme_lesen(dienst):
    antwort = TestClient(app).get(
        f"{BASIS}/stimme", params={"statement_id": A}, headers=ANGEMELDET
    )

    assert antwort.status_code == 200
    assert antwort.json()["aktiv"] is True


def test_stimme_ohne_schalter(dienst, schalter):
    schalter["themen_gemeinsam"] = False

    antwort = TestClient(app).get(
        f"{BASIS}/stimme", params={"statement_id": A}, headers=ANGEMELDET
    )

    assert antwort.status_code == 200 and antwort.json()["aktiv"] is False
    dienst.stimme.assert_not_awaited()


def test_stimmen_eines_kontos_loescht_nur_ein_admin(dienst):
    client = TestClient(app)

    assert (
        client.request(
            "DELETE", f"{BASIS}/stimmen", json={"kennung": "k"}, headers=ANGEMELDET
        ).status_code
        == 403
    )
    antwort = client.request(
        "DELETE", f"{BASIS}/stimmen", json={"kennung": "k"}, headers=ADMIN
    )
    assert antwort.json() == {"geloescht": 2}


@pytest.mark.parametrize("pfad", ["zuordnen", "sortierrunde/zuordnen"])
def test_ohne_ausdrueckliche_wahl_keine_stimme(dienst, art9, pfad):
    methode = "put" if pfad == "zuordnen" else "post"
    antwort = getattr(TestClient(app), methode)(
        f"{BASIS}/{pfad}",
        json={"statement_id": A, "themen": ["klima"]},
        headers=ANGEMELDET,
    )

    assert antwort.status_code == 409
    dienst.abstimmen.assert_not_awaited()
    dienst.zuordnen.assert_not_awaited()


@pytest.mark.parametrize(
    "an, eintraege, erwartet",
    [(True, False, True), (False, True, True), (False, False, False)],
)
def test_absatz_der_datenschutzerklaerung(
    dienst, schalter, monkeypatch, an, eintraege, erwartet
):
    schalter["themen_gemeinsam"] = an
    repo = MagicMock()
    repo.gibt_eintraege.return_value = eintraege
    monkeypatch.setattr(
        modul.themen_stimmen_repository, "get_themen_stimmen_repository", lambda: repo
    )

    antwort = TestClient(app).get(f"{BASIS}/datenschutz")

    assert antwort.json() == {"gespeichert": erwartet}
