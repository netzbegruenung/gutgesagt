"""
Loeschantraege (Konto loeschen in der App, GLOSSARY.md "Loeschantrag") gegen ein
echtes PostgreSQL: hoechstens einer je Person, Frist, "Erledigt" laesst einen Nachweis
ohne Kennung, die Zaehlung ueberfaelliger und die Migration.
"""

import uuid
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


def test_erledigen_laesst_den_nachweis_ohne_kennung(antraege, datenbank):
    """Jura 10.12.2026: jeder Antrag mit Datum nachvollziehbar, ohne die Person."""
    antrag = antraege.beantragen(PERSON)

    assert antraege.erledigen(antrag.id) is True
    assert antraege.stand(PERSON) is None
    assert antraege.offene() == []
    with datenbank.get_session() as s:
        zeile = s.execute(
            text(
                "SELECT user_id, beantragt_am, frist, erledigt_am FROM loeschantraege"
                " WHERE id = :i"
            ),
            {"i": antrag.id},
        ).one()
    assert zeile.user_id is None
    assert zeile.beantragt_am == antrag.beantragt_am
    assert zeile.erledigt_am >= antrag.beantragt_am

    # Zweiter Klick: bleibt erledigt, mit dem ersten Zeitpunkt
    assert antraege.erledigen(antrag.id) is True
    with datenbank.get_session() as s:
        zweit = s.execute(
            text("SELECT erledigt_am FROM loeschantraege WHERE id = :i"),
            {"i": antrag.id},
        ).scalar_one()
    assert zweit == zeile.erledigt_am
    assert antraege.erledigen(uuid.uuid4()) is False


def test_erledigte_zaehlen_nicht_als_ueberfaellig_und_gehen_nach_der_frist(
    antraege, datenbank
):
    antrag = antraege.beantragen(PERSON)
    antraege.erledigen(antrag.id)
    with datenbank.get_session() as s:
        s.execute(
            text(
                "UPDATE loeschantraege SET frist = frist - interval '40 days',"
                " erledigt_am = now() - interval '400 days' WHERE id = :i"
            ),
            {"i": antrag.id},
        )

    assert antraege.ueberfaellige_zaehlen(datetime.now(timezone.utc)) == 0
    jahr = datetime.now(timezone.utc) - timedelta(days=365)
    assert antraege.erledigte_loeschen_vor(jahr) == 1
    assert antraege.erledigte_loeschen_vor(jahr) == 0


def test_neuer_antrag_nach_einem_erledigten(antraege):
    """Der Nachweis ohne Kennung steht einem neuen Antrag nicht im Weg."""
    antraege.erledigen(antraege.beantragen(PERSON).id)
    antraege.erledigen(antraege.beantragen("andere").id)

    assert antraege.beantragen(PERSON).erledigt_am is None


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
