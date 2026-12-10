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
from repositories.team_repository import DuellEinstellung, TeamRepository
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
    # Kennung und Zeitpunkt des letzten Ja bleiben als Nachweis (Art. 7 Abs. 1)
    with datenbank.engine.connect() as c:
        nachweis = c.execute(
            text(
                "SELECT duell_antwort, duell_kennung, duell_zeitpunkt"
                " FROM team_mitgliedschaften WHERE id = :id"
            ),
            {"id": fuchs[1].id},
        ).one()
    assert nachweis[0] is False
    assert nachweis[1] == DUELL_KENNUNG and nachweis[2] is not None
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
    TeamRepository(datenbank)
    with datenbank.engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO team_duell_einstellungen (team_name, saison, nicht_im_duell)"
                " VALUES ('Fuchs', :s, true)"
            ),
            {"s": SAISON},
        )
    assert TeamFortschrittRepository(datenbank).team_loeschen("Fuchs", SAISON) == 3
    with datenbank.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM team_duelle")).scalar() == 0
        assert (
            c.execute(text("SELECT count(*) FROM team_duell_einstellungen")).scalar()
            == 0
        )
        teams = dict(
            c.execute(text("SELECT team_name, partner FROM team_duell_wochen")).all()
        )
    # Beim gepaarten Team ist der Name geleert (DSE "Duell der Woche")
    assert teams == {"Eule": None, "Rabe": None}


def test_nicht_ins_duell_verlaesst_die_woche_und_wird_nicht_gepaart(
    datenbank,  # noqa: F811
):
    _, fuchs = _beitreten(datenbank, FUCHS, 5)
    _, eule = _beitreten(datenbank, EULE, 6)
    dienst = _dienst(datenbank)
    _alle_einwilligen(dienst, FUCHS, fuchs)
    _alle_einwilligen(dienst, EULE, eule)
    assert asyncio.run(dienst.woche_sichern()) is True

    teams = TeamRepository(datenbank)
    einstellung = teams.duell_einstellung_setzen(
        "Fuchs", SAISON, True, date(2026, 12, 8), ab_woche=LAUFENDE
    )
    assert (einstellung.nicht_im_duell, einstellung.info_am) == (
        True,
        date(2026, 12, 8),
    )
    with datenbank.engine.connect() as c:
        zeilen = c.execute(
            text("SELECT team_name, partner FROM team_duell_wochen")
        ).all()
        assert c.execute(text("SELECT count(*) FROM team_duelle")).scalar() == 0
    # Das gepaarte Team spielt ab sofort gegen die eigene Bestmarke
    assert zeilen == [("Eule", None)]
    repo = TeamDuellRepository(datenbank)
    assert repo.nicht_im_duell(SAISON) == {"Fuchs"}
    gruppen = repo.einwilligende_der_saison(
        SAISON, {"team-2026-11-28", "team-2026-11-26"}, {DUELL_KENNUNG}
    )
    assert gruppen == {"Eule": 6}
    assert asyncio.run(dienst.staende("Fuchs-0")) == {}

    # Nur die Info vermerken laesst das Haekchen stehen; zuruecknehmen geht
    assert teams.duell_einstellung_setzen(
        "Fuchs", SAISON, None, date(2026, 12, 9), ab_woche=LAUFENDE
    ).nicht_im_duell
    assert not teams.duell_einstellung_setzen(
        "Fuchs", SAISON, False, None, ab_woche=LAUFENDE
    ).nicht_im_duell
    assert teams.duell_einstellungen([("Fuchs", SAISON), ("Eule", SAISON)]) == {
        ("Fuchs", SAISON): einstellung.__class__(False, date(2026, 12, 9))
    }


def test_duell_einstellung_geht_mit_umbenennen_und_unbekanntes_team(
    datenbank,  # noqa: F811
):
    from repositories.team_repository import TeamNichtGefunden

    _beitreten(datenbank, FUCHS, 1)
    teams = TeamRepository(datenbank)
    with pytest.raises(TeamNichtGefunden):
        teams.duell_einstellung_setzen("Niemand", SAISON, True, None, LAUFENDE)
    teams.duell_einstellung_setzen("Fuchs", SAISON, True, None, LAUFENDE)
    teams.umbenennen(
        saison=SAISON,
        alt="Fuchs",
        neu="Fuchsbau",
        art="anlass",
        zustimmung_am=None,
        zeitpunkt=datetime(2026, 12, 9, tzinfo=timezone.utc),
    )
    assert TeamDuellRepository(datenbank).nicht_im_duell(SAISON) == {"Fuchsbau"}


