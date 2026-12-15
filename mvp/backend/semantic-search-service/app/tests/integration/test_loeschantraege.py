"""
Loeschantraege (Konto loeschen in der App, GLOSSARY.md "Loeschantrag") gegen ein
echtes PostgreSQL: hoechstens einer je Person, Frist, "Erledigt" laesst einen Nachweis
ohne Kennung, "Zurueckgezogen" nur den Tag, die Zaehlung ueberfaelliger und die
Migrationen.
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
RUECKZUG = postgres.MIGRATIONEN / "2026-12-11-loeschantrag-rueckzug.sql"

pytestmark = pytest.mark.integration


@pytest.fixture
def antraege(datenbank):
    return LoeschantragRepository(datenbank)


def test_beantragen_mit_frist_ein_monat(antraege):
    antrag = antraege.beantragen(PERSON)

    assert antrag.user_id == PERSON
    # 30 Tage, aber nie mehr als ein Kalendermonat (Februar: 28 oder 29)
    assert timedelta(days=28) <= antrag.frist - antrag.beantragt_am
    assert antrag.frist - antrag.beantragt_am <= timedelta(days=FRIST_TAGE)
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
    [zeile] = _nachweise(datenbank)
    # Neue ID (das Log kennt die alte samt Pseudonym), nur noch Tage
    assert zeile.id != antrag.id
    assert zeile.beantragt_am == _tag(antrag.beantragt_am)
    assert zeile.frist == _tag(antrag.frist)
    assert zeile.erledigt_am == zeile.erledigt_am.replace(
        hour=0, minute=0, second=0, microsecond=0
    )

    # Zweiter Klick findet den Antrag nicht mehr; der Nachweis bleibt
    assert antraege.erledigen(antrag.id) is False
    assert antraege.erledigen(uuid.uuid4()) is False
    assert len(_nachweise(datenbank)) == 1


def _tag(zeit):
    return zeit.astimezone(timezone.utc).replace(
        hour=0, minute=0, second=0, microsecond=0
    )


def _nachweise(datenbank):
    with datenbank.get_session() as s:
        return s.execute(
            text(
                "SELECT id, user_id, beantragt_am, frist, erledigt_am"
                " FROM loeschantraege WHERE user_id IS NULL"
            )
        ).all()


def test_erledigte_zaehlen_nicht_als_ueberfaellig_und_gehen_nach_der_frist(
    antraege, datenbank
):
    antrag = antraege.beantragen(PERSON)
    antraege.erledigen(antrag.id)
    with datenbank.get_session() as s:
        s.execute(
            text(
                "UPDATE loeschantraege SET frist = frist - interval '40 days',"
                " erledigt_am = now() - interval '400 days' WHERE user_id IS NULL"
            )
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
    postgres.migration(datenbank, RUECKZUG)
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


def test_zurueckziehen_laesst_nur_den_tag(antraege, datenbank):
    """Jura 10.12.2026: nur "zurueckgezogen am <Tag>", ohne Kennung."""
    antrag = antraege.beantragen(PERSON)

    assert antraege.zurueckziehen(antrag.id) is True
    assert antraege.stand(PERSON) is None
    assert antraege.offene() == []
    with datenbank.get_session() as s:
        [zeile] = s.execute(
            text(
                "SELECT id, user_id, beantragt_am, frist, erledigt_am,"
                " zurueckgezogen_am FROM loeschantraege"
            )
        ).all()
    assert zeile.id != antrag.id
    assert zeile.user_id is None
    assert zeile.beantragt_am is None
    assert zeile.frist is None
    assert zeile.erledigt_am is None
    assert zeile.zurueckgezogen_am == _tag(zeile.zurueckgezogen_am)

    # Zweiter Klick und "Erledigt" danach finden ihn nicht mehr
    assert antraege.zurueckziehen(antrag.id) is False
    assert antraege.erledigen(antrag.id) is False
    # Ein neuer Antrag geht wieder
    assert antraege.beantragen(PERSON).user_id == PERSON


def test_zurueckgezogene_zaehlen_nicht_und_gehen_nach_der_frist(antraege, datenbank):
    antraege.zurueckziehen(antraege.beantragen(PERSON).id)

    assert antraege.ueberfaellige_zaehlen(datetime.now(timezone.utc)) == 0
    jahr = datetime.now(timezone.utc) - timedelta(days=365)
    assert antraege.erledigte_loeschen_vor(jahr) == 0
    with datenbank.get_session() as s:
        s.execute(
            text(
                "UPDATE loeschantraege"
                " SET zurueckgezogen_am = now() - interval '400 days'"
            )
        )
    assert antraege.erledigte_loeschen_vor(jahr) == 1


def test_migration_rueckzug_wiederholbar(datenbank):
    """Auf der Tabelle der ersten Migration (NOT NULL) traegt sie den Rueckzug nach."""
    with datenbank.engine.begin() as c:
        c.execute(text("DROP TABLE loeschantraege"))
    postgres.migration(datenbank, MIGRATION)
    postgres.migration(datenbank, RUECKZUG)
    postgres.migration(datenbank, RUECKZUG)
    antraege = LoeschantragRepository(datenbank)

    assert antraege.zurueckziehen(antraege.beantragen(PERSON).id) is True
