"""
Duell der Woche in der API: das Feld ``duell`` in GET /api/v1/teams/meine (nur mit
Schalter, nie eine Summe) und PUT /api/v1/teams/meine/{id}/duell (ja nur mit Schalter
und geltendem Wortlaut, nein immer, fremde Mitgliedschaft 404).
"""

import uuid
from datetime import date
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import api.v1.teams as teams_module
from api.v1.teams import router as teams_router
from core.config import Settings
from domain.team_duell import DUELL_KENNUNG
from repositories.team_duell_repository import Duell, DuellWoche
from repositories.team_repository import Mitgliedschaft
from services.team_duell_service import TeamDuellService
from services.team_fortschritt_service import TeamFortschrittService
from services.team_service import TeamService
from tests.unit.services.test_team_duell_service import (
    AN,
    DUELLE_AUS,
    HEUTE,
    SAISON,
    VORIGE,
    Speicher,
    _team,
)

pytestmark = [pytest.mark.unit, pytest.mark.api]

PERSON = "fuchs-0"


def _speicher():
    return Speicher(_team("Fuchs", 6) + _team("Eule", 7))


def _client(speicher, settings=AN, saison=SAISON):
    team_repo = Mock()
    eigene = next(m for m in speicher.mitglieder if m.konto == PERSON)
    team_repo.meine.return_value = [
        Mitgliedschaft(
            id=eigene.id,
            team_name="Fuchs",
            team_motiv="vogel",
            saison=saison,
            nummer=1,
            eingetreten_am=date(2026, 12, 1),
        )
    ]
    team_repo.oeffentlich_lesen.return_value = None
    teams = TeamService(team_repo, settings, saison=lambda: SAISON)
    fortschritt = Mock(spec=TeamFortschrittService)

    async def keine(_):
        return {}

    fortschritt.staende = keine

    async def liste():
        return "klima", ["a0", "a1", "a2", "a3"]

    duell = TeamDuellService(
        speicher,
        settings=settings,
        liste=liste,
        heute=lambda: HEUTE,
        saison=lambda: SAISON,
        art9=lambda k: True,
    )
    app = FastAPI()
    app.include_router(teams_router, prefix="/api/v1/teams")
    app.dependency_overrides[teams_module._service] = lambda: teams
    app.dependency_overrides[teams_module._fortschritt] = lambda: fortschritt
    app.dependency_overrides[teams_module._duell_dienst] = lambda: duell
    return TestClient(app), eigene


def _duell(client):
    antwort = client.get("/api/v1/teams/meine", headers={"X-User": PERSON})
    assert antwort.status_code == 200
    return antwort.json()["teams"][0]["duell"]


def test_laufendes_duell_mit_wortlaut_und_balken():
    client, _ = _client(_speicher())
    duell = _duell(client)
    assert duell["eingewilligt"] is True
    assert duell["kennung"] == DUELL_KENNUNG
    assert "Fuchs" in duell["text"]
    assert duell["laufend"] == {
        "teilnahme": "duell",
        "partner": {
            "name": "Eule",
            "motiv": "vogel",
            "motiv_name": "Vogel",
            "klasse": "5–9",
        },
        "liste": 3,
        "beantwortet": 0,
        "thema_name": "Klima",
    }
    assert duell["ergebnis"] is None
    assert duell["wimpel"] == 0


def test_ergebnis_nur_werte_je_mitglied_keine_summe():
    s = _speicher()
    s.zeilen[("Fuchs", SAISON, VORIGE)] = DuellWoche("Fuchs", VORIGE, 6, 23, "Eule")
    s.zeilen[("Eule", SAISON, VORIGE)] = DuellWoche("Eule", VORIGE, 7, 13, "Fuchs")
    s.duelle_[(SAISON, VORIGE, "Eule")] = Duell(
        "Eule", "Fuchs", VORIGE, "klima", ("a0",), ()
    )
    client, _ = _client(s)
    ergebnis = _duell(client)["ergebnis"]
    assert ergebnis["eigener_wert"] == 4.0
    assert ergebnis["partner_wert"] == 2.0
    assert ergebnis["vorn"] == "wir"
    assert ergebnis["abstand"] == "deutlich"
    text = str(ergebnis)
    for summe in ("23", "13", "36"):
        assert summe not in text


