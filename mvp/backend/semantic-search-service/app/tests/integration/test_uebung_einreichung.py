"""
Uebungen einreichen gegen ein echtes PostgreSQL: Warteschlange, Grenze offener
Einreichungen, Loeschen und die Migration.
"""

from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import text

from repositories.haeppchen_repository import HaeppchenRepository
from repositories.uebung_einreichung_repository import UebungEinreichungRepository
from services.haeppchen_service import STARTINHALT, HaeppchenService
from services.uebung_einreichung_service import (
    EinreichungKonflikt,
    UebungEinreichungService,
)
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
    # Nachgerueckt, nicht gepflegt; bleibt nach dem Loeschen der Person so
    haeppchen.setzen(MONTAG, "einladen", STARTINHALT["einladen"])
    repo.loeschen_fuer_person("anna-1")
    assert haeppchen.eingereichte_bis(MONTAG) == {(MONTAG, "antworten")}


def test_zurueckziehen_nimmt_das_haeppchen_mit(datenbank):
    repo = UebungEinreichungRepository(datenbank)
    haeppchen = HaeppchenRepository(datenbank)
    kennung = _freigegeben(repo, PERSON, VORHER)
    repo.nachruecken(MONTAG, ["antworten"], GRENZE)

    assert repo.zurueckziehen(kennung, status="abgelehnt", grund="fakten") is True
    assert repo.zurueckziehen(kennung, status="abgelehnt", grund="fakten") is False
    assert haeppchen.fuer_woche(MONTAG) == {}
    # Die Person sieht sie weiter unter "Deine Übungen", mit dem Grund
    assert [(e.id, e.status, e.grund) for e in repo.von(PERSON)] == [
        (kennung, "abgelehnt", "fakten")
    ]


def test_zurueckziehen_nimmt_auch_ein_korrigiertes_haeppchen_mit(datenbank):
    repo = UebungEinreichungRepository(datenbank)
    haeppchen = HaeppchenRepository(datenbank)
    kennung = _freigegeben(repo, PERSON, VORHER)
    repo.nachruecken(MONTAG, ["antworten"], GRENZE)
    korrigiert = {**STARTINHALT["antworten"], "regel": "Korrigiert"}
    haeppchen.setzen(MONTAG, "antworten", korrigiert)
    haeppchen.freigeben(MONTAG, "antworten")

    assert repo.zurueckziehen(kennung, status="abgelehnt", grund="fakten") is True
    assert haeppchen.ab(MONTAG) == []


@pytest.mark.parametrize("ersatz", ["gepflegt", "eingereicht"])
def test_zurueckziehen_laesst_ein_anderes_an_derselben_stelle(datenbank, ersatz):
    repo = UebungEinreichungRepository(datenbank)
    haeppchen = HaeppchenRepository(datenbank)
    kennung = _freigegeben(repo, PERSON, VORHER)
    repo.nachruecken(MONTAG, ["antworten"], GRENZE)
    haeppchen.loeschen(MONTAG, "antworten")
    if ersatz == "gepflegt":
        haeppchen.setzen(MONTAG, "antworten", STARTINHALT["antworten"])
    else:
        _freigegeben(repo, "anna-1", VORHER)
        assert repo.nachruecken(MONTAG, ["antworten"], GRENZE) == 1

    assert repo.zurueckziehen(kennung, status="abgelehnt", grund="fakten") is True
    assert [(w, a) for w, a, _ in haeppchen.ab(MONTAG)] == [(MONTAG, "antworten")]


def test_nach_kontoloeschung_vergangene_woche_loeschbar(datenbank):
    repo = UebungEinreichungRepository(datenbank)
    h = HaeppchenRepository(datenbank)
    _freigegeben(repo, PERSON, VORHER)
    repo.nachruecken(MONTAG, ["antworten"], GRENZE)
    repo.loeschen_fuer_person(PERSON)
    dienst = HaeppchenService(
        h.fuer_woche,
        h.ab,
        h.inhalte_bis,
        h.setzen,
        h.loeschen,
        heute=lambda: MONTAG + timedelta(days=8),
        freigegebene_bis=h.freigegebene_bis,
        eingereichte_bis=h.eingereichte_bis,
    )
    # Als Ersatz noch zu sehen, mit der Woche, aus der er stammt
    assert [x.ersatz_aus for x in dienst.aktuelle()[0]] == [MONTAG]
    assert [x.woche for x in dienst.eingereichte_fruehere()] == [MONTAG]

    dienst.loeschen(MONTAG, "antworten")
    assert dienst.aktuelle()[0] == []
    assert dienst.eingereichte_fruehere() == []


def test_listen_blaettern_und_zaehlen(datenbank):
    repo = UebungEinreichungRepository(datenbank)
    alle = [_freigegeben(repo, PERSON, VORHER) for _ in range(3)]

    seiten = [e.id for ab in (0, 2) for e in repo.mit_status("freigegeben", 2, ab=ab)]
    assert sorted(seiten) == sorted(alle)
    assert repo.anzahl_je_status() == {"freigegeben": 3}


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


def test_freigabe_zaehlt_einmal_einreichen_und_ablehnen_nie(datenbank):
    """Grundlage fuer Punkte und Meilenstein (``freigabetage``)."""
    repo = UebungEinreichungRepository(datenbank)
    dienst = UebungEinreichungService(repo, jetzt=lambda: VORHER)
    genommen, abgelehnt = (
        dienst.einreichen(PERSON, "antworten", STARTINHALT["antworten"], None)
        for _ in range(2)
    )
    assert dienst.freigabetage(PERSON) == []

    dienst.ablehnen("anna-1", abgelehnt, "ton")
    assert dienst.freigabetage(PERSON) == []

    dienst.freigeben("anna-1", genommen)
    with pytest.raises(EinreichungKonflikt):
        dienst.freigeben("anna-1", genommen)
    assert dienst.freigabetage(PERSON) == [VORHER.date()]
    # Das Erscheinen zaehlt nicht noch einmal
    repo.nachruecken(MONTAG, ["antworten"], GRENZE)
    assert dienst.freigabetage(PERSON) == [VORHER.date()]
    assert dienst.freigabetage("anna-1") == []


def test_migration_legt_dasselbe_schema_an_und_ist_wiederholbar(datenbank):
    with datenbank.engine.begin() as c:
        c.execute(text("DROP TABLE uebung_einreichungen"))
        c.execute(text("ALTER TABLE haeppchen DROP COLUMN eingereicht"))
    postgres.migration(datenbank, MIGRATION)
    postgres.migration(datenbank, MIGRATION)

    assert _freigegeben(UebungEinreichungRepository(datenbank), PERSON, VORHER)
