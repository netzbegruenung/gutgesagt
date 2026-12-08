"""
Team-Fortschritt (#784) und Team-Quests (#792) in GET /api/v1/teams/meine: je eigenem
Team die Wirkung der letzten abgeschlossenen Woche (nur gerundete Texte) und die Quest.
Schalter aus: Felder null. Die Antwort traegt nie eine genaue Zahl des Zaehlers.
"""

import asyncio
import uuid
from datetime import date, datetime, timezone
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import api.v1.teams as teams_module
from api.v1.teams import router as teams_router
from core.config import Settings
from repositories.team_fortschritt_repository import Quest
from repositories.team_repository import Mitgliedschaft
from services.punkte_service import PunkteService
from services.team_fortschritt_service import (
    TeamFortschrittService,
    TeamQuestStand,
    TeamStand,
    TeamWirkung,
)
from services.team_service import TeamService
from tests.unit.services.test_team_fortschritt_service import (
    HEUTE,
    LAUFENDE,
    TEAM,
    VORIGE,
    Speicher,
    _team,
)

pytestmark = [pytest.mark.unit, pytest.mark.api]

AN = Settings(teams_aktiv=True, team_quests_aktiv=True)
NUR_TEAMS = Settings(teams_aktiv=True)
PERSON = f"{TEAM[0]}-0"


def _mitgliedschaft(name=TEAM[0], saison=TEAM[1]):
    return Mitgliedschaft(
        id=uuid.uuid4(),
        team_name=name,
        team_motiv="vogel",
        saison=saison,
        nummer=3,
        eingetreten_am=date(2026, 11, 1),
    )


def _client(speicher, settings=AN, meine=None):
    team_repo = Mock()
    team_repo.meine.return_value = meine or [_mitgliedschaft()]
    team_repo.oeffentlich_lesen.return_value = None
    teams = TeamService(team_repo, settings, saison=lambda: "2026")

    async def bedarf():
        return ("energie-heizen", 40)

    fortschritt = TeamFortschrittService(
        speicher,
        settings,
        art9=lambda k: True,
        bedarf=bedarf,
        heute=lambda: HEUTE,
        saison=lambda: "2026",
    )
    app = FastAPI()
    app.include_router(teams_router, prefix="/api/v1/teams")
    app.dependency_overrides[teams_module._service] = lambda: teams
    app.dependency_overrides[teams_module._fortschritt] = lambda: fortschritt
    return TestClient(app)


def _team_json(client):
    antwort = client.get("/api/v1/teams/meine", headers={"X-User": PERSON})
    assert antwort.status_code == 200
    return antwort.json()["teams"][0]


def test_wirkung_der_abgeschlossenen_woche_gerundet():
    speicher = Speicher(_team(7))
    speicher.zaehler[(TEAM, VORIGE)] = {
        "beitraege": 27,
        "bewertungen": 4,
        "gepostet": 41,
    }
    speicher.zaehler[(TEAM, LAUFENDE)] = {"beitraege": 99}

    team = _team_json(_client(speicher))

    assert team["wirkung"] == {
        "woche": VORIGE.isoformat(),
        "waechst_noch": False,
        "beitraege": "rund 25",
        "bewertungen": "weniger als 10",
        "gepostet": "rund 40",
        # Nur mit Schalter team_stand
        "alle_unter_zehn": None,
        # Haeppchen nur mit Schalter haeppchen_punkte
        "haeppchen": None,
    }
    assert team["haeppchen_ziel"] is None
    # Keine genaue Zahl und nichts aus der laufenden Woche in der Antwort
    text = str(team["wirkung"]) + str(team["quest"])
    for genau in ("27", "41", "72", "99"):
        assert genau not in text


def test_quest_mit_ziel_ohne_stand():
    speicher = Speicher(_team(7))

    quest = _team_json(_client(speicher))["quest"]

    assert quest == {
        "woche": LAUFENDE.isoformat(),
        "ziel": 3,
        "thema": "energie-heizen",
        "thema_name": "Energie und Heizen",
        "thema_motiv": "themen/energie-heizen.svg",
        "vorige_geschafft": False,
        "vorige_thema_name": None,
    }


def test_vorige_quest_geschafft():
    speicher = Speicher(_team(7))
    speicher.quest_zeilen[(TEAM, VORIGE)] = Quest(*TEAM, VORIGE, "klima", 3)
    speicher.zaehler[(TEAM, VORIGE)] = {"gepostet": 3}

    quest = _team_json(_client(speicher))["quest"]

    assert quest["vorige_geschafft"] is True
    assert quest["vorige_thema_name"] == "Klima"