def _saisons(db, *namen):
    """Saisons in der Tabelle saisons, je ein Kalenderjahr ab 2026 in dieser Reihenfolge."""
    with db.engine.begin() as c:
        for i, name in enumerate(namen):
            c.execute(
                text(
                    "INSERT INTO saisons (id, name, beginn, ende, ziel, angelegt_am) "
                    "VALUES (gen_random_uuid(), :n, :b, :e, 5, now())"
                ),
                {"n": name, "b": date(2026 + i, 1, 1), "e": date(2026 + i, 12, 31)},
            )


def _mitglied(db, name, saison, konto=None):
    teams = TeamService(TeamRepository(db), AN, saison=lambda: saison)
    teams.beitreten(
        konto or f"{name}-{saison}", Team(name, "vogel", saison), heute=HEUTE
    )


def test_nicht_ins_duell_gilt_ueber_die_saison_hinaus(datenbank):  # noqa: F811
    """
    Entscheidung 10.12.2026: Ein Team gleichen Namens in einer spaeteren Saison
    uebernimmt "nicht ins Duell" und den Tag der Info, bis ein Admin es dort aendert.
    """
    _saisons(datenbank, SAISON, "2027")
    _beitreten(datenbank, FUCHS, 1)
    teams = TeamRepository(datenbank)
    teams.duell_einstellung_setzen("Fuchs", SAISON, True, date(2026, 12, 8), LAUFENDE)
    neue = "2027"
    _mitglied(datenbank, "Fuchs", neue)

    geerbt = teams.duell_einstellungen([("Fuchs", neue), ("Eule", neue)])
    assert geerbt == {("Fuchs", neue): DuellEinstellung(True, date(2026, 12, 8))}
    assert TeamDuellRepository(datenbank).nicht_im_duell(neue) == {"Fuchs"}

    # Nur den Tag aendern laesst das geerbte Haekchen stehen
    teams.duell_einstellung_setzen("Fuchs", neue, None, date(2026, 12, 9), LAUFENDE)
    assert teams.duell_einstellungen([("Fuchs", neue)]) == {
        ("Fuchs", neue): DuellEinstellung(True, date(2026, 12, 9))
    }
    # Die eigene Zeile der neuen Saison geht vor
    teams.duell_einstellung_setzen("Fuchs", neue, False, None, LAUFENDE)
    assert TeamDuellRepository(datenbank).nicht_im_duell(neue) == set()
    assert TeamDuellRepository(datenbank).nicht_im_duell(SAISON) == {"Fuchs"}


def test_geerbt_wird_aus_der_juengsten_frueheren_saison(datenbank):  # noqa: F811
    """
    Saison 1 an, Saison 2 ohne Zeile: Saison 3 erbt an (ueber Saison 2 hinweg).
    Setzt Saison 2 aus, erbt Saison 3 aus; eine spaetere Saison vererbt nicht zurueck.
    """
    _saisons(datenbank, "S1", "S2", "S3")
    for saison in ("S1", "S2", "S3"):
        _mitglied(datenbank, "Fuchs", saison)
    teams = TeamRepository(datenbank)
    duelle = TeamDuellRepository(datenbank)

    teams.duell_einstellung_setzen("Fuchs", "S1", True, None, LAUFENDE)
    assert duelle.nicht_im_duell("S3") == {"Fuchs"}

    teams.duell_einstellung_setzen("Fuchs", "S2", False, None, LAUFENDE)
    assert duelle.nicht_im_duell("S3") == set()
    assert teams.duell_einstellungen([("Fuchs", "S3")]) == {
        ("Fuchs", "S3"): DuellEinstellung(False, None)
    }
    assert duelle.nicht_im_duell("S1") == {"Fuchs"}

    # Nur S3 an: S1 und S2 bleiben, wie sie sind
    teams.duell_einstellung_setzen("Fuchs", "S3", True, None, LAUFENDE)
    assert duelle.nicht_im_duell("S2") == set()


def test_umbenennen_in_der_erbenden_saison_behaelt_das_haekchen(
    datenbank,  # noqa: F811
):
    _saisons(datenbank, "S1", "S2")
    _mitglied(datenbank, "Fuchs", "S1")
    _mitglied(datenbank, "Fuchs", "S2")
    teams = TeamRepository(datenbank)
    teams.duell_einstellung_setzen("Fuchs", "S1", True, date(2026, 12, 8), LAUFENDE)

    teams.umbenennen(
        saison="S2",
        alt="Fuchs",
        neu="Fuchsbau",
        art="anlass",
        zustimmung_am=None,
        zeitpunkt=datetime(2026, 12, 9, tzinfo=timezone.utc),
    )

    assert teams.duell_einstellungen([("Fuchsbau", "S2"), ("Fuchs", "S1")]) == {
        ("Fuchsbau", "S2"): DuellEinstellung(True, date(2026, 12, 8)),
        ("Fuchs", "S1"): DuellEinstellung(True, date(2026, 12, 8)),
    }


