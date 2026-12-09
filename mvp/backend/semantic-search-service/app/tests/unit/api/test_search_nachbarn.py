"""
Keimling an der Trefferkarte (Schalter detail_netz): Die Suche traegt je Treffer
``nachbarn_anzahl``, nur mit Schalter, sonst None. Treffer und Reihenfolge bleiben.

Baut auf dem Aufbau aus test_search_ranking.py auf (Router allein, Dienste ersetzt).
"""

import uuid
from unittest.mock import AsyncMock, Mock, patch

import pytest

from api.v1 import nachbarn as nachbarn_modul
from domain.models.content_type import ContentType
from tests.unit.api.test_search_ranking import (  # noqa: F401 - Fixture
    SEARCH_URL,
    _reply,
    _statement_result,
    search_client,
)

pytestmark = pytest.mark.api

A = uuid.UUID("00000000-0000-4000-8000-0000000000a1")
B = uuid.UUID("00000000-0000-4000-8000-0000000000b1")


def _suchen(search_client, an):  # noqa: F811
    client = search_client(
        statement_results=[
            _statement_result(1.0, [_reply(ContentType.COMMENTARY, 1.0, A)], "A"),
            _statement_result(0.9, [_reply(ContentType.COMMENTARY, 0.8, B)], "B"),
        ]
    )
    service = Mock()
    service.anzahl_je_beitrag = AsyncMock(return_value={A: 4})
    with patch.multiple(
        nachbarn_modul,
        get_nachbarn_service=Mock(return_value=service),
        schalter_wirksam=Mock(return_value=an),
    ):
        antwort = client.post(SEARCH_URL, json={"query_text": "Heizung", "limit": 10})
    assert antwort.status_code == 200
    return {
        t["commentary_result"]["id"]: t["commentary_result"]["nachbarn_anzahl"]
        for t in antwort.json()["commentary_search_results"]
    }


def test_mit_schalter_traegt_jeder_treffer_die_zahl(search_client):  # noqa: F811
    assert _suchen(search_client, True) == {str(A): 4, str(B): 0}


def test_ohne_schalter_keine_zahl(search_client):  # noqa: F811
    assert _suchen(search_client, False) == {str(A): None, str(B): None}
