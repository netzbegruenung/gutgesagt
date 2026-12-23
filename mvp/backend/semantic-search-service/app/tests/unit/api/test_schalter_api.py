"""
Admin-API der Schalter (#708): nur fuer Admins, GET mit Obergrenze, Admin-Wert und
wirksam, PUT setzt den Admin-Wert, Einschalten ueber die Obergrenze hinaus 409. Die
oeffentlichen Endpunkte melden danach den wirksamen Wert.
"""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.schalter import router as schalter_router
from api.v1.usage import router as usage_router
from core.config import Settings
from dependencies import get_settings
from services.schalter_service import SchalterService, schalter_service_setzen

URL = "/api/v1/moderation/schalter"
ADMIN = {"X-User": "admin-1", "X-Is-Admin": "true"}


@pytest.fixture
def werte():
    """Eigener Dienst ohne Eintraege: Admin-Werte gelten als aus."""
    werte = {}
    verlauf = []

    def setzen(name, an, admin):
        werte[name] = an
        verlauf.append((name, an, admin))

    schalter_service_setzen(
        SchalterService(admin_werte_lesen=lambda: dict(werte), admin_wert_setzen=setzen)
    )
    werte["_verlauf"] = verlauf
    return werte


def _client(**obergrenzen) -> TestClient:
    app = FastAPI()
    app.include_router(schalter_router, prefix=URL)
    app.include_router(usage_router, prefix="/api/v1/usage")
    app.dependency_overrides[get_settings] = lambda: Settings(**obergrenzen)
    return TestClient(app)


def test_nur_fuer_admins(werte):
    client = _client()

    assert client.get(URL).status_code == 401
    assert client.get(URL, headers={"X-User": "person-1"}).status_code == 403
    antwort = client.put(
        f"{URL}/blockieren", json={"an": True}, headers={"X-User": "person-1"}
    )
    assert antwort.status_code == 403
    assert werte["_verlauf"] == []


def test_liste_ohne_eintrag_aus(werte):
    antwort = _client(spickzettel_konto_aktiv=True).get(URL, headers=ADMIN)

    assert antwort.status_code == 200
    stand = {s["name"]: s for s in antwort.json()["schalter"]}
    schalter = stand["spickzettel_konto"]
    assert schalter["obergrenze"] is True
    assert schalter["admin_wert"] is False
    assert schalter["wirksam"] is False
    assert schalter["umgebungsvariable"] == "SEMANTIC_SEARCH_SPICKZETTEL_KONTO_AKTIV"
    assert schalter["erklaerung"]
    assert schalter["gruppe"] == "spielen"
    assert schalter["paket"] is False
    assert schalter["titel"] == "Spickzettel im Konto"
    assert schalter["wartet_auf_recht"] is False
    assert stand["blockieren"]["obergrenze"] is False
    assert stand["blockieren"]["gruppe"] == "beitraege"
    # Die Voraussetzungen hingen nur noch an Basisfunktionen (Schalter-Diaet 14.12.2026)
    assert stand["team_duelle"]["voraussetzung"] is None
    assert stand["update_mail"]["einzeln"] is True
    # Zweite Diaet 19.12.2026: sechs Einzelschalter, kein Paket, dazu k_erster_weg,
    # wege_monatsdeckel (#1148), uebung_wunsch, uebung_einreichen, fortschritt_zeile, formular_reiter,
    # themen_gemeinsam und mehr_auswertung; Basisfunktionen und fruehere Teile stehen nicht mehr auf der Seite
    assert len(stand) == 13
    for weg in (
        "teams",
        "spielgefuehl_buehne",
        "merkliste",
        "danke_ohne_konto",
        "team_stand",
        "k_gruss",
        "wochen_serie",
        "fangkorb_stapel",
        "start_einfach",
        "punkteflug",
        "gegenlesen_ton",
        "haeppchen_punkte",
    ):
        assert weg not in stand
    assert "punkte" not in stand and "sharepic" not in stand


def test_liste_liest_frisch_ohne_cache(werte):
    client = _client()
    assert client.get(URL, headers=ADMIN).status_code == 200

    werte["blockieren"] = True  # andere Replika schaltet ein

    stand = {s["name"]: s for s in client.get(URL, headers=ADMIN).json()["schalter"]}
    assert stand["blockieren"]["admin_wert"] is True


def test_einschalten_wirkt(werte):
    client = _client(spickzettel_konto_aktiv=True)

    antwort = client.put(f"{URL}/spickzettel_konto", json={"an": True}, headers=ADMIN)

    assert antwort.status_code == 200
    stand = {s["name"]: s for s in antwort.json()["schalter"]}
    assert stand["spickzettel_konto"]["wirksam"] is True
    assert werte["_verlauf"] == [("spickzettel_konto", True, "admin-1")]


def test_einschalten_ueber_obergrenze_409(werte):
    antwort = _client().put(f"{URL}/blockieren", json={"an": True}, headers=ADMIN)

    assert antwort.status_code == 409
    assert "Server erlaubt" in antwort.json()["detail"]
    assert werte["_verlauf"] == []


def test_ausschalten_geht_auch_ohne_obergrenze(werte):
    antwort = _client().put(f"{URL}/blockieren", json={"an": False}, headers=ADMIN)

    assert antwort.status_code == 200
    assert werte["_verlauf"] == [("blockieren", False, "admin-1")]


def test_unbekannter_schalter_404(werte):
    antwort = _client().put(f"{URL}/gibtsnicht", json={"an": False}, headers=ADMIN)

    assert antwort.status_code == 404


@pytest.mark.parametrize(
    "name",
    [
        "punkte",
        "danke_knopf",
        "sharepic",
        "abzeichen_sichtbar",
        "k_gruss",
        "team_stand",
        "teams",
        "merkliste",
        "wochen_serie",
        "start_einfach",
        "fangkorb_stapel",
        "punkteflug",
        "gegenlesen_ton",
        "haeppchen_punkte",
    ],
)
def test_entfallener_schalter_404(werte, name):
    """Schalter-Umbau 27.11. und Schalter-Diaet 14.12.2026: Teile der Pakete und
    Basisfunktionen sind unbekannt."""
    antwort = _client().put(f"{URL}/{name}", json={"an": True}, headers=ADMIN)

    assert antwort.status_code == 404
    assert werte["_verlauf"] == []


def test_bereichsschalter(werte):
    client = _client(update_mail_aktiv=True, blockieren_aktiv=True)

    antwort = client.put(f"{URL}/bereich/beitraege", json={"an": True}, headers=ADMIN)

    assert antwort.status_code == 200
    assert werte["_verlauf"] == [("blockieren", True, "admin-1")]
    stand = {s["name"]: s for s in antwort.json()["schalter"]}
    assert stand["blockieren"]["wirksam"] is True
    # fund_als_herkunft ist einzeln und bleibt aus
    assert stand["fund_als_herkunft"]["admin_wert"] is False

    # Zaehlen und Mail: Update-Mail ist einzeln und bleibt aus
    client.put(f"{URL}/bereich/zaehlen", json={"an": True}, headers=ADMIN)
    assert "update_mail" not in werte


def test_bereichsschalter_nur_fuer_admins_und_bekannte_bereiche(werte):
    client = _client()
    antwort = client.put(
        f"{URL}/bereich/teams", json={"an": True}, headers={"X-User": "person-1"}
    )
    assert antwort.status_code == 403
    antwort = client.put(f"{URL}/bereich/pakete", json={"an": True}, headers=ADMIN)
    assert antwort.status_code == 404
    assert werte["_verlauf"] == []
