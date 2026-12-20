"""
Das geteilte Schema des Modells (``postgres.GeteiltesSchema``, Fixture
``modell_datenbank``): Jeder Test beginnt im Stand direkt nach create_all, auch wenn
ein Test davor Daten geschrieben oder DDL ausgefuehrt hat. Jeder Test hier holt die
Datenbank zweimal (``fuer_test``), wie zwei aufeinander folgende Tests; so haengt er
nicht von der Reihenfolge oder Verteilung der Tests ab.
"""

import pytest
from sqlalchemy import text

from tests.integration import postgres

pytestmark = pytest.mark.integration

INHALT = {"id": "6f1c1e9e-0000-4000-8000-000000000001"}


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


@pytest.fixture
def naechster_test(geteiltes_modell_schema):
    """Holt die Datenbank fuer einen weiteren Test, wie die Fixture es vor ihm taete."""
    offen = []

    def holen():
        db = geteiltes_modell_schema.fuer_test()
        offen.append(db)
        return db

    yield holen
    for db in offen:
        db.engine.dispose()


def test_daten_des_tests_davor_sind_weg_und_ids_beginnen_neu(naechster_test):
    davor = naechster_test()
    assert _nutzung(davor) == 1
    assert _nutzung(davor) == 2

    danach = naechster_test()

    assert danach.schema == davor.schema
    assert _zeilen(danach, "usage_events") == 0
    assert _zeilen(danach, "usage_tracking") == 0
    assert _nutzung(danach) == 1


def test_sequenz_beginnt_auch_ohne_zeilen_neu(naechster_test):
    davor = naechster_test()
    with davor.engine.connect() as c:
        c.execute(text("INSERT INTO usage_tracking (content_id) VALUES (:id)"), INHALT)
        c.execute(text("INSERT INTO usage_events (content_id) VALUES (:id)"), INHALT)
        c.rollback()
    assert _zeilen(davor, "usage_events") == 0

    assert _nutzung(naechster_test()) == 1


def test_nach_ddl_ein_neues_schema(naechster_test):
    davor = naechster_test()
    with davor.engine.begin() as c:
        c.execute(text("ALTER TABLE search_events ADD COLUMN itest_neu INT"))
        c.execute(text("CREATE TABLE itest_eigene (n INT)"))
        c.execute(
            text(
                "INSERT INTO votes (user_id, content_id, vote_type)"
                " VALUES ('u', gen_random_uuid(), 'up')"
            )
        )
    assert "itest_neu" in _spalten(davor, "search_events")

    danach = naechster_test()

    assert danach.schema != davor.schema
    assert "itest_neu" not in _spalten(danach, "search_events")
    assert _zeilen(danach, "votes") == 0
    with danach.engine.connect() as c:
        assert c.execute(text("SELECT to_regclass('itest_eigene')")).scalar() is None


def test_abdruck_sieht_ddl_aber_keine_daten(wegwerf_schema):
    with wegwerf_schema.engine.begin() as c:
        c.execute(text("CREATE TABLE itest_t (id SERIAL, n INT)"))
        c.execute(text("CREATE TYPE itest_art AS ENUM ('a')"))
        c.execute(text("CREATE VIEW itest_v AS SELECT id FROM itest_t"))
        c.execute(
            text("CREATE FUNCTION itest_f() RETURNS int LANGUAGE sql AS 'SELECT 1'")
        )
    leer = postgres.katalog_abdruck(wegwerf_schema)
    with wegwerf_schema.engine.begin() as c:
        c.execute(text("INSERT INTO itest_t (n) VALUES (1)"))
    assert postgres.katalog_abdruck(wegwerf_schema) == leer
    postgres.leeren(wegwerf_schema)
    assert postgres.katalog_abdruck(wegwerf_schema) == leer
    assert _zeilen(wegwerf_schema, "itest_t") == 0

    for ddl in (
        "ALTER TABLE itest_t ALTER COLUMN n SET DEFAULT 1",
        "ALTER TABLE itest_t ALTER COLUMN n SET NOT NULL",
        "CREATE INDEX itest_i ON itest_t (n)",
        "ALTER TABLE itest_t ADD CONSTRAINT itest_k CHECK (n > 0)",
        "CREATE OR REPLACE FUNCTION itest_f() RETURNS int LANGUAGE sql AS 'SELECT 2'",
        "CREATE OR REPLACE VIEW itest_v AS SELECT id + 1 AS id FROM itest_t",
        "ALTER TYPE itest_art ADD VALUE 'b'",
        "ALTER SEQUENCE itest_t_id_seq INCREMENT BY 2",
        "ALTER TABLE itest_t ENABLE ROW LEVEL SECURITY",
        "CREATE POLICY itest_p ON itest_t USING (id > 0)",
        "GRANT SELECT ON itest_t TO PUBLIC",
        "ALTER TABLE itest_t SET UNLOGGED",
        "ALTER TABLE itest_t ALTER COLUMN n TYPE BIGINT",
        "ALTER TABLE itest_t DROP COLUMN n CASCADE",
    ):
        vorher = postgres.katalog_abdruck(wegwerf_schema)
        with wegwerf_schema.engine.begin() as c:
            c.execute(text(ddl))
        assert postgres.katalog_abdruck(wegwerf_schema) != vorher, ddl
