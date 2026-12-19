"""
Erster Weg je Kampagnenwort und Tag gegen ein echtes PostgreSQL: Upsert je Wort, Tag und
Schritt, auch gleichzeitig; die Tabelle hat nur Wort, Tag, Schritt und Zahl; Summen ueber
das Fenster; die Frist loescht alte Tage.
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import text

from infrastructure.database.models import Base, ErsterWegJeTag
from repositories.erster_weg_repository import ErsterWegRepository
from services.erster_weg_service import ErsterWegService, ErsterWegSumme

pytestmark = pytest.mark.integration

TAG = date(2026, 12, 19)


@pytest.fixture
def db(wegwerf_schema):
    Base.metadata.create_all(wegwerf_schema.engine, tables=[ErsterWegJeTag.__table__])
    return wegwerf_schema


def test_summen_je_wort_und_schritt_ueber_die_tage(db):
    dienst = ErsterWegService(ErsterWegRepository(db))
    for tag in range(5):
        dienst.zaehlen("g1", "gesucht", heute=TAG - timedelta(days=tag))
    dienst.zaehlen("g1", "perle_ueben", heute=TAG)
    # ausserhalb des Fensters von 30 Tagen
    dienst.zaehlen("g1", "gesucht", heute=TAG - timedelta(days=30))

    assert dienst.summen(heute=TAG) == [
        ErsterWegSumme(k="g1", schritt="perle_ueben", anzahl=None),
        ErsterWegSumme(k="g1", schritt="gesucht", anzahl=5),
    ]


def test_gleichzeitig_geht_nichts_verloren(db):
    repository = ErsterWegRepository(db)
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(lambda _: repository.zaehlen("g1", "kopiert", TAG), range(40)))

    assert repository.summen(TAG) == [("g1", "kopiert", 40)]


def test_nur_wort_tag_schritt_und_zahl(db):
    with db.get_session() as s:
        spalten = {
            zeile[0]
            for zeile in s.execute(
                text(
                    "SELECT column_name FROM information_schema.columns"
                    " WHERE table_name = 'erster_weg_je_tag'"
                    " AND table_schema = current_schema()"
                )
            )
        }

    assert spalten == {"k", "tag", "schritt", "anzahl"}


def test_frist_loescht_tage_vor_der_grenze(db):
    repository = ErsterWegRepository(db)
    repository.zaehlen("bdk", "gesucht", TAG - timedelta(days=366))
    repository.zaehlen("bdk", "gesucht", TAG - timedelta(days=365))

    grenze = datetime.combine(
        TAG - timedelta(days=365), datetime.min.time(), timezone.utc
    )
    assert repository.loeschen_vor(grenze) == 1
    assert repository.summen(TAG - timedelta(days=400)) == [("bdk", "gesucht", 1)]
