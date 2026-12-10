"""
Spickzettel im Konto (Schalter spickzettel_konto, Jura 10.12.2026): nur mit Schalter (und
haeppchen), nur angemeldet, nur mit Art.-9-Einwilligung, nur das eigene Konto. Ohne
Schalter liefert der Abruf 200 mit ``aktiv: false``, Schreiben 404, beides ohne Datenbank;
Entfernen bleibt offen. Spielgefuehl "Aus" spielt keine Rolle (Lernhilfe, kein Spiel).
"""

from datetime import date
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import api.v1.spickzettel as modul
from api.v1.funktionen import router as funktionen_router
from api.v1.spickzettel import UEBERNAHME_MAX
from api.v1.spickzettel import router as spickzettel_router
from core.config import Settings
from dependencies import get_settings
from repositories.spickzettel_repository import SpickzettelEintrag
from services.haeppchen_service import STARTINHALT

pytestmark = pytest.mark.unit

URL = "/api/v1/spickzettel"
KIM = {"X-User": "kim-1"}
WOCHE = date(2026, 12, 7)


@pytest.fixture
def spickzettel(monkeypatch, art9_einwilligung_ohne_datenbank):
    repo = Mock()
    repo.liste.return_value = [
        SpickzettelEintrag(
            WOCHE, "antworten", date(2026, 12, 9), STARTINHALT["antworten"]
        ),
        # Ungueltiger Inhalt faellt still weg
        SpickzettelEintrag(WOCHE, "einladen", date(2026, 12, 8), {"kaputt": True}),
    ]
    repo.eintragen.side_effect = lambda user, paare, bis, tag: [
        p for p in paare if p[0] <= bis
    ]
    repo.entfernen.return_value = True
    repo.gibt_eintraege.return_value = False
    monkeypatch.setattr(modul, "get_spickzettel_repository", lambda: repo)
    dienst = Mock()
    dienst.diese_woche.return_value = WOCHE
    monkeypatch.setattr(modul, "get_haeppchen_service", lambda: dienst)
    return repo


def _client(an: bool = True, haeppchen: bool = True) -> TestClient:
    app = FastAPI()
    app.include_router(spickzettel_router, prefix=URL)
    app.include_router(funktionen_router, prefix="/api/v1/funktionen")
    app.dependency_overrides[get_settings] = lambda: Settings(
        spickzettel_konto_aktiv=an, haeppchen_aktiv=haeppchen
    )
    return TestClient(app)


def test_liste_mit_regel_antwort_und_masche_ohne_ungueltige(spickzettel):
    antwort = _client().get(URL, headers=KIM)

    assert antwort.status_code == 200
    daten = antwort.json()
    assert daten["aktiv"] is True
    assert len(daten["eintraege"]) == 1
    eintrag = daten["eintraege"][0]
    roh = STARTINHALT["antworten"]
    assert eintrag["woche"] == "2026-12-07"
    assert eintrag["art"] == "antworten"
    assert eintrag["tag"] == "2026-12-09"
    assert eintrag["regel"] == roh["regel"]
    assert eintrag["antwort"] == roh["antworten"]["abc".index(roh["beste"])]["text"]
    spickzettel.liste.assert_called_once_with("kim-1")


def test_merken_traegt_haeppchen_und_tag_ein(spickzettel):
    antwort = _client().put(f"{URL}/{WOCHE}/antworten", headers=KIM)

    assert antwort.status_code == 204
    user, paare, bis, tag = spickzettel.eintragen.call_args.args
    assert (user, paare, bis) == ("kim-1", [(WOCHE, "antworten")], WOCHE)
    assert isinstance(tag, date)


def test_merken_ohne_freigegebenes_haeppchen_404(spickzettel):
    zukunft = date(2026, 12, 14)
    assert _client().put(f"{URL}/{zukunft}/antworten", headers=KIM).status_code == 404