def test_unter_fuenf_waechst_noch():
    team = _team_json(_client(Speicher(_team(4))))

    assert team["wirkung"]["waechst_noch"] is True
    assert team["wirkung"]["beitraege"] is None
    assert team["quest"] is None


def test_fehler_im_fortschritt_laesst_die_teams_stehen():
    speicher = Mock()
    speicher.eigene_teams.side_effect = RuntimeError("weg")

    team = _team_json(_client(speicher))

    assert team["team_name"] == TEAM[0]
    assert team["wirkung"] is None


def test_team_ohne_deckende_einwilligung_ohne_wirkung():
    # Mitgliedschaft in einem Team, fuer das der Dienst nichts liefert
    speicher = Speicher(_team(7))
    andere = _mitgliedschaft("Anderes Team")

    antwort = _client(speicher, meine=[_mitgliedschaft(), andere]).get(
        "/api/v1/teams/meine", headers={"X-User": PERSON}
    )

    teams = {t["team_name"]: t for t in antwort.json()["teams"]}
    assert teams["Anderes Team"]["wirkung"] is None
    assert teams[TEAM[0]]["wirkung"] is not None


# Einwilligung zu spielgefuehl-2026-11-28 vor dem Beitrag vom 17.11.
EINWILLIGUNG_28 = datetime(2026, 11, 1, tzinfo=timezone.utc)


class TestQuestPunkte:
    """Quest-Punkte fliessen in die Stufe Quests des Punktestands (ADR 0004)."""

    def _punkte(self, quest_tage, eingewilligt=True, seit=EINWILLIGUNG_28):
        beitrag = Mock(
            id="b-1", created=datetime(2026, 11, 17, 12, tzinfo=timezone.utc)
        )
        nutzung = Mock()
        nutzung.get_nutzung_entdoppelt_batch.return_value = {}
        stimmen = Mock()
        stimmen.zustimmungen.return_value = 0
        stimmen.einwuerfe_ausformuliert_je_tag.return_value = {}
        stimmen.bewertungen_je_tag.return_value = {}
        dienst = PunkteService(
            AsyncMock(return_value=[beitrag]),
            nutzung,
            stimmen,
            Settings(punkte_quest=4, punkte_deckel_quests_je_tag=8, punkte_beitrag=0),
            jetzt=lambda: datetime(2026, 11, 25, 12, tzinfo=timezone.utc),
            eingewilligt=lambda k: eingewilligt,
            quest_tage=quest_tage,
            quest_einwilligung_seit=lambda k: seit,
        )
        return asyncio.run(dienst.punkte("konto"))

    def test_erreichte_quest_bringt_quest_punkte(self):
        gefragt = []

        def quest_tage(konto, beitraege):
            gefragt.append((konto, beitraege))
            return {LAUFENDE: 1}

        stand = self._punkte(quest_tage)

        assert stand.quests == 4
        konto, beitraege = gefragt[0]
        assert konto == "konto"
        assert beitraege == [datetime(2026, 11, 17, 12, tzinfo=timezone.utc)]

    def test_ohne_punkte_einwilligung_keine(self):
        quest_tage = Mock(return_value={LAUFENDE: 1})

        stand = self._punkte(quest_tage, eingewilligt=False)

        assert not stand.sammelt
        quest_tage.assert_not_called()

    def test_fehler_bei_den_quests_laesst_die_uebrigen_punkte(self):
        stand = self._punkte(Mock(side_effect=RuntimeError("weg")))

        assert stand.sammelt
        assert stand.quests == 0

    def test_ohne_einwilligung_zu_minus_28_keine_quest_punkte(self):
        """Juristische Vorgabe vom 27.11.: Quest-Punkte nur mit spielgefuehl-2026-11-28."""
        quest_tage = Mock(return_value={LAUFENDE: 1})

        stand = self._punkte(quest_tage, seit=None)

        assert stand.sammelt
        assert stand.quests == 0
        assert stand.vollstaendig is True
        quest_tage.assert_not_called()

    def test_keine_rueckwirkende_gutschrift(self):
        """Der Beitrag vom 17.11. liegt vor der Einwilligung: Seine Woche zaehlt nicht."""
        speicher = Speicher(_team(5))
        speicher.mitglieder[0].konto = "konto"
        speicher.quest_zeilen[(TEAM, VORIGE)] = Quest(*TEAM, VORIGE, "klima", 3)
        speicher.zaehler[(TEAM, VORIGE)] = {"beitraege": 3}
        fortschritt = TeamFortschrittService(
            speicher, AN, heute=lambda: HEUTE, saison=lambda: "2026"
        )
        nach_dem_beitrag = datetime(2026, 11, 18, 9, tzinfo=timezone.utc)

        stand = self._punkte(fortschritt.quest_tage, seit=nach_dem_beitrag)

        assert stand.quests == 0

    def test_einwilligung_kurz_vor_dem_beitrag_zaehlt(self):
        gefragt = []

        def quest_tage(konto, beitraege):
            gefragt.append(beitraege)
            return {LAUFENDE: 1}

        stand = self._punkte(
            quest_tage, seit=datetime(2026, 11, 17, 11, tzinfo=timezone.utc)
        )

        assert stand.quests == 4
        assert gefragt == [[datetime(2026, 11, 17, 12, tzinfo=timezone.utc)]]

    def test_quests_aus_liest_die_einwilligung_nicht(self):
        seit = Mock(return_value=EINWILLIGUNG_28)
        quest_tage = Mock(return_value={LAUFENDE: 1})
        dienst = PunkteService(
            AsyncMock(return_value=[]),
            Mock(**{"get_nutzung_entdoppelt_batch.return_value": {}}),
            Mock(
                **{
                    "zustimmungen.return_value": 0,
                    "einwuerfe_ausformuliert_je_tag.return_value": {},
                    "bewertungen_je_tag.return_value": {},
                }
            ),
            Settings(punkte_quest=4),
            eingewilligt=lambda k: True,
            quest_tage=quest_tage,
            quest_einwilligung_seit=seit,
            quests_wirksam=lambda: False,
        )

        stand = asyncio.run(dienst.punkte("konto"))

        assert stand.quests == 0
        assert stand.vollstaendig is True
        seit.assert_not_called()
        quest_tage.assert_not_called()

    def test_mit_echtem_dienst(self):
        speicher = Speicher(_team(5))
        speicher.mitglieder[0].konto = "konto"
        speicher.quest_zeilen[(TEAM, VORIGE)] = Quest(*TEAM, VORIGE, "klima", 3)
        speicher.zaehler[(TEAM, VORIGE)] = {"beitraege": 3}
        fortschritt = TeamFortschrittService(
            speicher, AN, heute=lambda: HEUTE, saison=lambda: "2026"
        )

        assert self._punkte(fortschritt.quest_tage).quests == 4


