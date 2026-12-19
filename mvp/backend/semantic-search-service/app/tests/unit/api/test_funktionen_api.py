"""
GET /api/v1/funktionen (#756): der wirksame Wert der oeffentlichen Schalter, ohne
Anmeldung. Ohne Admin-Wert aus, mit Admin-Wert und Obergrenze an, ohne Obergrenze aus.

Seit der Schalter-Diaet (14.12.2026): die zwei Pakete mit ihren frueheren Teilen und die
oeffentlichen Einzelschalter, dazu die Basisfunktionen, die App und Datenschutzerklaerung
fragen (immer an), und die Basisfunktionen mit Not-Aus (Standard an, ohne Admin-Wert).
"""

from datetime import date
from unittest.mock import patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.funktionen import router as funktionen_router
from core.config import Settings
from dependencies import get_settings
from services.schalter_service import SchalterService, schalter_service_setzen

pytestmark = pytest.mark.unit

URL = "/api/v1/funktionen"

PAKETE = ("haeppchen_punkte", "start_einfach")
TEILE = {"wochen_serie": "haeppchen_punkte", "fangkorb_stapel": "start_einfach"}
# Basisfunktionen der Schalter-Diaet: weiter gemeldet, immer an
BASIS = {
    "teams",
    "spielgefuehl_buehne",
    "wirkungs_echo",
    "k_begruessung",
    "detail_netz",
    "team_quests",
    "muster_stimmen",
    "teams_oeffentlich",
    "merkliste",
    "aufrufe_zaehlen",
    "k_ankuenfte",
    "sortierrunde",
    "satz_feed",
    "haeppchen",
    "anregungen",
    "probiermodus",
    "danke_ohne_konto",
}
NOT_AUS = {
    "gepostet_ohne_konto",
    "null_treffer_anzahl",
    "feedback_gestoert",
    "suche_rueckmeldung",
}
GEMELDET = {
    *PAKETE,
    *TEILE,
    *BASIS,
    *NOT_AUS,
    "team_live",
    "update_mail",
    "punkteflug",
    "team_duelle",
    "spickzettel_konto",
    "blockieren",
    "fund_als_herkunft",
    "k_erster_weg",
    # Hinweis zum Einladungslink waehrend der BDK (services/bdk_hinweis.py)
    "bdk_hinweis",
}
ALLE_OBERGRENZEN = dict(
    team_live_aktiv=True,
    haeppchen_punkte_aktiv=True,
    update_mail_aktiv=True,
    punkteflug_aktiv=True,
    team_duelle_aktiv=True,
    blockieren_aktiv=True,
    fund_als_herkunft_aktiv=True,
    k_erster_weg_aktiv=True,
)


@pytest.fixture
def werte():
    """Eigener Dienst ohne Eintraege."""
    werte = {}
    schalter_service_setzen(
        SchalterService(
            admin_werte_lesen=lambda: dict(werte),
            admin_wert_setzen=lambda name, an, admin: werte.__setitem__(name, an),
            # Ohne Cache: Die Tests aendern Admin-Werte zwischen zwei Abrufen
            cache_sekunden=0,
        )
    )
    yield werte
    schalter_service_setzen(None)


def _funktionen(**obergrenzen) -> dict:
    app = FastAPI()
    app.include_router(funktionen_router, prefix=URL)
    app.dependency_overrides[get_settings] = lambda: Settings(**obergrenzen)
    antwort = TestClient(app).get(URL)
    assert antwort.status_code == 200
    return antwort.json()["funktionen"]


def test_genau_diese_namen(werte):
    assert set(_funktionen()) == GEMELDET


def test_bdk_hinweis_aus_dem_dienst(werte):
    """Paket und Zeitfenster prueft services/bdk_hinweis.py (test_bdk_hinweis.py)."""
    with patch("api.v1.funktionen.bdk_hinweis_an", return_value=True):
        assert _funktionen(**ALLE_OBERGRENZEN)["bdk_hinweis"] is True
    with patch("api.v1.funktionen.bdk_hinweis_an", return_value=False):
        assert _funktionen(**ALLE_OBERGRENZEN)["bdk_hinweis"] is False


def test_ohne_admin_wert_alle_schalter_aus_basis_und_not_aus_an(werte):
    with patch("api.v1.funktionen.bdk_hinweis_an", return_value=False):
        funktionen = _funktionen(**ALLE_OBERGRENZEN, start_einfach_aktiv=True)
    assert {n for n, an in funktionen.items() if an} == BASIS | NOT_AUS


@pytest.mark.parametrize("paket", PAKETE)
def test_paket_und_teil_an_nur_mit_admin_wert_und_obergrenze(werte, paket):
    teil = next(t for t, p in TEILE.items() if p == paket)
    werte[teil] = True
    an = {**ALLE_OBERGRENZEN, "start_einfach_aktiv": True}
    assert _funktionen(**an)[teil] is False

    werte[paket] = True
    assert _funktionen(**an)[paket] is True
    assert _funktionen(**an)[teil] is True
    assert _funktionen()[paket] is False
    assert _funktionen()[teil] is False


def test_admin_werte_frueherer_schalter_zaehlen_nicht(werte):
    werte.update({name: False for name in BASIS}, punkte=True, danke_knopf=True)

    funktionen = _funktionen()

    assert all(funktionen[name] is True for name in BASIS)
    assert not {"punkte", "rangliste", "danke_knopf", "saal_spruch"} & set(funktionen)


@pytest.mark.parametrize(
    "name",
    [
        "gepostet_ohne_konto",
        "null_treffer_anzahl",
        "feedback_gestoert",
        "suche_rueckmeldung",
    ],
)
def test_not_aus_false_meldet_aus(werte, name):
    assert _funktionen()[name] is True
    assert _funktionen(**{f"{name}_aktiv": False})[name] is False


def test_feedback_gestoert_ab_dem_stichtag_aus(werte):
    with patch("services.feedback_service.heute_utc", return_value=date(2026, 12, 31)):
        assert _funktionen()["feedback_gestoert"] is False
    with patch("services.feedback_service.heute_utc", return_value=date(2026, 12, 30)):
        assert _funktionen()["feedback_gestoert"] is True


def test_herkunft_pruefen_nicht_oeffentlich_aufrufe_schon(werte):
    funktionen = _funktionen()

    assert "herkunft_pruefen" not in funktionen
    # Seit Jura 09.12.2026 fuer den DSE-Satz
    assert "aufrufe_zaehlen" in funktionen


def _antwort(**obergrenzen) -> dict:
    app = FastAPI()
    app.include_router(funktionen_router, prefix=URL)
    app.dependency_overrides[get_settings] = lambda: Settings(**obergrenzen)
    return TestClient(app).get(URL).json()


def test_gruss_woerter_aus_der_konfiguration(werte):
    """Gruss zur Sticker-Aktion: Die Woerter stehen nur in der Konfiguration; die
    BDK-Begruessung ist seit 14.12.2026 Basisfunktion, die Liste kommt also immer."""
    woerter = "M1, m2,m9,m3-*,zu-lang-fuer-ein-kampagnenwort,a b"

    assert _antwort(k_gruss_woerter=woerter)["listen"] == {
        "k_gruss": ["m1", "m2", "m3-*", "m9"]
    }


def test_gruss_ohne_woerter_leere_liste(werte):
    assert _antwort()["listen"] == {"k_gruss": []}
