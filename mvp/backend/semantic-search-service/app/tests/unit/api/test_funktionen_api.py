"""
GET /api/v1/funktionen (#756): der wirksame Wert der oeffentlichen Schalter, ohne
Anmeldung. Ohne Admin-Wert aus, mit Admin-Wert und Obergrenze an, ohne Obergrenze aus.

Seit der Schalter-Diaet (14.12.2026): die zwei Pakete mit ihren frueheren Teilen und die
oeffentlichen Einzelschalter, dazu die Basisfunktionen, die App und Datenschutzerklaerung
fragen (immer an), und die Basisfunktionen mit Not-Aus (Standard an, ohne Admin-Wert).
"""

from datetime import date, timedelta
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

# Seit der zweiten Diaet (19.12.2026) kein Paket mehr
PAKETE: tuple = ()
TEILE: dict = {}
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
    # 23.12.2026 ohne Schalter fest eingebaut
    "wege_monatsdeckel",
    "sortierrunde",
    "satz_feed",
    "haeppchen",
    "anregungen",
    "probiermodus",
    "danke_ohne_konto",
    # Zweite Diaet 19.12.2026; gegenlesen_ton wird seitdem auch gemeldet
    "start_einfach",
    "fangkorb_stapel",
    "punkteflug",
    "gegenlesen_ton",
    "haeppchen_punkte",
    "wochen_serie",
    # v1.8.0
    "team_live",
}
NOT_AUS = {
    "gepostet_ohne_konto",
    "null_treffer_anzahl",
    "feedback_gestoert",
    "suche_rueckmeldung",
    "k_erster_weg",
}
GEMELDET = {
    *PAKETE,
    *TEILE,
    *BASIS,
    *NOT_AUS,
    "update_mail",
    "team_duelle",
    "spickzettel_konto",
    "blockieren",
    "fund_als_herkunft",
    "uebung_wunsch",
    "uebung_einreichen",
    "fortschritt_zeile",
    "formular_reiter",
    "nach_und_nach",
    "themen_gemeinsam",
    "mehr_auswertung",
    # Hinweis zum Einladungslink waehrend der BDK (services/bdk_hinweis.py)
    "bdk_hinweis",
}
ALLE_OBERGRENZEN = dict(
    update_mail_aktiv=True,
    team_duelle_aktiv=True,
    blockieren_aktiv=True,
    fund_als_herkunft_aktiv=True,
    uebung_wunsch_aktiv=True,
    uebung_einreichen_aktiv=True,
    fortschritt_zeile_aktiv=True,
    mehr_auswertung_aktiv=True,
)


# Die Startphase des Knopfs "Was hat dich gestört?" endete am 31.12.2026. Diese Tests
# pruefen die Schalter-Mechanik und halten deshalb den Tag davor fest, statt vom Kalender
# abzuhaengen; was ab dem Stichtag gilt, prueft test_feedback_gestoert_ab_dem_stichtag_aus.
VOR_DEM_STICHTAG = date(2026, 12, 30)


@pytest.fixture
def werte():
    """Eigener Dienst ohne Eintraege, am Tag vor dem Stichtag von feedback_gestoert."""
    werte = {}
    schalter_service_setzen(
        SchalterService(
            admin_werte_lesen=lambda: dict(werte),
            admin_wert_setzen=lambda name, an, admin: werte.__setitem__(name, an),
            # Ohne Cache: Die Tests aendern Admin-Werte zwischen zwei Abrufen
            cache_sekunden=0,
        )
    )
    with patch("services.feedback_service.heute_utc", return_value=VOR_DEM_STICHTAG):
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
        funktionen = _funktionen(**ALLE_OBERGRENZEN)
    assert {n for n, an in funktionen.items() if an} == BASIS | NOT_AUS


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
    for tag in (date(2026, 12, 31), date(2027, 1, 1)):
        with patch("services.feedback_service.heute_utc", return_value=tag):
            assert _funktionen()["feedback_gestoert"] is False
    with patch("services.feedback_service.heute_utc", return_value=VOR_DEM_STICHTAG):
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


def test_umfrage_ohne_link_null(werte):
    antwort = _antwort()

    assert "umfrage" in antwort and antwort["umfrage"] is None
    assert _antwort(umfrage_link="http://umfrage.example.org")["umfrage"] is None


def test_umfrage_mit_link_genau_diese_angaben(werte):
    heute = date.today()
    link = "https://umfrage.example.org/r?tool=gutgesagt"

    assert _antwort(umfrage_link=link)["umfrage"] == {
        "link": link,
        "zeile": False,
        "runde": None,
    }
    von = heute - timedelta(days=2)
    assert _antwort(
        umfrage_link=link,
        umfrage_zeile_von=von,
        umfrage_zeile_bis=heute + timedelta(days=2),
    )["umfrage"] == {"link": link, "zeile": True, "runde": von.isoformat()}


@pytest.mark.parametrize(
    "von, bis",
    [(3, 10), (-10, -3), (-1, 40), (2, -2)],
    ids=["vor dem Fenster", "nach dem Fenster", "zu lang", "Ende vor Beginn"],
)
def test_umfrage_ohne_laufende_zeile_keine_runde(werte, von, bis):
    link = "https://umfrage.example.org/r"

    assert _antwort(
        umfrage_link=link,
        umfrage_zeile_von=date.today() + timedelta(days=von),
        umfrage_zeile_bis=date.today() + timedelta(days=bis),
    )["umfrage"] == {"link": link, "zeile": False, "runde": None}
