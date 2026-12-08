"""
/content/recent/fangkorb: Lebenszeichen des Fangkorbs auf der Startseite, auch ohne
Konto. Nur grobe Zahlen, nie ein Einwurf, nie eine Person (Jura-Grenze 07.12.2026).
"""

from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.content import router as content_router
from repositories.einwurf_repository import get_einwurf_repository

URL = "/api/v1/content/recent/fangkorb"


def _client(zaehlen):
    app = FastAPI()
    app.include_router(content_router, prefix="/api/v1/content")
    repository = MagicMock()
    repository.seit_zaehlen.side_effect = zaehlen
    app.dependency_overrides[get_einwurf_repository] = lambda: repository
    return TestClient(app), repository


@pytest.mark.unit
def test_grobe_zahlen_und_themen_ab_drei():
    client, _ = _client(lambda seit: (12, 3, {"klima": 4, "verkehr": 2}))

    antwort = client.get(URL, headers={"X-User": "anonymous"})

    assert antwort.status_code == 200
    assert antwort.json() == {
        "gefangen": {"art": "rund", "zahl": 10},
        "warten": {"art": "genau", "zahl": 3},
        "themen": [
            {
                "schluessel": "klima",
                "name": "Klima",
                "motiv": "themen/klima.svg",
                # Im Chip unter 10 keine Zahl (Jura 08.12.2026)
                "anzahl": {"art": "einige", "zahl": None},
            }
        ],
    }


@pytest.mark.unit
def test_themen_chip_ab_zehn_gerundet():
    client, _ = _client(lambda seit: (40, 9, {"klima": 13, "verkehr": 9}))

    themen = client.get(URL).json()["themen"]

    assert [(t["schluessel"], t["anzahl"]) for t in themen] == [
        ("klima", {"art": "rund", "zahl": 15}),
        ("verkehr", {"art": "einige", "zahl": None}),
    ]


@pytest.mark.unit
def test_ohne_einwuerfe_200_mit_keine():
    client, _ = _client(lambda seit: (0, 0, {}))

    antwort = client.get(URL)

    assert antwort.status_code == 200
    assert antwort.json() == {
        "gefangen": {"art": "keine", "zahl": None},
        "warten": {"art": "keine", "zahl": None},
        "themen": [],
    }


@pytest.mark.unit
def test_wenige_ohne_zahl():
    client, _ = _client(lambda seit: (2, 1, {"klima": 2}))

    body = client.get(URL).json()

    assert body["gefangen"] == {"art": "einige", "zahl": None}
    assert body["warten"] == {"art": "einige", "zahl": None}
    assert body["themen"] == []


@pytest.mark.unit
def test_zaehlt_die_letzten_sieben_tage():
    from datetime import datetime, timedelta, timezone

    client, repository = _client(lambda seit: (0, 0, {}))

    client.get(URL)

    [(seit,), _] = repository.seit_zaehlen.call_args
    abstand = datetime.now(timezone.utc) - seit
    assert timedelta(days=7) <= abstand < timedelta(days=7, minutes=1)


@pytest.mark.unit
def test_datenbankfehler_500_ohne_details():
    def kaputt(seit):
        raise RuntimeError("geheim")

    client, _ = _client(kaputt)

    antwort = client.get(URL)

    assert antwort.status_code == 500
    assert "geheim" not in antwort.text
