"""
Der eigene Punktestand (#352): nur mit eingeschalteten Punkten, nur fuer die
angemeldete Person selbst.
"""

from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.usage import router as usage_router
from core.config import Settings
from dependencies import get_punkte_service, get_settings
from domain.punkte import Punktestand

URL = "/api/v1/usage/users/me/punkte"


@pytest.fixture
def dienst():
    dienst = Mock()
    dienst.punkte = AsyncMock(
        return_value=Punktestand(tun=3, quests=0, wirkung=25, bewertungen=1)
    )
    return dienst


def _client(dienst, aktiv: bool, punkteflug: bool = False) -> TestClient:
    app = FastAPI()
    app.include_router(usage_router, prefix="/api/v1/usage")
    app.dependency_overrides[get_settings] = lambda: Settings(
        punkteflug_aktiv=punkteflug,
        punkteflug_level_schwellen="20,50",
    )
    app.dependency_overrides[get_punkte_service] = lambda: dienst
    return TestClient(app)


def test_eigene_punkte_je_stufe_und_gesamt(dienst):
    antwort = _client(dienst, aktiv=True).get(URL, headers={"X-User": "kim-1"})

    assert antwort.status_code == 200
    assert antwort.json() == {
        "tun": 3,
        "quests": 0,
        "wirkung": 25,
        "gesamt": 28,
        "bewertungen": 1,
        "sammelt": True,
        "aktiv": True,
        "regeln": {
            "nutzung": 10,
            "zustimmung": 5,
            "beitrag": 1,
            "einwurf_ausformuliert": 1,
            "deckel_tun_je_tag": 3,
            "bewertung": 1,
            "deckel_bewertungen_je_tag": 3,
            "quest": 4,
            "deckel_quests_je_tag": 8,
            # Team-Quests sind seit 14.12.2026 Basisfunktion
            "quests": True,
        },
        # Ohne Schalter punkteflug kein Level
        "level": None,
        "level_punkte": None,
        "level_spanne": None,
    }
    dienst.punkte.assert_awaited_once_with("kim-1")


def test_regeln_kommen_aus_der_konfiguration(dienst):
    """Die Erklaerung "So entstehen Punkte" nennt die Zahlen der Rechnung, nicht feste."""
    app = FastAPI()
    app.include_router(usage_router, prefix="/api/v1/usage")
    app.dependency_overrides[get_settings] = lambda: Settings(
        punkte_nutzung=7, punkte_deckel_tun_je_tag=5
    )
    app.dependency_overrides[get_punkte_service] = lambda: dienst

    regeln = TestClient(app).get(URL, headers={"X-User": "kim-1"}).json()["regeln"]

    assert regeln["nutzung"] == 7
    assert regeln["deckel_tun_je_tag"] == 5


def test_mit_punkteflug_level_aus_den_gesamtpunkten(dienst):
    """Level (Schalter punkteflug, #564): aus gesamt 28 bei Schwellen 20, 50 -> Level 2,
    8 von 30 Punkten; nichts gespeichert."""
    antwort = _client(dienst, aktiv=True, punkteflug=True).get(
        URL, headers={"X-User": "kim-1"}
    )

    stand = antwort.json()
    assert (stand["level"], stand["level_punkte"], stand["level_spanne"]) == (2, 8, 30)


def test_punkteflug_ohne_sammeln_kein_level(dienst):
    dienst.punkte = AsyncMock(
        return_value=Punktestand(tun=0, quests=0, wirkung=0, sammelt=False)
    )
    antwort = _client(dienst, aktiv=True, punkteflug=True).get(
        URL, headers={"X-User": "kim-1"}
    )

    assert antwort.json()["level"] is None


def test_eigene_punkte_sammelt_nicht(dienst):
    """Startkonto oder ohne Einwilligung: das Merkmal, damit nirgends "0 Punkte" steht."""
    dienst.punkte = AsyncMock(
        return_value=Punktestand(tun=0, quests=0, wirkung=0, sammelt=False)
    )

    antwort = _client(dienst, aktiv=True).get(URL, headers={"X-User": "start-1"})

    assert antwort.status_code == 200
    assert antwort.json()["sammelt"] is False
    assert antwort.json()["regeln"] is None


def test_eigene_punkte_nur_angemeldet(dienst):
    client = _client(dienst, aktiv=True)

    assert client.get(URL).status_code == 401
    assert client.get(URL, headers={"X-User": "anonymous"}).status_code == 401
