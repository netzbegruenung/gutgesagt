"""
Suchrueckmeldung gegen ein echtes PostgreSQL.

Service und Repository zusammen bis in die Tabelle: Senden legt eine Zeile ohne
Kennung an, die gezeigten Treffer kommen aus der JSON-Spalte unveraendert zurueck,
erledigt filtert und laesst sich zuruecknehmen, Admins loeschen einzeln, und die Frist
loescht nach 90 Tagen, offen oder erledigt. Die Migration darf zweimal laufen.

Jeder Test bekommt ein eigenes Schema und raeumt es wieder ab; Datenbank und
Schema kommen aus ``conftest.py`` (siehe ``postgres.py``).
"""

import uuid
from datetime import date
from unittest.mock import patch

import pytest
from sqlalchemy import inspect

from infrastructure.database.models import Base, SucheRueckmeldungZeile
from repositories.suche_rueckmeldung_repository import SucheRueckmeldungRepository
from services.suche_rueckmeldung_service import (
    GezeigterTreffer,
    SucheRueckmeldung,
    SucheRueckmeldungService,
)
from tests.integration import postgres
from tests.integration.postgres import Datenbank

MIGRATION = postgres.MIGRATIONEN / "2026-11-30-suche-rueckmeldung.sql"

HEUTE = date(2026, 11, 30)
GESTERN = date(2026, 11, 29)
# 90 Tage vor HEUTE: bleibt noch; der Tag davor geht.
LETZTER_TAG = date(2026, 9, 1)
ZU_ALT = date(2026, 8, 31)

pytestmark = pytest.mark.integration


@pytest.fixture
def neue_datenbank(postgres_url):
    with postgres.schema(postgres_url, "itest_sr") as db:
        Base.metadata.create_all(db.engine, tables=[SucheRueckmeldungZeile.__table__])
        yield db


def _service(db: Datenbank) -> SucheRueckmeldungService:
    with patch(
        "repositories.suche_rueckmeldung_repository.get_app_database",
        return_value=db,
    ):
        return SucheRueckmeldungService(SucheRueckmeldungRepository())


def _rueckmeldung(suchtext: str, markiert=None) -> SucheRueckmeldung:
    return SucheRueckmeldung(
        suchtext=suchtext,
        aussage_id="a1",
        aussage_text="Wärmepumpen sind zu teuer",
        themenfilter="energie",
        gezeigte_treffer=[
            GezeigterTreffer("b1", "beste", 0.81),
            GezeigterTreffer("b2", "weniger", None),
        ],
        markierter_treffer=markiert,
        freitext="ging um Verkehr",
    )


def test_senden_speichert_ohne_kennung_und_liest_treffer_zurueck(neue_datenbank):
    service = _service(neue_datenbank)
    service.senden(_rueckmeldung("waermepumpe teuer", "b2"), heute=HEUTE)

    spalten = {
        s["name"]
        for s in inspect(neue_datenbank.engine).get_columns(
            "suche_rueckmeldung", schema=neue_datenbank.schema
        )
    }
    assert spalten == {
        "id",
        "suchtext",
        "aussage_id",
        "aussage_text",
        "themenfilter",
        "gezeigte_treffer",
        "markierter_treffer",
        "freitext",
        "eingegangen_am",
        "erledigt",
    }
    [eintrag] = service.neueste()
    assert eintrag.suchtext == "waermepumpe teuer"
    assert eintrag.markierter_treffer == "b2"
    assert eintrag.eingegangen_am == HEUTE
    assert eintrag.erledigt is False
    assert eintrag.gezeigte_treffer == [
        {"beitrag_id": "b1", "gruppe": "beste", "score": 0.81},
        {"beitrag_id": "b2", "gruppe": "weniger", "score": None},
    ]


def _id(service: SucheRueckmeldungService, suchtext: str) -> uuid.UUID:
    return next(e.id for e in service.neueste() if e.suchtext == suchtext)


def test_erledigt_filtert_und_laesst_sich_zuruecknehmen(neue_datenbank):
    service = _service(neue_datenbank)
    service.senden(_rueckmeldung("offen"), heute=HEUTE)
    service.senden(_rueckmeldung("bearbeitet"), heute=GESTERN)
    bearbeitet = _id(service, "bearbeitet")

    assert service.erledigt_setzen(bearbeitet, True).erledigt is True
    assert [e.suchtext for e in service.neueste(erledigt=False)] == ["offen"]
    assert [e.suchtext for e in service.neueste(erledigt=True)] == ["bearbeitet"]
    assert [e.suchtext for e in service.neueste()] == ["offen", "bearbeitet"]

    assert service.erledigt_setzen(bearbeitet, False).erledigt is False
    assert service.neueste(erledigt=True) == []
    assert service.erledigt_setzen(uuid.uuid4(), True) is None


def test_einzeln_loeschen(neue_datenbank):
    service = _service(neue_datenbank)
    service.senden(_rueckmeldung("weg"), heute=HEUTE)
    service.senden(_rueckmeldung("bleibt"), heute=HEUTE)
    weg = _id(service, "weg")

    assert service.loeschen(weg) is True
    assert [e.suchtext for e in service.neueste()] == ["bleibt"]
    assert service.loeschen(weg) is False


def test_frist_90_tage_auch_fuer_erledigtes(neue_datenbank):
    service = _service(neue_datenbank)
    service.senden(_rueckmeldung("zu alt"), heute=ZU_ALT)
    service.erledigt_setzen(_id(service, "zu alt"), True)
    service.senden(_rueckmeldung("gerade noch"), heute=LETZTER_TAG)
    service.senden(_rueckmeldung("frisch"), heute=HEUTE)

    assert service.alte_loeschen(heute=HEUTE) == 1
    assert [e.suchtext for e in service.neueste()] == ["frisch", "gerade noch"]


def test_migration_legt_die_tabelle_an_und_darf_zweimal_laufen(postgres_url):
    with postgres.schema(postgres_url, "itest_sr") as db:
        postgres.migration(db, MIGRATION)
        postgres.migration(db, MIGRATION)

        _service(db).senden(_rueckmeldung("nach der Migration"), heute=HEUTE)

        assert [e.suchtext for e in _service(db).neueste()] == ["nach der Migration"]
