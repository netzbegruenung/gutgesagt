"""
Uebungen einreichen gegen ein echtes PostgreSQL: Warteschlange, Grenze offener
Einreichungen, Loeschen und die Migration.
"""

from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import text

from repositories.haeppchen_repository import HaeppchenRepository
from repositories.uebung_einreichung_repository import UebungEinreichungRepository
from services.haeppchen_service import STARTINHALT
from tests.integration import postgres
from tests.integration.test_loeschkommando import (  # noqa: F401 (Fixtures)
    PERSON,
    datenbank,
)

MIGRATION = postgres.MIGRATIONEN / "2026-12-23-uebung-einreichungen.sql"
MONTAG = date(2026, 12, 21)
VORHER = datetime(2026, 12, 18, tzinfo=timezone.utc)
GRENZE = datetime(2026, 12, 21, tzinfo=timezone.utc)

pytestmark = pytest.mark.integration


def _freigegeben(repo, person, wann, vorgezogen=False):
    kennung = repo.anlegen(
        person, "antworten", STARTINHALT["antworten"], None, hoechstens_offen=5
    )
    repo.aendern(
        kennung,
        ("offen",),
        status="freigegeben",
        entschieden_am=wann,
        vorgezogen=vorgezogen,
    )
    return kennung


def test_je_woche_und_art_eine_vorgezogene_zuerst(datenbank):
    repo = UebungEinreichungRepository(datenbank)
    haeppchen = HaeppchenRepository(datenbank)
    alt = _freigegeben(repo, PERSON, VORHER)
    vor = _freigegeben(repo, "anna-1", VORHER + timedelta(hours=1), vorgezogen=True)
    neu = _freigegeben(repo, "anna-1", GRENZE + timedelta(hours=1))

    assert repo.nachruecken(MONTAG, ["antworten"], GRENZE) == 1
    assert repo.nachruecken(MONTAG, ["antworten"], GRENZE) == 0

    assert repo.holen(vor).status == "erschienen"
    assert repo.holen(alt).status == "freigegeben"
    assert repo.holen(neu).status == "freigegeben"
    assert list(haeppchen.fuer_woche(MONTAG)) == ["antworten"]


def test_zurueckziehen_nimmt_das_haeppchen_mit(datenbank):
    repo = UebungEinreichungRepository(datenbank)
    haeppchen = HaeppchenRepository(datenbank)
    kennung = _freigegeben(repo, PERSON, VORHER)
    repo.nachruecken(MONTAG, ["antworten"], GRENZE)

    assert repo.zurueckziehen(kennung, status="abgelehnt", grund="fakten") is True
    assert repo.zurueckziehen(kennung, status="abgelehnt", grund="fakten") is False
    assert haeppchen.fuer_woche(MONTAG) == {}


def test_ein_entwurf_der_woche_bleibt_stehen(datenbank):
    repo = UebungEinreichungRepository(datenbank)
    haeppchen = HaeppchenRepository(datenbank)
    haeppchen.setzen(MONTAG, "antworten", STARTINHALT["antworten"])
    kennung = _freigegeben(repo, PERSON, VORHER)

    assert repo.nachruecken(MONTAG, ["antworten"], GRENZE) == 0
    assert repo.holen(kennung).status == "freigegeben"


def test_grenze_offener_und_loeschen(datenbank):
    repo = UebungEinreichungRepository(datenbank)
    erste = repo.anlegen(PERSON, "antworten", {}, None, hoechstens_offen=1)
    assert erste is not None
    assert repo.anlegen(PERSON, "antworten", {}, None, hoechstens_offen=1) is None

    assert repo.zuruecknehmen(erste, "anna-1") is False
    repo.aendern(erste, ("offen",), status="abgelehnt", entschieden_am=VORHER)
    assert repo.abgelehnte_loeschen_vor(GRENZE) == 1
    _freigegeben(repo, PERSON, VORHER)
    assert len(repo.freigabezeiten(PERSON)) == 1
    repo.loeschen_fuer_person(PERSON)
    assert repo.gibt_es() is False


def test_migration_legt_dasselbe_schema_an_und_ist_wiederholbar(datenbank):
    with datenbank.engine.begin() as c:
        c.execute(text("DROP TABLE uebung_einreichungen"))
    postgres.migration(datenbank, MIGRATION)
    postgres.migration(datenbank, MIGRATION)

    assert _freigegeben(UebungEinreichungRepository(datenbank), PERSON, VORHER)
