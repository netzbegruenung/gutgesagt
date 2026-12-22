"""
Rangliste miteinander (api/v1/miteinander.py): ohne Schalter 200 und nichts gerechnet,
Nein immer, keine Kennung in der Antwort.
"""

import uuid
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.miteinander import router
from core.config import Settings
from dependencies import get_settings
from domain.miteinander import (
    AKTUELL,
    SCHALTER,
    Freigabe,
    kleine_liste,
    team_liste,
)
from domain.rangliste import UnbekannterWortlaut
from repositories.miteinander_repository import NichtMoeglich
from services.miteinander_service import (
    Einladung,
    HerausforderungStand,
    Laufend,
    MiteinanderStand,
    NichtGefunden,
    TeamStand,
    miteinander_service_setzen,
)

pytestmark = pytest.mark.unit

URL = "/api/v1/rangliste/miteinander"
RUFE = "/api/v1/rangliste/herausforderungen"
KIM = {"X-User": "kim-1"}
TEAM = uuid.UUID("11111111-1111-4111-8111-111111111111")
RUF = uuid.UUID("22222222-2222-4222-8222-222222222222")
KLEIN = {"ja": True, "wortlaut": AKTUELL[Freigabe.KLEIN]}


@pytest.fixture
def dienst():
    dienst = Mock()
    dienst.stand = AsyncMock(return_value=MiteinanderStand(spielt_mit=False))
    dienst.antworten = AsyncMock()
    dienst.einladen = AsyncMock()
    dienst.beantworten = AsyncMock()
    miteinander_service_setzen(dienst)
    yield dienst
    miteinander_service_setzen(None)


def _client(an=True, **schalter) -> TestClient:
    werte = dict.fromkeys(SCHALTER.values(), an) | schalter
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/rangliste")
    app.dependency_overrides[get_settings] = lambda: Settings(
        **{f"{name}_aktiv": wert for name, wert in werte.items()}
    )
    return TestClient(app)


def test_ohne_schalter_200_und_nichts_gerechnet(dienst):
    antwort = _client(an=False).get(URL, headers=KIM)

    assert antwort.status_code == 200
    assert antwort.json() == {
        "aktiv": False,
        "spielt_mit": False,
        "klein": None,
        "teams": [],
        "herausforderung": None,
    }
    dienst.stand.assert_not_called()


def test_standard_ist_aus(monkeypatch):
    for name in SCHALTER.values():
        monkeypatch.delenv(f"SEMANTIC_SEARCH_{name.upper()}_AKTIV", raising=False)
        assert getattr(Settings(_env_file=None), f"{name}_aktiv") is False


@pytest.mark.parametrize("art", list(Freigabe))
def test_je_teil_ein_schalter(dienst, art):
    dienst.stand.return_value = MiteinanderStand(spielt_mit=True)
    client = _client(an=False, **{SCHALTER[art]: True})

    stand = client.get(URL, headers=KIM).json()

    dienst.stand.assert_awaited_once_with("kim-1", [art])
    assert stand["aktiv"] is True
    assert (stand["klein"] is not None) == (art is Freigabe.KLEIN)
    assert (stand["herausforderung"] is not None) == (art is Freigabe.HERAUSFORDERUNG)
    for andere in Freigabe:
        koerper = {"ja": True, "wortlaut": AKTUELL[andere]}
        status = client.put(
            f"{URL}/{andere.value}", json=koerper, headers=KIM
        ).status_code
        assert status == (204 if andere is art else 409)
    ruf = client.post(RUFE, json={"adresse": "a1"}, headers=KIM)
    assert ruf.status_code == (204 if art is Freigabe.HERAUSFORDERUNG else 409)


def test_ohne_anmeldung_401(dienst):
    assert _client().get(URL).status_code == 401


