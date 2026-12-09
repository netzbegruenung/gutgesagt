"""
GET /api/v1/nachbarn/aussage/{id} und /beitrag/{id} (Netz, Schalter detail_netz).

Aus: 200 mit aktiv false (die Seiten fragen automatisch, CODING_STANDARDS.md "Endpoints").
Die Zahl "gesucht" nur mit detail_netz_gesucht und dem Not-Aus null_treffer_anzahl.
"""

import uuid
from unittest.mock import AsyncMock, Mock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import nachbarn as modul
from api.v1.nachbarn import gerundet, router
from domain.themen import NACH_SCHLUESSEL
from services.nachbarn_service import (
    AEHNLICH,
    ANTWORT,
    THEMA,
    AntwortMitNutzung,
    AussageNetz,
    Nachbar,
)

URL = "/api/v1/nachbarn"
A = uuid.UUID("00000000-0000-4000-8000-0000000000a1")
A2 = uuid.UUID("00000000-0000-4000-8000-0000000000a2")
K1 = uuid.UUID("00000000-0000-4000-8000-0000000000b1")
THEMA_1 = next(iter(NACH_SCHLUESSEL))

pytestmark = pytest.mark.unit


def _netz():
    return AussageNetz(
        id=A,
        text="Die Waermepumpe ist teuer.",
        themen=[THEMA_1, "gibt-es-nicht"],
        antworten=[
            AntwortMitNutzung(id=K1, content_type="commentary", titel="T", nutzung=4)
        ],
        nachbarn=[
            Nachbar(id=K1, art="commentary", text="T", kante=ANTWORT),
            Nachbar(id=A2, art="aussage", text="Strom", kante=AEHNLICH, motiv="m.svg"),
            Nachbar(id=A2, art="aussage", text="Strom", kante=THEMA, thema=THEMA_1),
        ],
    )


def _client(
    an=True, gesucht_an=False, notaus=True, netz=None, beitrag=None, gesucht=None
):
    app = FastAPI()
    app.include_router(router, prefix=URL)
    service = Mock()
    service.aussage = AsyncMock(return_value=netz)
    service.beitrag = AsyncMock(return_value=beitrag)
    sot = Mock()
    sot.schon_gesucht = AsyncMock(return_value=gesucht)
    schalter = {"detail_netz": an, "detail_netz_gesucht": gesucht_an}
    patcher = patch.multiple(
        modul,
        get_nachbarn_service=Mock(return_value=service),
        schalter_wirksam=Mock(side_effect=lambda name: schalter[name]),
        notaus_wirksam=Mock(return_value=notaus),
        get_suchen_ohne_treffer_service=Mock(return_value=sot),
        get_statement_service=Mock(),
    )
    return patcher, TestClient(app), service


@pytest.mark.parametrize("pfad", [f"/aussage/{A}", f"/beitrag/{K1}"])
def test_aus_heisst_200_ohne_daten(pfad):
    patcher, client, service = _client(an=False)
    with patcher:
        antwort = client.get(URL + pfad)
    assert antwort.status_code == 200
    assert antwort.json()["aktiv"] is False
    assert antwort.json()["nachbarn"] == []
    service.aussage.assert_not_awaited()
    service.beitrag.assert_not_awaited()


@pytest.mark.parametrize("pfad", [f"/aussage/{A}", f"/beitrag/{K1}"])
def test_nicht_sichtbar_404(pfad):
    patcher, client, _ = _client(netz=None, beitrag=None)
    with patcher:
        assert client.get(URL + pfad).status_code == 404


def test_aussage_mit_themen_antworten_und_nachbarn():
    patcher, client, _ = _client(netz=_netz())
    with patcher:
        daten = client.get(f"{URL}/aussage/{A}").json()
    assert daten["aktiv"] is True
    assert daten["aussage"]["text"] == "Die Waermepumpe ist teuer."
    # Unbekannte Themen fallen weg, bekannte kommen mit Name und Motiv
    assert [t["schluessel"] for t in daten["aussage"]["themen"]] == [THEMA_1]
    assert daten["aussage"]["themen"][0]["motiv"]
    assert daten["antworten"] == [
        {"id": str(K1), "content_type": "commentary", "titel": "T", "nutzung": 4}
    ]
    assert [n["kante"] for n in daten["nachbarn"]] == [ANTWORT, AEHNLICH, THEMA]
    assert daten["nachbarn"][2]["thema"]["schluessel"] == THEMA_1
    assert daten["gesucht"] is None