def test_umbenennen_oder_loeschen_in_der_frueheren_saison_laesst_spaetere_erben(
    datenbank,  # noqa: F811
):
    _saisons(datenbank, "S1", "S2", "S3")
    for saison in ("S1", "S2", "S3"):
        _mitglied(datenbank, "Fuchs", saison)
    teams = TeamRepository(datenbank)
    teams.duell_einstellung_setzen("Fuchs", "S1", True, None, LAUFENDE)

    teams.umbenennen(
        saison="S1",
        alt="Fuchs",
        neu="Fuchsbau",
        art="anlass",
        zustimmung_am=None,
        zeitpunkt=datetime(2026, 12, 9, tzinfo=timezone.utc),
    )
    # Fuchsbau erbt in S2 auch, gibt es dort aber nicht; Fuchs in S2 behaelt es
    assert "Fuchs" in TeamDuellRepository(datenbank).nicht_im_duell("S2")

    # Loeschen von Fuchs in S2: S3 erbte von S2 (festgeschrieben) und behaelt es
    TeamFortschrittRepository(datenbank).team_loeschen("Fuchs", "S2")
    assert "Fuchs" in TeamDuellRepository(datenbank).nicht_im_duell("S3")
    with datenbank.engine.connect() as c:
        assert sorted(
            c.execute(
                text("SELECT team_name, saison FROM team_duell_einstellungen")
            ).all()
        ) == [("Fuchs", "S3"), ("Fuchsbau", "S1")]


def test_haekchen_in_frueherer_saison_beendet_das_laufende_duell_der_erbenden(
    datenbank,  # noqa: F811
):
    _saisons(datenbank, "S1", "S2")
    _mitglied(datenbank, "Fuchs", "S1")
    _mitglied(datenbank, "Fuchs", "S2")
    repo = TeamDuellRepository(datenbank)
    assert repo.woche_anlegen(
        "S2",
        LAUFENDE,
        [("Fuchs", 5, "Eule"), ("Eule", 6, "Fuchs")],
        [("Eule", "Fuchs", None, ["x"])],
    )

    TeamRepository(datenbank).duell_einstellung_setzen(
        "Fuchs", "S1", True, None, LAUFENDE
    )

    with datenbank.engine.connect() as c:
        assert (
            c.execute(
                text("SELECT count(*) FROM team_duelle WHERE saison = 'S2'")
            ).scalar()
            == 0
        )
        assert c.execute(
            text("SELECT team_name, partner FROM team_duell_wochen WHERE saison = 'S2'")
        ).all() == [("Eule", None)]


def test_woche_anlegen_laesst_nicht_ins_duell_unter_der_sperre_weg(
    datenbank,  # noqa: F811
):
    """
    Setzt ein Admin "nicht ins Duell", nachdem der Dienst die Teilnehmer gelesen hat,
    faellt das Team beim Anlegen heraus; sein Partner spielt gegen die Bestmarke.
    """
    _beitreten(datenbank, FUCHS, 1)
    TeamRepository(datenbank).duell_einstellung_setzen(
        "Fuchs", SAISON, True, None, LAUFENDE
    )
    repo = TeamDuellRepository(datenbank)
    assert repo.woche_anlegen(
        SAISON,
        LAUFENDE,
        [("Fuchs", 5, "Eule"), ("Eule", 6, "Fuchs")],
        [("Eule", "Fuchs", None, ["x"])],
    )
    with datenbank.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM team_duelle")).scalar() == 0
        assert c.execute(
            text("SELECT team_name, mitglieder, partner FROM team_duell_wochen")
        ).all() == [("Eule", 6, None)]


def test_gespeicherte_ja_unabhaengig_von_schalter_haekchen_und_saison(
    datenbank,  # noqa: F811
):
    """
    Jura 10.12.2026: Jedes gespeicherte Ja bleibt widerrufbar, auch bei "nicht ins
    Duell" und in einer anderen Saison; ein Nein erscheint nicht.
    """
    _, fuchs = _beitreten(datenbank, FUCHS, 2)
    dienst = _dienst(datenbank)
    _alle_einwilligen(dienst, FUCHS, fuchs)
    dienst.antworten("Fuchs-1", fuchs[1].id, False, DUELL_KENNUNG)
    TeamRepository(datenbank).duell_einstellung_setzen(
        "Fuchs", SAISON, True, None, LAUFENDE
    )
    repo = TeamDuellRepository(datenbank)
    with datenbank.engine.begin() as c:
        c.execute(text("UPDATE team_mitgliedschaften SET saison = 'alt'"))

    ja = repo.gespeicherte_ja("Fuchs-0")
    assert [(a.mitgliedschaft_id, a.saison, a.kennung) for a in ja] == [
        (fuchs[0].id, "alt", DUELL_KENNUNG)
    ]
    assert repo.gespeicherte_ja("Fuchs-1") == []