def test_staende_als_datenklassen():
    # Die Antwort baut aus den Feldern der Datenklasse; neue Felder brauchen das Modell.
    stand = TeamStand(
        TeamWirkung(VORIGE, False, "rund 10", "weniger als 10", "weniger als 10"),
        TeamQuestStand(Quest(*TEAM, LAUFENDE, None, 3), False),
    )
    assert (
        teams_module.TeamWirkungResponse(**vars(stand.wirkung)).beitraege == "rund 10"
    )
    assert teams_module._quest_response(stand).thema is None


# --- Team-Stand (Schalter team_stand, Jura-Linie 08.12.2026) -------------------------

STAND_AN = Settings(teams_aktiv=True, team_quests_aktiv=True, team_stand_aktiv=True)


@pytest.mark.parametrize(
    "zaehler, erwartet",
    [
        # Kleines Team: alle drei unter 10, auch bei null (ux-offen "Kleines Team")
        ({"beitraege": 3, "bewertungen": 0, "gepostet": 0}, True),
        ({}, True),
        ({"beitraege": 9, "bewertungen": 9, "gepostet": 9}, True),
        # Eine Art ab 10: die drei Zeilen bleiben
        ({"beitraege": 10, "bewertungen": 0, "gepostet": 0}, False),
        ({"beitraege": 0, "bewertungen": 0, "gepostet": 12}, False),
    ],
)
def test_alle_unter_zehn_mit_team_stand(zaehler, erwartet):
    speicher = Speicher(_team(7))
    speicher.zaehler[(TEAM, VORIGE)] = zaehler

    wirkung = _team_json(_client(speicher, settings=STAND_AN))["wirkung"]

    assert wirkung["alle_unter_zehn"] is erwartet
    # Die drei Texte bleiben gerundet daneben stehen, keine genaue Zahl
    assert wirkung["beitraege"] in ("weniger als 10", "rund 10")


def test_alle_unter_zehn_ohne_schalter_nicht_gesetzt():
    speicher = Speicher(_team(7))

    assert _team_json(_client(speicher))["wirkung"]["alle_unter_zehn"] is None


def test_alle_unter_zehn_nicht_unter_der_schwelle():
    """Unter 5 Mitgliedern mit Einwilligung gibt es keine Zahl und keinen Satz."""
    speicher = Speicher(_team(4))

    wirkung = _team_json(_client(speicher, settings=STAND_AN))["wirkung"]

    assert wirkung["waechst_noch"] is True
    assert wirkung["alle_unter_zehn"] is None


