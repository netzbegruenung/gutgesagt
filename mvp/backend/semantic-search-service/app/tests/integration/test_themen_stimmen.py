"""
Themenwahlen je Konto gegen ein echtes PostgreSQL: Stimme und geltende Themen in einer
Transaktion, erste Wahl, Loeschwege und die Migration.
"""

import uuid
from datetime import date
from unittest.mock import patch

import pytest
from sqlalchemy import text

from domain.themen import Zuordnungsart
from domain.themen_stimmen import geltende_themen, punkte_je_tag
from infrastructure.database.models import AussageThemaZeile, ThemenStimmeZeile
from repositories.aussage_themen_repository import AussageThemenRepository
from repositories.themen_stimmen_repository import ThemenStimmenRepository
from tests.integration import postgres
from tests.integration.test_loeschkommando import (  # noqa: F401 (Fixtures)
    PERSON,
    datenbank,
)

MIGRATION = postgres.MIGRATIONEN / "2026-12-23-themen-stimmen.sql"
A = uuid.UUID(int=1)
E, N = "energie-heizen", "natur-umwelt"
TAG = date(2026, 12, 23)

pytestmark = pytest.mark.integration


def entscheiden(bisher, art, stimmen):
    return geltende_themen(bisher, art, stimmen)


def stimme(repo, user, themen, tag=TAG):
    repo.abstimmen(A, user, themen, tag, entscheiden)


def themen(db):
    with db.get_session() as s:
        return sorted(
            (z.thema, z.zuordnungsart)
            for z in s.query(AussageThemaZeile).filter_by(statement_id=A)
        )


def test_zweite_gleiche_stimme_laesst_das_thema_gelten(datenbank):
    repo = ThemenStimmenRepository(datenbank)

    stimme(repo, PERSON, [E])
    assert themen(datenbank) == []
    stimme(repo, "anna", [E])

    assert themen(datenbank) == [(E, str(Zuordnungsart.GEMEINSAM))]
    assert punkte_je_tag(repo.punktezeilen(PERSON, TAG)) == {TAG: 1}


def test_aenderung_behaelt_erste_wahl_und_tag(datenbank):
    repo = ThemenStimmenRepository(datenbank)
    stimme(repo, PERSON, [N])
    stimme(repo, PERSON, [E], date(2027, 1, 4))
    stimme(repo, "anna", [E])

    zeile = repo.punktezeilen(PERSON, TAG)[0]
    assert (zeile.tag, zeile.erste_themen) == (TAG, (N,))
    # Nachziehen nach dem Aufdecken bringt nichts
    assert punkte_je_tag([zeile]) == {}


def test_ruecknahme_behaelt_die_erste_wahl(datenbank):
    repo = ThemenStimmenRepository(datenbank)
    stimme(repo, PERSON, [N])
    stimme(repo, PERSON, [])
    stimme(repo, "anna", [])

    assert repo.abgestimmt_von(PERSON) == set() and repo.mit_stimmen() == set()
    assert [z.erste_themen for z in repo.punktezeilen(PERSON, TAG)] == [(N,)]
    assert repo.stimmen_von(A)[0].user_id == PERSON


def test_loeschen_laesst_die_geltenden_themen_stehen(datenbank):
    repo = ThemenStimmenRepository(datenbank)
    stimme(repo, PERSON, [E])
    stimme(repo, "anna", [E])

    assert repo.loeschen_fuer_person(PERSON) == 1
    assert repo.loeschen_vor(date(2028, 2, 1)) == 1
    assert themen(datenbank) == [(E, str(Zuordnungsart.GEMEINSAM))]


def test_gesperrtes_konto_verliert_seine_stimmen(datenbank):
    repo = ThemenStimmenRepository(datenbank)
    stimme(repo, "gesperrt", [E])
    stimme(repo, "anna", [E])
    stimme(repo, "bert", [N])
    stimme(repo, "carl", [N])
    assert [t for t, _ in themen(datenbank)] == [E, N]

    assert repo.konto_entfernen("gesperrt", lambda sid: entscheiden) == 1
    assert [t for t, _ in themen(datenbank)] == [N]


def test_migration_legt_dasselbe_schema_an_und_ist_wiederholbar(datenbank):
    with datenbank.engine.begin() as c:
        c.execute(text("DROP TABLE themen_stimmen"))
    postgres.migration(datenbank, MIGRATION)
    postgres.migration(datenbank, MIGRATION)

    repo = ThemenStimmenRepository(datenbank)
    stimme(repo, PERSON, [E])
    assert len(repo.stimmen_von(A)) == 1
    assert ThemenStimmeZeile.__tablename__ == "themen_stimmen"


def zuordnung(db):
    with patch(
        "repositories.aussage_themen_repository.get_app_database", return_value=db
    ):
        return AussageThemenRepository()


def test_redaktion_bestaetigt_die_punkte_bleiben(datenbank):
    repo = ThemenStimmenRepository(datenbank)
    stimme(repo, PERSON, [E])
    stimme(repo, "anna", [E])

    zuordnung(datenbank).setzen(A, [E], Zuordnungsart.REDAKTION)

    assert punkte_je_tag(repo.punktezeilen(PERSON, TAG)) == {TAG: 1}


def test_redaktion_allein_bringt_keine_punkte(datenbank):
    repo = ThemenStimmenRepository(datenbank)
    stimme(repo, PERSON, [E])

    zuordnung(datenbank).setzen(A, [E], Zuordnungsart.REDAKTION)

    assert punkte_je_tag(repo.punktezeilen(PERSON, TAG)) == {}


def test_von_der_redaktion_entfernt_bleibt_entfernt(datenbank):
    repo = ThemenStimmenRepository(datenbank)
    stimme(repo, PERSON, [E])
    stimme(repo, "anna", [E])

    zuordnung(datenbank).setzen(A, [], Zuordnungsart.REDAKTION)
    stimme(repo, "bert", [E])

    assert themen(datenbank) == []
    assert repo.redaktionell_leer() == {A}

    zuordnung(datenbank).setzen(A, [N], Zuordnungsart.REDAKTION)
    assert repo.redaktionell_leer() == set()


def test_konto_entfernen_nimmt_sein_thema_mit(datenbank):
    repo = ThemenStimmenRepository(datenbank)
    stimme(repo, PERSON, [E])
    stimme(repo, "anna", [E])

    assert repo.konto_entfernen(PERSON, lambda _: entscheiden) == 1

    assert themen(datenbank) == []
