"""
Punkteflug in den Antworten der Punkte-Aktionen (Schalter ``punkteflug``, #564): Haeppchen
und Stimme tragen ``punkteflug`` mit Punkten dazu und Level vorher/nachher, wenn der
Schalter wirkt; sonst null. Eine Stimme, die es schon gab, rechnet nichts.
"""

import uuid
from functools import partial
from unittest.mock import AsyncMock, MagicMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import haeppchen as haeppchen_modul
from api.v1.voting import router as voting_router
from core.config import Settings
from dependencies import (
    get_beitrag_laden,
    get_punkteflug_messer,
    get_voting_service,
    require_art9_einwilligung,
)
from domain.models.vote import VoteResponse
from domain.punkte import Punktestand
from services.beitrag_laden import beitrag_laden
from services.haeppchen_punkte_service import Haeppchenstand
from services.punkteflug_service import PunkteflugMesser

pytestmark = [pytest.mark.unit, pytest.mark.api]

KIM = {"X-User": "kim"}
BEITRAG = uuid.uuid4()
EINSTELLUNGEN = Settings(punkteflug_level_schwellen="30,80")


def _messer(*gesamt, wirksam=True):
    punkte = Mock()
    punkte.punkte = AsyncMock(
        side_effect=[Punktestand(tun=0, quests=0, wirkung=g) for g in gesamt]
    )
    return (
        PunkteflugMesser(lambda: punkte, EINSTELLUNGEN, wirksam=lambda: wirksam),
        punkte,
    )


# --- Haeppchen ------------------------------------------------------------------------


def _haeppchen_client(messer):
    dienst = Mock()
    dienst.wirksam.return_value = True
    dienst.punkte_fuer.side_effect = lambda beste: 15 if beste else 5
    dienst.erledigt = AsyncMock(
        return_value=Haeppchenstand(sammelt=True, punkte_dazu=15, punkte_woche=15)
    )
    app = FastAPI()
    app.include_router(haeppchen_modul.router, prefix="/api/v1/haeppchen")
    app.dependency_overrides[haeppchen_modul._punkte_service] = lambda: dienst
    app.dependency_overrides[require_art9_einwilligung] = lambda: None
    app.dependency_overrides[get_punkteflug_messer] = lambda: messer
    return TestClient(app)


def _ueben(client):
    return client.post(
        "/api/v1/haeppchen/geuebt",
        json={"woche": "2026-12-07", "art": "antworten", "beste": True},
        headers=KIM,
    )


def test_haeppchen_traegt_flug_mit_level_up():
    messer, punkte = _messer(35)
    daten = _ueben(_haeppchen_client(messer)).json()
    assert daten["punkte_dazu"] == 15
    assert daten["punkteflug"] == {
        "punkte_dazu": 15,
        "level_vorher": 1,
        "level": 2,
        "level_punkte": 5,
        "level_spanne": 50,
    }
    # Die Gutschrift ist bekannt: ein Abruf genuegt
    assert punkte.punkte.await_count == 1


def test_haeppchen_ohne_schalter_kein_flug():
    messer, punkte = _messer(wirksam=False)
    assert _ueben(_haeppchen_client(messer)).json()["punkteflug"] is None
    punkte.punkte.assert_not_called()


# --- Stimme ---------------------------------------------------------------------------


def _stimmen_client(messer, vorher_stimme=None, autorin="andere"):
    repository = MagicMock()
    repository.get = AsyncMock(return_value=MagicMock(original_author=autorin))
    dienst = MagicMock()
    dienst.get_user_vote.return_value = vorher_stimme
    for methode in ("set_like", "set_dislike"):
        getattr(dienst, methode).return_value = VoteResponse(
            content_id=BEITRAG, vote_type=methode[4:], message="ok"
        )
    app = FastAPI()
    app.include_router(voting_router, prefix="/api/v1/voting")
    app.dependency_overrides[get_beitrag_laden] = lambda: partial(
        beitrag_laden, repository=repository
    )
    app.dependency_overrides[get_voting_service] = lambda: dienst
    app.dependency_overrides[require_art9_einwilligung] = lambda: None
    app.dependency_overrides[get_punkteflug_messer] = lambda: messer
    return TestClient(app)


@pytest.mark.parametrize("art", ["like", "dislike"])
def test_neue_stimme_traegt_flug(art):
    messer, punkte = _messer(10, 11)
    antwort = _stimmen_client(messer).put(
        f"/api/v1/voting/content/{BEITRAG}/{art}", headers=KIM
    )
    assert antwort.status_code == 200
    assert antwort.json()["punkteflug"] == {
        "punkte_dazu": 1,
        "level_vorher": 1,
        "level": 1,
        "level_punkte": 11,
        "level_spanne": 30,
    }
    assert punkte.punkte.await_count == 2


def test_dieselbe_stimme_noch_einmal_rechnet_nichts():
    messer, punkte = _messer()
    antwort = _stimmen_client(messer, vorher_stimme="like").put(
        f"/api/v1/voting/content/{BEITRAG}/like", headers=KIM
    )
    assert antwort.status_code == 200
    assert antwort.json()["punkteflug"] is None
    punkte.punkte.assert_not_called()


def test_stimme_ohne_schalter_kein_flug():
    messer, punkte = _messer(wirksam=False)
    antwort = _stimmen_client(messer).put(
        f"/api/v1/voting/content/{BEITRAG}/like", headers=KIM
    )
    assert antwort.json()["punkteflug"] is None
    punkte.punkte.assert_not_called()


def test_stimme_zum_eigenen_beitrag_rechnet_nichts():
    # Bringt keine Punkte (ADR 0004): kein Abruf, kein Flug
    messer, punkte = _messer()
    antwort = _stimmen_client(messer, autorin="kim").put(
        f"/api/v1/voting/content/{BEITRAG}/like", headers=KIM
    )
    assert antwort.status_code == 200
    assert antwort.json()["punkteflug"] is None
    punkte.punkte.assert_not_called()


def test_fehler_beim_rechnen_kostet_die_stimme_nichts():
    messer, _ = _messer(10)
    # Zweiter Abruf scheitert (side_effect erschoepft)
    antwort = _stimmen_client(messer).put(
        f"/api/v1/voting/content/{BEITRAG}/like", headers=KIM
    )
    assert antwort.status_code == 200
    assert antwort.json()["punkteflug"] is None