HAEPPCHEN_AN = Settings(
    teams_aktiv=True,
    team_quests_aktiv=True,
    haeppchen_aktiv=True,
    haeppchen_punkte_aktiv=True,
    spielgefuehl_buehne_aktiv=True,
)


def test_haeppchen_eigenes_wochenziel_neben_der_quest():
    """#936: "🎯 N Haeppchen" neben der Team-Quest, die unveraendert bleibt."""
    speicher = Speicher(_team(7))
    speicher.zaehler[(TEAM, VORIGE)] = {
        "beitraege": 1,
        "bewertungen": 0,
        "gepostet": 0,
        "haeppchen": 4,
    }

    team = _team_json(_client(speicher, settings=HAEPPCHEN_AN))

    assert team["wirkung"]["haeppchen"] == "weniger als 10"
    # 7 Mitglieder: auf 10 abgerundet 0, also das Mindestziel 3; die vorige Woche hat 4
    assert team["haeppchen_ziel"] == {"ziel": 3, "vorige_geschafft": True}
    # Die Quest zaehlt Haeppchen nicht mit
    assert team["quest"]["ziel"] == 3


def test_haeppchen_wochenziel_aus_gerundeter_groesse():
    """23 und 29 Mitglieder geben dasselbe Ziel: kein Signal fuer einzelne Wechsel."""
    for n in (23, 29):
        speicher = Speicher(_team(n))
        speicher.zaehler[(TEAM, VORIGE)] = {"beitraege": 1, "haeppchen": 9}
        team = _team_json(_client(speicher, settings=HAEPPCHEN_AN))
        assert team["haeppchen_ziel"] == {"ziel": 10, "vorige_geschafft": False}


def test_haeppchen_wochenziel_nur_mit_spielgefuehl_modell():
    """Wie POST /geuebt: ohne spielgefuehl_buehne zaehlt nichts, also kein Ziel."""
    speicher = Speicher(_team(7))
    ohne_buehne = Settings(
        teams_aktiv=True, haeppchen_aktiv=True, haeppchen_punkte_aktiv=True
    )

    team = _team_json(_client(speicher, settings=ohne_buehne))

    assert team["haeppchen_ziel"] is None
    assert team["wirkung"]["haeppchen"] is None


def test_haeppchen_zaehlen_nicht_fuer_die_quest():
    """Viele Haeppchen und keine Beitraege: die Team-Quest der Vorwoche ist nicht geschafft."""
    from domain.team_fortschritt import Wochenzaehlung

    assert Wochenzaehlung(haeppchen=50).gesamt == 0


def test_haeppchen_wochenziel_nicht_unter_der_schwelle():
    speicher = Speicher(_team(4))

    team = _team_json(_client(speicher, settings=HAEPPCHEN_AN))

    assert team["wirkung"]["waechst_noch"] is True
    assert team["haeppchen_ziel"] is None


# --- Team-Stand und Haeppchen zusammen ----------------------------------------------

STAND_UND_HAEPPCHEN = Settings(
    teams_aktiv=True,
    team_quests_aktiv=True,
    team_stand_aktiv=True,
    haeppchen_aktiv=True,
    haeppchen_punkte_aktiv=True,
    spielgefuehl_buehne_aktiv=True,
)


@pytest.mark.parametrize(
    "haeppchen, erwartet",
    [
        # Alle vier unter 10: ein Satz, die Haeppchen-Zeile steht daneben
        (4, True),
        (0, True),
        # Haeppchen ab 10: die Zeilen bleiben, sonst verschwaende "rund 10" hinter dem Satz
        (10, False),
    ],
)
def test_alle_unter_zehn_prueft_haeppchen_mit(haeppchen, erwartet):
    speicher = Speicher(_team(7))
    speicher.zaehler[(TEAM, VORIGE)] = {
        "beitraege": 3,
        "bewertungen": 0,
        "gepostet": 0,
        "haeppchen": haeppchen,
    }

    wirkung = _team_json(_client(speicher, settings=STAND_UND_HAEPPCHEN))["wirkung"]

    assert wirkung["alle_unter_zehn"] is erwartet
    assert wirkung["haeppchen"] in ("weniger als 10", "rund 10")


def test_alle_unter_zehn_ohne_haeppchen_schalter_ignoriert_haeppchen():
    """Ohne haeppchen_punkte zeigt die App keine Haeppchen, also zaehlen sie nicht mit."""
    speicher = Speicher(_team(7))
    speicher.zaehler[(TEAM, VORIGE)] = {"beitraege": 3, "haeppchen": 20}

    wirkung = _team_json(_client(speicher, settings=STAND_AN))["wirkung"]

    assert wirkung["alle_unter_zehn"] is True
    assert wirkung["haeppchen"] is None