def test_ohne_schalter_kein_duell():
    client, _ = _client(_speicher(), DUELLE_AUS)
    assert _duell(client) is None


def test_einwilligen_und_zuruecknehmen():
    s = _speicher()
    client, eigene = _client(s)
    pfad = f"/api/v1/teams/meine/{eigene.id}/duell"
    h = {"X-User": PERSON}
    assert (
        client.put(
            pfad, json={"teilnehmen": False, "wortlaut": ""}, headers=h
        ).status_code
        == 204
    )
    assert eigene.duell is False
    assert (
        client.put(
            pfad, json={"teilnehmen": True, "wortlaut": DUELL_KENNUNG}, headers=h
        ).status_code
        == 204
    )
    assert eigene.duell is True
    assert (
        client.put(
            pfad, json={"teilnehmen": True, "wortlaut": "team-duell-x"}, headers=h
        ).status_code
        == 422
    )


def test_ja_ohne_schalter_409_nein_geht():
    s = _speicher()
    client, eigene = _client(s, DUELLE_AUS)
    pfad = f"/api/v1/teams/meine/{eigene.id}/duell"
    h = {"X-User": PERSON}
    ja = {"teilnehmen": True, "wortlaut": DUELL_KENNUNG}
    assert client.put(pfad, json=ja, headers=h).status_code == 409
    nein = {"teilnehmen": False, "wortlaut": ""}
    assert client.put(pfad, json=nein, headers=h).status_code == 204


def test_fremde_mitgliedschaft_404_ohne_anmeldung_401():
    client, eigene = _client(_speicher())
    nein = {"teilnehmen": False, "wortlaut": ""}
    assert (
        client.put(
            f"/api/v1/teams/meine/{uuid.uuid4()}/duell",
            json=nein,
            headers={"X-User": PERSON},
        ).status_code
        == 404
    )
    assert (
        client.put(f"/api/v1/teams/meine/{eigene.id}/duell", json=nein).status_code
        == 401
    )


# --- Widerruf jederzeit (Jura 10.12.2026, Art. 7 Abs. 3 DSGVO) -------------------


def _team_json(client):
    antwort = client.get("/api/v1/teams/meine", headers={"X-User": PERSON})
    assert antwort.status_code == 200
    return antwort.json()["teams"][0]


def _zuruecknehmen_geht(client, eigene):
    pfad = f"/api/v1/teams/meine/{eigene.id}/duell"
    nein = {"teilnehmen": False, "wortlaut": DUELL_KENNUNG}
    assert client.put(pfad, json=nein, headers={"X-User": PERSON}).status_code == 204
    assert _team_json(client)["duell_ja_gespeichert"] is False


def test_gespeichertes_ja_bei_laufendem_duell():
    client, _ = _client(_speicher())
    team = _team_json(client)
    assert team["duell"] is not None
    assert team["duell_ja_gespeichert"] is True


def test_ohne_schalter_bleibt_das_ja_sichtbar_und_widerrufbar():
    client, eigene = _client(_speicher(), DUELLE_AUS)
    team = _team_json(client)
    assert team["duell"] is None
    assert team["duell_ja_gespeichert"] is True
    _zuruecknehmen_geht(client, eigene)


def test_nicht_ins_duell_bleibt_das_ja_sichtbar_und_widerrufbar():
    s = _speicher()
    s.aus = {"Fuchs"}
    client, eigene = _client(s)
    team = _team_json(client)
    assert team["duell"] is None
    assert team["duell_ja_gespeichert"] is True
    _zuruecknehmen_geht(client, eigene)


def test_team_anderer_saison_bleibt_das_ja_sichtbar_und_widerrufbar():
    s = _speicher()
    for m in s.mitglieder:
        if m.team == "Fuchs":
            m.saison = "Sommer 26"
    client, eigene = _client(s, saison="Sommer 26")
    team = _team_json(client)
    assert team["duell"] is None
    assert team["duell_ja_gespeichert"] is True
    _zuruecknehmen_geht(client, eigene)


def test_ohne_ja_kein_widerruf():
    s = _speicher()
    for m in s.mitglieder:
        m.duell = None
    client, _ = _client(s, DUELLE_AUS)
    assert _team_json(client)["duell_ja_gespeichert"] is False
