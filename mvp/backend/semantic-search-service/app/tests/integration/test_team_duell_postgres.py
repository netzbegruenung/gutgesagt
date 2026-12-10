"""
Duell der Woche gegen ein echtes PostgreSQL: Einwilligung an der eigenen Mitgliedschaft,
Paaren einmal je Woche (Sperre), Arrays der Liste, Zaehlen ohne Kennung, Stand fuer
Mitglieder, "Team verlassen" nimmt die Einwilligung mit, Loeschfrist.
"""

import asyncio
from datetime import date, datetime, timezone

import pytest
from sqlalchemy import inspect, text

from core.config import Settings
from domain.team_duell import DUELL_KENNUNG, Wirkung
from repositories.team_duell_repository import TeamDuellRepository
from repositories.team_fortschritt_repository import TeamFortschrittRepository
from repositories.team_repository import TeamRepository
from services.team_duell_service import DUELL, TeamDuellService
from services.team_service import Team, TeamService
from tests.integration.test_loeschkommando import datenbank  # noqa: F401

pytestmark = pytest.mark.integration

AN = Settings(teams_aktiv=True, team_duelle_aktiv=True)
SAISON = "2026"
HEUTE = date(2026, 12, 9)
LAUFENDE = date(2026, 12, 7)
FUCHS = Team("Fuchs", "vogel", SAISON)
EULE = Team("Eule", "waage", SAISON)


def _beitreten(db, team, n):
    teams = TeamService(TeamRepository(db), AN, saison=lambda: SAISON)
    mitgliedschaften = []
    for i in range(n):
        m, _ = teams.beitreten(f"{team.name}-{i}", team, heute=date(2026, 12, 1))
        mitgliedschaften.append(m)
    return teams, mitgliedschaften


def _dienst(db):
    async def liste():
        return "klima", ["11111111-1111-1111-1111-111111111111", "a2", "a3", "a4"]

    return TeamDuellService(
        TeamDuellRepository(db),
        settings=AN,
        liste=liste,
        heute=lambda: HEUTE,
        saison=lambda: SAISON,
        art9=lambda k: True,
        # Einwilligungen vor dem Montag der Woche (zaehlen erst ab der naechsten)
        jetzt=lambda: datetime(2026, 12, 4, 12, tzinfo=timezone.utc),
    )


def _alle_einwilligen(dienst, team, mitgliedschaften):
    for i, m in enumerate(mitgliedschaften):
        dienst.antworten(f"{team.name}-{i}", m.id, True, DUELL_KENNUNG)


def test_duell_von_einwilligung_bis_stand(datenbank):  # noqa: F811
    _, fuchs = _beitreten(datenbank, FUCHS, 5)
    teams, eule = _beitreten(datenbank, EULE, 6)
    dienst = _dienst(datenbank)
    _alle_einwilligen(dienst, FUCHS, fuchs)
    _alle_einwilligen(dienst, EULE, eule)

    assert asyncio.run(dienst.woche_sichern()) is True
    # Ein zweiter Dienst (anderer Prozess) paart nicht noch einmal
    assert asyncio.run(_dienst(datenbank).woche_sichern()) is True
    with datenbank.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM team_duelle")).scalar() == 1
        zeilen = c.execute(
            text("SELECT team_name, mitglieder, partner FROM team_duell_wochen")
        ).all()
    assert sorted(zeilen) == [("Eule", 6, "Fuchs"), ("Fuchs", 5, "Eule")]

    assert dienst.beantwortet("Fuchs-0", "b1", "11111111-1111-1111-1111-111111111111")
    assert dienst.echo("draussen", None, "b1", "Fuchs-0", Wirkung.NUTZUNG) == 1
    assert dienst.echo("Eule-1", None, "b1", "Fuchs-0", Wirkung.NUTZUNG) == 0
    assert dienst.gepostet("Eule-2") == 1

    stand = asyncio.run(dienst.staende("Fuchs-0"))[("Fuchs", SAISON)]
    assert stand.laufend.teilnahme == DUELL
    assert stand.laufend.partner.name == "Eule"
    assert stand.laufend.partner.motiv == "waage"
    assert (stand.laufend.beantwortet, stand.laufend.liste) == (1, 3)

    with datenbank.engine.connect() as c:
        punkte = dict(
            c.execute(text("SELECT team_name, punkte FROM team_duell_wochen")).all()
        )
    assert punkte == {"Fuchs": 1 + 3, "Eule": 2}

    # Keine Spalte der Duell-Tabellen traegt eine Kennung
    for tabelle in ("team_duell_wochen", "team_duelle"):
        spalten = {s["name"] for s in inspect(datenbank.engine).get_columns(tabelle)}
        assert not spalten & {"konto_kennung", "user_id", "kennung"}

    # Zuruecknehmen und "Team verlassen" nehmen die Einwilligung mit
    dienst.antworten("Fuchs-1", fuchs[1].id, False, "")
    assert teams.verlassen("Eule-0", eule[0].id)
    repo = TeamDuellRepository(datenbank)
    gruppen = repo.einwilligende_der_saison(
        SAISON, {"team-2026-11-28", "team-2026-11-26"}, {DUELL_KENNUNG}
    )
    assert gruppen == {"Fuchs": 4, "Eule": 5}


def test_loeschfrist(datenbank):  # noqa: F811
    repo = TeamDuellRepository(datenbank)
    repo.woche_anlegen(
        SAISON, date(2025, 1, 6), [("Alt", 5, None)], [("Alt", "Alt2", None, ["x"])]
    )
    repo.woche_anlegen(SAISON, LAUFENDE, [("Neu", 5, None)], [])
    assert repo.loeschen_vor(datetime(2026, 1, 1, tzinfo=timezone.utc)) == 2
    with datenbank.engine.connect() as c:
        assert c.execute(text("SELECT team_name FROM team_duell_wochen")).all() == [
            ("Neu",)
        ]


def test_team_loeschen_nimmt_die_duell_zeilen_mit(datenbank):  # noqa: F811
    repo = TeamDuellRepository(datenbank)
    repo.woche_anlegen(
        SAISON,
        LAUFENDE,
        [("Fuchs", 5, "Eule"), ("Eule", 6, "Fuchs"), ("Rabe", 3, None)],
        [("Eule", "Fuchs", None, ["x"])],
    )
    assert TeamFortschrittRepository(datenbank).team_loeschen("Fuchs", SAISON) == 2
    with datenbank.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM team_duelle")).scalar() == 0
        teams = {
            n for (n,) in c.execute(text("SELECT team_name FROM team_duell_wochen"))
        }
    assert teams == {"Eule", "Rabe"}