def test_stand_ohne_eine_kennung(dienst):
    punkte = {"kim-1": 45, "geheim-2": 55, "geheim-3": 5}
    namen = {
        "kim-1": "Stille Eule 3",
        "geheim-2": "Kühne Otter 7",
        "geheim-3": "Wache Ente 11",
    }
    dienst.stand.return_value = MiteinanderStand(
        spielt_mit=True,
        klein_ja=True,
        klein_moeglich=True,
        klein=kleine_liste(punkte, namen, "kim-1", punkte),
        teams=[TeamStand(TEAM, "BDK", True, team_liste(punkte, namen, "kim-1"))],
        herausforderung_ja=True,
        herausforderung=HerausforderungStand(
            einladungen=[Einladung(RUF, "Kühne Otter 7", "energie-heizen")],
            laufend=[Laufend("Kühne Otter 7", "energie-heizen", 1, 2)],
            eingeladen=["Kühne Otter 7"],
            kandidaten=[("adresse", "Kühne Otter 7")],
        ),
    )

    antwort = _client().get(URL, headers=KIM)

    assert "geheim-2" not in antwort.text and "kim-1" not in antwort.text
    stand = antwort.json()
    assert (stand["klein"]["abstand"], stand["klein"]["naechster_platz"]) == (10, 1)
    assert stand["klein"]["frage"]["wortlaut"] == AKTUELL[Freigabe.KLEIN]
    assert stand["teams"][0]["ziel"] == 15
    ruf = stand["herausforderung"]
    assert ruf["einladungen"][0]["thema"]["schluessel"] == "energie-heizen"
    assert ruf["einladungen"][0]["thema"]["name"] != "energie-heizen"
    assert ruf["laufend"][0]["gegenueber"] == 2
    assert ruf["ziel"] == 3


def test_ja_ohne_schalter_409_nein_immer(dienst):
    client = _client(an=False)

    assert client.put(f"{URL}/klein", json=KLEIN, headers=KIM).status_code == 409
    nein = {**KLEIN, "ja": False}
    assert client.put(f"{URL}/klein", json=nein, headers=KIM).status_code == 204
    dienst.antworten.assert_called_once_with(
        "kim-1", Freigabe.KLEIN, False, AKTUELL[Freigabe.KLEIN], None
    )


@pytest.mark.parametrize(
    "fehler, status",
    [(UnbekannterWortlaut("x"), 422), (NichtGefunden(), 404), (RuntimeError(), 500)],
)
def test_fehler_beim_antworten(dienst, fehler, status):
    dienst.antworten.side_effect = fehler

    antwort = _client().put(f"{URL}/klein", json=KLEIN, headers=KIM)

    assert antwort.status_code == status


def test_unbekannte_art_422(dienst):
    assert _client().put(f"{URL}/alles", json=KLEIN, headers=KIM).status_code == 422


def test_herausfordern_nur_mit_schalter(dienst):
    aus, an = _client(an=False), _client()
    koerper = {"adresse": "a1"}

    assert aus.post(RUFE, json=koerper, headers=KIM).status_code == 409
    assert aus.post(f"{RUFE}/{RUF}/annehmen", headers=KIM).status_code == 409
    assert an.post(RUFE, json=koerper, headers=KIM).status_code == 204
    assert an.post(f"{RUFE}/{RUF}/annehmen", headers=KIM).status_code == 204
    assert an.post(f"{RUFE}/{RUF}/ablehnen", headers=KIM).status_code == 204
    dienst.einladen.assert_awaited_once_with("kim-1", "a1")
    assert [a.args for a in dienst.beantworten.await_args_list] == [
        ("kim-1", RUF, True),
        ("kim-1", RUF, False),
    ]


@pytest.mark.parametrize(
    "fehler, status", [(NichtGefunden(), 404), (NichtMoeglich(), 409)]
)
def test_einladen_abgelehnt(dienst, fehler, status):
    dienst.einladen.side_effect = fehler

    antwort = _client().post(RUFE, json={"adresse": "a1"}, headers=KIM)

    assert antwort.status_code == status
