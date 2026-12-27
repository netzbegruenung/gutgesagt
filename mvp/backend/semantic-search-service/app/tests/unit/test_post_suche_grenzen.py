"""
Grenzen der Post-Suche (POST /api/v1/post/searchPost): Suchtext und Trefferzahl sind
begrenzt wie bei der Hauptsuche. Ohne Grenzen liess ein angemeldetes Konto beliebig lange
Texte einbetten und beliebig viele Treffer holen (26.12.2026).
"""

import inspect

import pytest
from pydantic import ValidationError

from api.v1.post import search_post
from dtos.post import SearchPostByTextRequest
from dtos.search import SearchByTextRequest


@pytest.mark.unit
def test_uebliche_anfrage_geht_durch():
    anfrage = SearchPostByTextRequest(query_text="Wärmepumpe", limit=3)

    assert anfrage.query_text == "Wärmepumpe"
    assert anfrage.limit == 3


@pytest.mark.unit
def test_ohne_limit_gilt_zehn():
    assert SearchPostByTextRequest(query_text="Wärmepumpe").limit == 10


@pytest.mark.unit
@pytest.mark.parametrize("text", ["", "x" * 1001])
def test_leerer_oder_zu_langer_suchtext_wird_abgewiesen(text):
    with pytest.raises(ValidationError):
        SearchPostByTextRequest(query_text=text)


@pytest.mark.unit
def test_tausend_zeichen_gehen_noch():
    assert len(SearchPostByTextRequest(query_text="x" * 1000).query_text) == 1000


@pytest.mark.unit
@pytest.mark.parametrize("limit", [0, -1, 101, 100000])
def test_limit_ausserhalb_von_eins_bis_hundert_wird_abgewiesen(limit):
    with pytest.raises(ValidationError):
        SearchPostByTextRequest(query_text="Wärmepumpe", limit=limit)


@pytest.mark.unit
@pytest.mark.parametrize("feld", ["query_text", "limit"])
def test_grenzen_wie_bei_der_hauptsuche(feld):
    """Wer die Hauptsuche enger oder weiter stellt, stellt die Post-Suche mit."""
    post = SearchPostByTextRequest.model_fields[feld].metadata
    haupt = SearchByTextRequest.model_fields[feld].metadata

    assert sorted(map(repr, post)) == sorted(map(repr, haupt))


@pytest.mark.unit
def test_die_route_nimmt_genau_diese_anfrage():
    assert (
        inspect.signature(search_post).parameters["request"].annotation
        is SearchPostByTextRequest
    )
