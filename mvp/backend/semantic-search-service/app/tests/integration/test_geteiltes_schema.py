"""
Das geteilte Schema des Modells (``postgres.GeteiltesSchema``, Fixture
``modell_datenbank``): Jeder Test beginnt im Stand direkt nach create_all, auch wenn
ein Test davor Daten geschrieben oder DDL ausgefuehrt hat. Die Tests laufen in dieser
Reihenfolge in einem Prozess (``--dist loadfile``).
"""

import pytest
from sqlalchemy import text

from tests.integration import postgres

pytestmark = pytest.mark.integration


def _zeilen(db, tabelle: str) -> int:
    with db.engine.connect() as c:
        return c.execute(text(f"SELECT count(*) FROM {tabelle}")).scalar_one()


def _spalten(db, tabelle: str) -> set:
    with db.engine.connect() as c:
        return set(
            c.execute(
                text(
                    "SELECT column_name FROM information_schema.columns"
                    " WHERE table_schema = current_schema() AND table_name = :t"
                ),
                {"t": tabelle},
            ).scalars()
        )


INHALT = {"id": "6f1c1e9e-0000-4000-8000-000000000001"}


def _nutzung(db) -> int:
    """Eine Nutzung, die ID aus der Sequenz von usage_events."""
    with db.engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO usage_tracking (content_id) VALUES (:id)"
                " ON CONFLICT DO NOTHING"
            ),
            INHALT,
        )
        return c.execute(
            text("INSERT INTO usage_events (content_id) VALUES (:id) RETURNING id"),
            INHALT,
        ).scalar_one()


def test_schreibt_daten(modell_datenbank):
    assert _nutzung(modell_datenbank) == 1
    assert _nutzung(modell_datenbank) == 2


def test_findet_die_daten_davor_nicht_und_ids_beginnen_neu(modell_datenbank):
    assert _zeilen(modell_datenbank, "usage_events") == 0
    assert _zeilen(modell_datenbank, "usage_tracking") == 0
    assert _nutzung(modell_datenbank) == 1


def test_verwirft_eine_nutzung(modell_datenbank):
    """Die Sequenz zaehlt weiter, die Tabelle bleibt leer."""
    with modell_datenbank.engine.connect() as c:
        c.execute(text("INSERT INTO usage_tracking (content_id) VALUES (:id)"), INHALT)
        c.execute(text("INSERT INTO usage_events (content_id) VALUES (:id)"), INHALT)
        c.rollback()
    assert _zeilen(modell_datenbank, "usage_events") == 0


def test_sequenz_beginnt_auch_ohne_zeilen_neu(modell_datenbank):
    assert _nutzung(modell_datenbank) == 1


def test_aendert_das_schema(modell_datenbank):
    with modell_datenbank.engine.begin() as c:
        c.execute(text("ALTER TABLE search_events ADD COLUMN itest_neu INT"))
        c.execute(text("CREATE TABLE itest_eigene (n INT)"))
        c.execute(
            text(
                "INSERT INTO votes (user_id, content_id, vote_type)"
                " VALUES ('u', gen_random_uuid(), 'up')"
            )
        )
    assert "itest_neu" in _spalten(modell_datenbank, "search_events")


def test_bekommt_nach_ddl_ein_neues_schema(modell_datenbank):
    assert "itest_neu" not in _spalten(modell_datenbank, "search_events")
    assert _zeilen(modell_datenbank, "votes") == 0
    with modell_datenbank.engine.connect() as c:
        assert c.execute(text("SELECT to_regclass('itest_eigene')")).scalar() is None


def test_abdruck_sieht_ddl_aber_keine_daten(wegwerf_schema):
    with wegwerf_schema.engine.begin() as c:
        c.execute(text("CREATE TABLE itest_t (n INT)"))
    leer = postgres.katalog_abdruck(wegwerf_schema)
    with wegwerf_schema.engine.begin() as c:
        c.execute(text("INSERT INTO itest_t VALUES (1)"))
    assert postgres.katalog_abdruck(wegwerf_schema) == leer
    postgres.leeren(wegwerf_schema)
    assert postgres.katalog_abdruck(wegwerf_schema) == leer
    assert _zeilen(wegwerf_schema, "itest_t") == 0

    for ddl in (
        "ALTER TABLE itest_t ALTER COLUMN n SET DEFAULT 1",
        "ALTER TABLE itest_t ALTER COLUMN n SET NOT NULL",
        "CREATE INDEX itest_i ON itest_t (n)",
        "ALTER TABLE itest_t ALTER COLUMN n TYPE BIGINT",
        "ALTER TABLE itest_t ADD CONSTRAINT itest_k CHECK (n > 0)",
        "ALTER TABLE itest_t DROP COLUMN n",
    ):
        vorher = postgres.katalog_abdruck(wegwerf_schema)
        with wegwerf_schema.engine.begin() as c:
            c.execute(text(ddl))
        assert postgres.katalog_abdruck(wegwerf_schema) != vorher, ddl