def test_unbekannte_art_422(spickzettel):
    client = _client()
    assert client.put(f"{URL}/{WOCHE}/quatsch", headers=KIM).status_code == 422
    assert client.delete(f"{URL}/{WOCHE}/quatsch", headers=KIM).status_code == 422
    spickzettel.eintragen.assert_not_called()


def test_uebernahme_zaehlt_nur_vorhandene(spickzettel):
    antwort = _client().post(
        f"{URL}/uebernahme",
        headers=KIM,
        json={
            "haeppchen": [
                {"woche": "2026-12-07", "art": "antworten"},
                {"woche": "2026-12-14", "art": "einladen"},
            ]
        },
    )

    assert antwort.status_code == 200
    assert antwort.json() == {"uebernommen": 1}


def test_uebernahme_hoechstens_max(spickzettel):
    liste = [{"woche": "2026-12-07", "art": "antworten"}] * (UEBERNAHME_MAX + 1)
    antwort = _client().post(
        f"{URL}/uebernahme", headers=KIM, json={"haeppchen": liste}
    )

    assert antwort.status_code == 422
    spickzettel.eintragen.assert_not_called()


def test_entfernen(spickzettel):
    assert _client().delete(f"{URL}/{WOCHE}/antworten", headers=KIM).status_code == 204
    spickzettel.entfernen.assert_called_once_with("kim-1", WOCHE, "antworten")


def test_ohne_anmeldung_401(spickzettel):
    client = _client()
    assert client.get(URL).status_code == 401
    assert client.put(f"{URL}/{WOCHE}/antworten").status_code == 401
    assert client.delete(f"{URL}/{WOCHE}/antworten").status_code == 401


def test_ohne_einwilligung_403_entfernen_bleibt_offen(
    spickzettel, art9_einwilligung_ohne_datenbank
):
    art9_einwilligung_ohne_datenbank.lesen.return_value = None
    client = _client()

    assert client.get(URL, headers=KIM).status_code == 403
    assert client.put(f"{URL}/{WOCHE}/antworten", headers=KIM).status_code == 403
    assert (
        client.post(
            f"{URL}/uebernahme", headers=KIM, json={"haeppchen": []}
        ).status_code
        == 403
    )
    assert client.delete(f"{URL}/{WOCHE}/antworten", headers=KIM).status_code == 204
    spickzettel.eintragen.assert_not_called()


@pytest.mark.parametrize("an,haeppchen", [(False, True), (True, False)])
def test_ohne_schalter_aktiv_false_und_404_ohne_datenbank(
    spickzettel, art9_einwilligung_ohne_datenbank, an, haeppchen
):
    client = _client(an=an, haeppchen=haeppchen)

    assert client.get(URL, headers=KIM).json() == {"aktiv": False, "eintraege": []}
    assert client.put(f"{URL}/{WOCHE}/antworten", headers=KIM).status_code == 404
    assert client.delete(f"{URL}/{WOCHE}/antworten", headers=KIM).status_code == 204
    spickzettel.liste.assert_not_called()
    spickzettel.eintragen.assert_not_called()
    art9_einwilligung_ohne_datenbank.lesen.assert_not_called()


def test_datenschutz_mit_schalter_ohne_datenbank(spickzettel):
    assert _client().get(f"{URL}/datenschutz").json() == {
        "aktiv": True,
        "gespeichert": True,
    }
    spickzettel.gibt_eintraege.assert_not_called()


def test_datenschutz_ohne_schalter_fragt_ob_gespeichert(spickzettel):
    client = _client(an=False)
    assert client.get(f"{URL}/datenschutz").json() == {
        "aktiv": False,
        "gespeichert": False,
    }
    spickzettel.gibt_eintraege.side_effect = RuntimeError("db weg")
    assert client.get(f"{URL}/datenschutz").json()["gespeichert"] is True


def test_schalter_in_funktionen(spickzettel):
    funktionen = _client().get("/api/v1/funktionen").json()["funktionen"]
    assert funktionen["spickzettel_konto"] is True
