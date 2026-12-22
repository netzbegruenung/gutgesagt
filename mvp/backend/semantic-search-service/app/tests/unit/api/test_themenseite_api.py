"""
GET /api/v1/search/thema/{schluessel}/ueberblick (#1093): Zahlen und beste Antworten der
Themenseite, fuer Besucher ohne Personen und ohne den Wortlaut der Aussagen ohne Antwort.
"""

import uuid
from functools import partial
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import themenseite
from api.v1.garten import get_gartenansicht_service
from dependencies import (
    get_aufrufer,
    get_reference_service,
    get_voting_service,
)
from domain.models.commentary import CommentaryDbEntry
from repositories.varianten_repository import get_varianten_repository
from services.beitrag_fuer_aufrufer import Aufrufer
from services.gartenansicht_service import Beet
from services.themen_aussagen_service import AussageDesThemas
from services.themenseite_service import BesteAntwort
from tests.conftest import create_base_content_fields

pytestmark = pytest.mark.unit

URL = "/api/v1/search/thema/verkehr/ueberblick"
BEITRAG_ID = uuid.UUID("11111111-1111-1111-1111-111111111111")
AUSSAGE_ID = uuid.UUID("22222222-2222-2222-2222-222222222222")


def _gib(ersatz):
    return ersatz


def _beste():
    kommentar = CommentaryDbEntry.model_validate(
        {
            **create_base_content_fields(),
            "id": BEITRAG_ID,
            "content_type": "commentary",
            "title": "Tempo 30 schützt, ohne zu bremsen",
            "text": "In Tempo-30-Zonen gibt es weniger schwere Unfälle.",
            "original_author": "kennung-autorin",
            "references": [],
            "references_count": 0,
        }
    )
    return BesteAntwort(
        kommentar, AussageDesThemas(AUSSAGE_ID, "Tempo 30 ist Schikane", 1, 0)
    )


@pytest.fixture
def client(monkeypatch):
    nutzung = MagicMock()
    nutzung.enrich_content_with_usage.side_effect = lambda beitraege: [
        {**b, "usage_count": 24} for b in beitraege
    ]
    monkeypatch.setattr(themenseite, "get_usage_service", lambda: nutzung)

    async def guete(antworten):
        for a in antworten:
            a.guete = 8
        return antworten

    monkeypatch.setattr(themenseite, "guete_ergaenzen", guete)

    def bauen(aufrufer=Aufrufer(), garten_fehler=None, fehler=None, blockiert=()):
        monkeypatch.setattr(
            themenseite, "blockierte_kennungen", lambda _: frozenset(blockiert)
        )
        dienst = MagicMock()
        dienst.beste = AsyncMock(return_value=[_beste()], side_effect=fehler)
        garten = MagicMock()
        garten.beete = AsyncMock(
            return_value=[Beet("klima", 9, 9), Beet("verkehr", 31, 4, 12)],
            side_effect=garten_fehler,
        )
        stimmen = MagicMock()
        stimmen.get_user_votes_for_contents.return_value = {str(BEITRAG_ID): "like"}
        herkunft = MagicMock()
        herkunft.herkunft_ergaenzen = AsyncMock()
        varianten = MagicMock()
        varianten.anzahl_je_original.return_value = {}
        app = FastAPI()
        app.include_router(themenseite.router, prefix="/api/v1/search")
        for abhaengigkeit, ersatz in {
            themenseite.get_themenseite_service: dienst,
            get_gartenansicht_service: garten,
            get_voting_service: stimmen,
            get_reference_service: herkunft,
            get_varianten_repository: varianten,
            get_aufrufer: aufrufer,
        }.items():
            app.dependency_overrides[abhaengigkeit] = partial(_gib, ersatz)
        return TestClient(app), dienst, stimmen

    return bauen


def test_besucher_sehen_zahlen_und_karten_ohne_person(client):
    app, _, stimmen = client()

    antwort = app.get(URL)

    assert antwort.status_code == 200
    daten = antwort.json()
    zahlen = (daten["aussagen"], daten["antworten"], daten["ohne_antwort"])
    assert zahlen == (12, 31, 4)
    [karte] = daten["beste_antworten"]
    assert karte["id"] == str(BEITRAG_ID)
    assert (karte["guete"], karte["usage_count"]) == (8, 24)
    assert karte["aussage"] == {
        "id": str(AUSSAGE_ID),
        "text": "Tempo 30 ist Schikane",
    }
    assert karte["user_vote"] is None
    assert karte["autor_name"] is None
    assert "kennung-autorin" not in antwort.text
    stimmen.get_user_votes_for_contents.assert_not_called()


def test_angemeldet_mit_eigener_stimme_und_ohne_blockierte(client, monkeypatch):
    monkeypatch.setattr(themenseite, "fuer_aufrufer", lambda antworten, _: antworten)
    app, dienst, _ = client(aufrufer=Aufrufer("ich"), blockiert=["x"])

    [karte] = app.get(URL).json()["beste_antworten"]

    assert karte["user_vote"] == "like"
    dienst.beste.assert_awaited_once_with("verkehr", frozenset({"x"}))


def test_ohne_gartenzahl_kommt_der_rest(client):
    app, *_ = client(garten_fehler=RuntimeError("weg"))

    antwort = app.get(URL)

    assert antwort.status_code == 200
    zahlen = ("aussagen", "antworten", "ohne_antwort")
    assert [antwort.json()[z] for z in zahlen] == [None] * 3
    assert len(antwort.json()["beste_antworten"]) == 1


def test_unbekanntes_thema_404(client):
    app, dienst, _ = client()

    assert app.get(URL.replace("verkehr", "gibt-es-nicht")).status_code == 404
    dienst.beste.assert_not_awaited()


def test_fehler_500_ohne_details(client):
    app, *_ = client(fehler=RuntimeError("geheim"))

    antwort = app.get(URL)

    assert antwort.status_code == 500
    assert "geheim" not in antwort.text
