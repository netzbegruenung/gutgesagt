"""
"Das will ich" gegen ein echtes PostgreSQL: eine Stimme je Konto, Ruecknahme und die
Migration.
"""

import pytest
from sqlalchemy import text

from repositories.uebung_wunsch_repository import UebungWunschRepository
from tests.integration import postgres
from tests.integration.test_loeschkommando import (  # noqa: F401 (Fixtures)
    PERSON,
    datenbank,
)

MIGRATION = postgres.MIGRATIONEN / "2026-12-22-uebung-wuensche.sql"

pytestmark = pytest.mark.integration


def test_eine_stimme_je_konto_und_ruecknahme(datenbank):
    repo = UebungWunschRepository(datenbank)

    repo.setzen(PERSON)
    repo.setzen(PERSON)
    repo.setzen("anna-1")
    assert repo.anzahl() == 2
    assert repo.hat(PERSON) is True

    repo.zuruecknehmen(PERSON)
    assert repo.hat(PERSON) is False
    assert repo.anzahl() == 1

    repo.setzen(PERSON)
    assert repo.alle_loeschen() == 2
    assert repo.anzahl() == 0


def test_migration_legt_dasselbe_schema_an_und_ist_wiederholbar(datenbank):
    with datenbank.engine.begin() as c:
        c.execute(text("DROP TABLE uebung_wuensche"))
    postgres.migration(datenbank, MIGRATION)
    postgres.migration(datenbank, MIGRATION)

    repo = UebungWunschRepository(datenbank)
    repo.setzen(PERSON)
    assert repo.anzahl() == 1