def test_gesucht_nur_mit_eigenem_schalter():
    patcher, client, _ = _client(netz=_netz(), gesucht_an=False, gesucht=7)
    with patcher:
        assert client.get(f"{URL}/aussage/{A}").json()["gesucht"] is None


def test_gesucht_nicht_bei_notaus():
    patcher, client, _ = _client(netz=_netz(), gesucht_an=True, notaus=False, gesucht=7)
    with patcher:
        assert client.get(f"{URL}/aussage/{A}").json()["gesucht"] is None


def test_gesucht_gerundet():
    patcher, client, _ = _client(netz=_netz(), gesucht_an=True, gesucht=34)
    with patcher:
        assert client.get(f"{URL}/aussage/{A}").json()["gesucht"] == 30


@pytest.mark.parametrize(
    "roh, erwartet",
    [(None, None), (3, 3), (9, 9), (10, 10), (14, 10), (15, 20), (25, 30), (96, 100)],
)
def test_rundung(roh, erwartet):
    assert gerundet(roh) == erwartet


def test_beitrag_nachbarn():
    patcher, client, _ = _client(
        beitrag=[
            Nachbar(id=A, art="aussage", text="Aussage", kante=ANTWORT, motiv="m.svg")
        ]
    )
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}").json()
    assert daten["nachbarn"] == [
        {
            "id": str(A),
            "art": "aussage",
            "text": "Aussage",
            "kante": ANTWORT,
            "motiv": "m.svg",
            "thema": None,
        }
    ]


def test_fehler_500_ohne_details():
    patcher, client, service = _client()
    service.aussage.side_effect = RuntimeError("geheim")
    with patcher:
        antwort = client.get(f"{URL}/aussage/{A}")
    assert antwort.status_code == 500
    assert "geheim" not in antwort.text


# nachbarn_ergaenzen: Zahl der Nachbarn an den Treffern der Suche


def _beitrag(id_):
    from datetime import datetime, timezone

    from domain.models.content_status import ContentStatus
    from domain.models.content_type import ContentType
    from dtos.beitrag import KommentarResponse

    return KommentarResponse(
        id=id_,
        content_type=ContentType.COMMENTARY,
        title="T",
        created=datetime.now(timezone.utc),
        status=ContentStatus.VISIBLE,
    )


@pytest.mark.asyncio
async def test_ergaenzen_nur_mit_schalter():
    service = Mock()
    service.anzahl_je_beitrag = AsyncMock(return_value={K1: 3})
    beitraege = [_beitrag(K1), _beitrag(A)]
    with patch.multiple(
        modul,
        get_nachbarn_service=Mock(return_value=service),
        schalter_wirksam=Mock(return_value=False),
    ):
        await modul.nachbarn_ergaenzen(beitraege)
    assert [b.nachbarn_anzahl for b in beitraege] == [None, None]
    service.anzahl_je_beitrag.assert_not_awaited()

    with patch.multiple(
        modul,
        get_nachbarn_service=Mock(return_value=service),
        schalter_wirksam=Mock(return_value=True),
    ):
        await modul.nachbarn_ergaenzen(beitraege)
    assert [b.nachbarn_anzahl for b in beitraege] == [3, 0]
    service.anzahl_je_beitrag.assert_awaited_once_with([K1, A])


@pytest.mark.asyncio
async def test_ergaenzen_fehler_laesst_none():
    service = Mock()
    service.anzahl_je_beitrag = AsyncMock(side_effect=RuntimeError("qdrant"))
    beitraege = [_beitrag(K1)]
    with patch.multiple(
        modul,
        get_nachbarn_service=Mock(return_value=service),
        schalter_wirksam=Mock(return_value=True),
    ):
        await modul.nachbarn_ergaenzen(beitraege)
    assert beitraege[0].nachbarn_anzahl is None
