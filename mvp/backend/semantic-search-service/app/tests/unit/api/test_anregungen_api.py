"""
Anregungen Stufe 1 (#804): GET /api/v1/anregungen, nur mit dem Schalter anregungen.

Die Seite zeigt sichtbare Posts, neueste zuerst, optional nach einem Kniff gefiltert.
Wer einen Post eingestellt hat, sehen nur Angemeldete (wie in der Suche); die Kennung
nie. Gezaehlt wird nichts (Jura-Ampel 09.12.2026).
"""

from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.anregungen import ANREGUNGEN_HOECHSTENS, router
from core.config import Settings
from dependencies import get_post_service, get_settings
from services.schalter_service import SchalterService, schalter_service_setzen
from tests.unit.api.test_beitrag_responses import (  # noqa: F401 - Fixture
    ANONYM,
    AUTORIN,
    FREMD,
    NAME,
    _post,
)

pytestmark = pytest.mark.unit

URL = "/api/v1/anregungen"


@pytest.fixture
def schalter():
    schalter_service_setzen(
        SchalterService(lambda: {"anregungen": True}, lambda *a: None)
    )
    yield
    schalter_service_setzen(None)


@pytest.fixture
def namen(anzeigenamen_ohne_datenbank):
    anzeigenamen_ohne_datenbank.anzeigenamen.side_effect = lambda ids: {
        k: NAME for k in ids if k == AUTORIN
    }


def _client(an=True, posts=None):
    app = FastAPI()
    app.include_router(router, prefix=URL)
    dienst = MagicMock()
    dienst.get_recent = AsyncMock(return_value=posts if posts is not None else [])
    app.dependency_overrides[get_post_service] = lambda: dienst
    app.dependency_overrides[get_settings] = lambda: Settings(anregungen_aktiv=an)
    return TestClient(app), dienst


def test_schalter_aus_200_leer_und_aktiv_false(schalter):
    """Kein 404: Seitenaufrufe sollen nicht in die 404-Sperre laufen."""
    client, dienst = _client(an=False)
    antwort = client.get(URL, headers=ANONYM)
    assert antwort.status_code == 200
    assert antwort.json() == {"anregungen": [], "aktiv": False}
    dienst.get_recent.assert_not_called()


def test_ohne_admin_wert_aus():
    schalter_service_setzen(SchalterService(lambda: {}, lambda *a: None))
    try:
        client, _ = _client(an=True)
        assert client.get(URL, headers=ANONYM).json()["aktiv"] is False
    finally:
        schalter_service_setzen(None)


def test_neueste_posts_mit_kniff_und_lernpunkten(schalter, namen):
    post = _post(
        kniffe=["humor"],
        lernpunkte=["Erst die Pointe, dann die Zahl"],
        kopiervorlage="[Hier dein Ort] hat jetzt …",
    )
    client, dienst = _client(posts=[post])

    antwort = client.get(URL, headers=ANONYM)

    assert antwort.status_code == 200
    eintrag = antwort.json()["anregungen"][0]
    assert eintrag["kniffe"] == ["humor"]
    assert eintrag["lernpunkte"] == ["Erst die Pointe, dann die Zahl"]
    assert eintrag["kopiervorlage"] == "[Hier dein Ort] hat jetzt …"
    assert eintrag["author"] == "@buergerenergie"
    dienst.get_recent.assert_awaited_once_with(
        30, feld_gleich=None, feld_nicht_leer="kniffe"
    )


def test_besucher_ohne_namen_angemeldete_mit_namen_nie_kennung(schalter, namen):
    client, _ = _client(posts=[_post()])

    besucher = client.get(URL, headers=ANONYM)
    angemeldet = client.get(URL, headers=FREMD)

    assert besucher.json()["anregungen"][0]["autor_name"] is None
    assert angemeldet.json()["anregungen"][0]["autor_name"] == NAME
    assert AUTORIN not in besucher.text
    assert AUTORIN not in angemeldet.text


def test_filter_nach_kniff_und_grenze(schalter):
    client, dienst = _client()

    assert client.get(f"{URL}?kniff=vorleben&limit=5").status_code == 200
    dienst.get_recent.assert_awaited_once_with(
        5, feld_gleich=("kniffe", "vorleben"), feld_nicht_leer="kniffe"
    )
    assert client.get(f"{URL}?kniff=clickbait").status_code == 422
    assert client.get(f"{URL}?limit={ANREGUNGEN_HOECHSTENS + 1}").status_code == 422


def test_fehler_500_ohne_fehlertext(schalter):
    client, dienst = _client()
    dienst.get_recent.side_effect = RuntimeError("qdrant weg: geheim")

    antwort = client.get(URL)

    assert antwort.status_code == 500
    assert "geheim" not in antwort.text
