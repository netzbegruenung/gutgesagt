"""
Kontern-Haeppchen ueber die API: ``GET /woche`` ohne Anmeldung, nie 404, bei Schalter
aus leer mit ``aktiv: false``; Pflege nur fuer Admins, auch bei Schalter aus.
"""

from datetime import date
from unittest.mock import patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import haeppchen as modul
from api.v1.haeppchen import admin_router, router
from services.haeppchen_service import (
    STARTINHALT,
    HaeppchenService,
    haeppchen_service_setzen,
)

pytestmark = [pytest.mark.unit, pytest.mark.api]

ADMIN = {"X-User": "admin", "X-Is-Admin": "true"}
PERSON = {"X-User": "konto-1"}
MONTAG = date(2026, 12, 7)
WOCHE_URL = "/api/v1/haeppchen/woche"
ADMIN_URL = "/api/v1/moderation/haeppchen"


@pytest.fixture
def speicher():
    daten = {}
    haeppchen_service_setzen(
        HaeppchenService(
            fuer_woche=lambda w: {a: i for (x, a), i in daten.items() if x == w},
            ab=lambda w: [(x, a, i) for (x, a), i in sorted(daten.items()) if x >= w],
            regeln_bis=lambda w: [i for (x, _a), i in daten.items() if x <= w],
            setzen=lambda w, a, i: daten.__setitem__((w, a), i),
            loeschen=lambda w, a: daten.pop((w, a), None),
            heute=lambda: date(2026, 12, 9),
            cache_sekunden=0,
        )
    )
    yield daten
    haeppchen_service_setzen(None)


def _client(an: bool):
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/haeppchen")
    app.include_router(admin_router, prefix=ADMIN_URL)
    return patch.object(modul, "schalter_wirksam", return_value=an), TestClient(app)


def test_schalter_aus_leer_und_nie_404(speicher):
    speicher[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    schalter, client = _client(False)
    with schalter:
        antwort = client.get(WOCHE_URL)

    assert antwort.status_code == 200
    assert antwort.json() == {
        "aktiv": False,
        "woche": None,
        "haeppchen": [],
        "regeln_gesamt": 0,
    }


def test_schalter_an_ohne_haeppchen_leer(speicher):
    schalter, client = _client(True)
    with schalter:
        antwort = client.get(WOCHE_URL)

    assert antwort.status_code == 200
    assert antwort.json()["aktiv"] is True
    assert antwort.json()["haeppchen"] == []
    assert antwort.json()["woche"] == "2026-12-07"


def test_schalter_an_haeppchen_der_woche(speicher):
    speicher[(MONTAG, "nachfragen")] = STARTINHALT["nachfragen"]
    speicher[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    schalter, client = _client(True)
    with schalter:
        daten = client.get(WOCHE_URL).json()

    assert [h["art"] for h in daten["haeppchen"]] == ["antworten", "nachfragen"]
    assert daten["haeppchen"][0]["inhalt"]["beste"] == "b"
    assert daten["regeln_gesamt"] == 2


def test_pflege_nur_fuer_admins(speicher):
    schalter, client = _client(True)
    with schalter:
        assert client.get(ADMIN_URL, headers=PERSON).status_code == 403
        antwort = client.put(
            f"{ADMIN_URL}/2026-12-07/antworten",
            json=STARTINHALT["antworten"],
            headers=PERSON,
        )
    assert antwort.status_code == 403
    assert speicher == {}


def test_admin_liste_mit_vorlagen_auch_bei_schalter_aus(speicher):
    schalter, client = _client(False)
    with schalter:
        daten = client.get(ADMIN_URL, headers=ADMIN).json()

    assert daten["schalter_wirksam"] is False
    assert daten["woche"] == "2026-12-07"
    assert daten["arten"] == ["antworten", "nachfragen", "einladen"]
    assert set(daten["vorlagen"]) == {"antworten", "nachfragen", "einladen"}
    assert daten["grenzen"]["aussage"] == 200


def test_festlegen_und_entfernen(speicher):
    schalter, client = _client(False)
    with schalter:
        antwort = client.put(
            f"{ADMIN_URL}/2026-12-14/einladen",
            json=STARTINHALT["einladen"],
            headers=ADMIN,
        )
        assert antwort.status_code == 200
        assert [(h["woche"], h["art"]) for h in antwort.json()["haeppchen"]] == [
            ("2026-12-14", "einladen")
        ]
        assert (date(2026, 12, 14), "einladen") in speicher

        assert (
            client.delete(f"{ADMIN_URL}/2026-12-14/einladen", headers=ADMIN).status_code
            == 204
        )
    assert speicher == {}


@pytest.mark.parametrize(
    "pfad, inhalt, teil",
    [
        ("2026-12-09/antworten", STARTINHALT["antworten"], "Montag"),
        ("2026-12-07/quiz", STARTINHALT["antworten"], "Unbekannte Art"),
        ("2026-11-30/antworten", STARTINHALT["antworten"], "vergangene"),
        (
            "2026-12-07/antworten",
            {**STARTINHALT["antworten"], "regel": ""},
            "regel: fehlt",
        ),
    ],
)
def test_festlegen_ungueltig_422_mit_text(speicher, pfad, inhalt, teil):
    schalter, client = _client(True)
    with schalter:
        antwort = client.put(f"{ADMIN_URL}/{pfad}", json=inhalt, headers=ADMIN)
    assert antwort.status_code == 422
    assert teil in antwort.json()["detail"]
    assert speicher == {}


def test_festlegen_kein_json_422(speicher):
    schalter, client = _client(True)
    with schalter:
        antwort = client.put(
            f"{ADMIN_URL}/2026-12-07/antworten", content=b"{kaputt", headers=ADMIN
        )
    assert antwort.status_code == 422


def test_festlegen_zu_gross_413(speicher):
    schalter, client = _client(True)
    with schalter:
        antwort = client.put(
            f"{ADMIN_URL}/2026-12-07/antworten",
            json={**STARTINHALT["antworten"], "warum": "x" * 20000},
            headers=ADMIN,
        )
    assert antwort.status_code == 413
