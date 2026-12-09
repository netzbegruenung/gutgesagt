"""
Loeschantraege (Konto loeschen in der App, GLOSSARY.md "Loeschantrag") gegen ein
echtes PostgreSQL: hoechstens einer je Person, Frist, "Erledigt" entfernt ihn, die
Zaehlung ueberfaelliger und die Migration.
"""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text

from repositories.loeschantrag_repository import FRIST_TAGE, LoeschantragRepository
from tests.integration import postgres
from tests.integration.test_loeschkommando import (  # noqa: F401 (Fixtures)
    PERSON,
    datenbank,
)

MIGRATION = postgres.MIGRATIONEN / "2026-12-10-loeschantraege.sql"

pytestmark = pytest.mark.integration


@pytest.fixture
def antraege(datenbank):
    return LoeschantragRepository(datenbank)


def test_beantragen_mit_frist_ein_monat(antraege):
    antrag = antraege.beantragen(PERSON)

    assert antrag.user_id == PERSON
    assert antrag.frist - antrag.beantragt_am == timedelta(days=FRIST_TAGE)
    assert antraege.stand(PERSON) == antrag


def test_zweiter_klick_legt_keinen_zweiten_an(antraege):
    erster = antraege.beantragen(PERSON)
    zweiter = antraege.beantragen(PERSON)

    assert zweiter == erster
    assert len(antraege.offene()) == 1


def test_ohne_antrag_kein_stand(antraege):
    assert antraege.stand(PERSON) is None


def test_offene_frueheste_frist_zuerst(antraege, datenbank):
    antraege.beantragen("spaeter")
    antraege.beantragen(PERSON)
    with datenbank.get_session() as s:
        s.execute(
            text(
                "UPDATE loeschantraege SET frist = frist - interval '40 days' WHERE user_id = :u"
            ),
            {"u": PERSON},
        )

    assert [a.user_id for a in antraege.offene()] == [PERSON, "spaeter"]
    assert antraege.ueberfaellige_zaehlen(datetime.now(timezone.utc)) == 1


def test_erledigen_entfernt_den_antrag(antraege):
    antrag = antraege.beantragen(PERSON)

    assert antraege.erledigen(antrag.id) is True
    assert antraege.stand(PERSON) is None
    assert antraege.erledigen(antrag.id) is False


def test_migration_legt_dasselbe_schema_an_und_ist_wiederholbar(datenbank):
    with datenbank.engine.begin() as c:
        c.execute(text("DROP TABLE loeschantraege"))
    postgres.migration(datenbank, MIGRATION)
    postgres.migration(datenbank, MIGRATION)
    LoeschantragRepository(datenbank).beantragen(PERSON)
    with pytest.raises(Exception):
        with datenbank.engine.begin() as c:
            c.execute(
                text(
                    "INSERT INTO loeschantraege (id, user_id, beantragt_am, frist)"
                    " VALUES (gen_random_uuid(), :u, now(), now())"
                ),
                {"u": PERSON},
            )
