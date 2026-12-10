"""
Blockieren (GLOSSARY.md "Blockieren") gegen ein echtes PostgreSQL: je Paar eine Zeile,
Liste, Kennungen, Aufheben nur eigener, Leeren nach langem Aus und die Migration.
"""

import pytest
from sqlalchemy import text

from repositories.blockierung_repository import BlockierungRepository
from tests.integration import postgres
from tests.integration.test_loeschkommando import (  # noqa: F401 (Fixtures)
    PERSON,
    datenbank,
)

MIGRATION = postgres.MIGRATIONEN / "2026-12-10-blockierungen.sql"

pytestmark = pytest.mark.integration


@pytest.fixture
def repo(datenbank):
    return BlockierungRepository(datenbank)


def test_zweimal_blockieren_legt_eine_zeile_an(repo):
    erste = repo.blockieren(PERSON, "anna-1")
    zweite = repo.blockieren(PERSON, "anna-1")

    assert zweite == erste
    assert [b.blockiert for b in repo.liste(PERSON)] == ["anna-1"]
    assert repo.kennungen(PERSON) == {"anna-1"}


def test_nur_die_eigene_liste(repo):
    repo.blockieren(PERSON, "anna-1")
    repo.blockieren("anna-1", PERSON)

    assert repo.kennungen(PERSON) == {"anna-1"}
    assert repo.kennungen("anna-1") == {PERSON}
    assert repo.kennungen("niemand") == frozenset()


def test_aufheben_nur_eigene(repo):
    eigene = repo.blockieren(PERSON, "anna-1")
    fremde = repo.blockieren("anna-1", PERSON)

    assert repo.aufheben(PERSON, fremde.id) is False
    assert repo.aufheben(PERSON, eigene.id) is True
    assert repo.kennungen(PERSON) == frozenset()
    assert repo.kennungen("anna-1") == {PERSON}


def test_anzahl_und_alle_loeschen(repo):
    """Wartung blockierungen_leeren: Schalter laenger als drei Monate aus."""
    assert repo.anzahl() == 0
    assert repo.gibt_eintraege() is False
    repo.blockieren(PERSON, "anna-1")
    repo.blockieren("anna-1", PERSON)
    assert repo.anzahl() == 2
    assert repo.gibt_eintraege() is True

    assert repo.alle_loeschen() == 2
    assert repo.anzahl() == 0
    assert repo.gibt_eintraege() is False
    assert repo.kennungen(PERSON) == frozenset()


def test_migration_legt_dasselbe_schema_an_und_ist_wiederholbar(datenbank):
    with datenbank.engine.begin() as c:
        c.execute(text("DROP TABLE blockierungen"))
    postgres.migration(datenbank, MIGRATION)
    postgres.migration(datenbank, MIGRATION)

    repo = BlockierungRepository(datenbank)
    repo.blockieren(PERSON, "anna-1")
    repo.blockieren(PERSON, "anna-1")
    assert len(repo.liste(PERSON)) == 1
