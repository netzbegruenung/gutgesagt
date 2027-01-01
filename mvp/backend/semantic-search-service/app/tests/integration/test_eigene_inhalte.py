"""
Loeschablauf gegen ein echtes PostgreSQL: Saetze und Uebungen ganz loeschen,
Bestaetigung und Vermerk, Loeschauftrag und person_loeschen.sql.
"""

import uuid
from datetime import date, datetime, timezone

import pytest
from sqlalchemy import text

from infrastructure.database.models import (
    HaeppchenZeile,
    LoeschAdminZaehlerZeile,
    LoeschantragZeile,
    LoeschBestaetigungZeile,
    LoeschVermerkZeile,
    Satz,
    SucheRueckmeldungZeile,
    UebungEinreichungZeile,
)
from repositories.eigene_inhalte_repository import EigeneInhalteRepository
from repositories.loeschauftrag_repository import LoeschauftragRepository
from repositories.uebung_einreichung_repository import UebungEinreichungRepository
from tests.integration import postgres
from tests.integration.test_loeschkommando import (  # noqa: F401 (Fixtures)
    ANDERE,
    PERSON,
    SATZ_DER_ANDEREN,
    SATZ_DER_PERSON,
    _destilled_by,
    _loeschen,
    _saetze,
    datenbank,
    einwuerfe,
)

pytestmark = pytest.mark.integration

JETZT = datetime(2026, 12, 24, 12, 0, tzinfo=timezone.utc)
MIGRATION = postgres.MIGRATIONEN / "2026-12-24-loeschablauf.sql"
WOCHE = date(2026, 12, 21)


@pytest.fixture
def repository(datenbank):
    return EigeneInhalteRepository(datenbank)


def _satz_id(datenbank, einwurf, user_id):
    with datenbank.get_session() as s:
        return (
            s.query(Satz.id).filter_by(raw_input_id=einwurf, user_id=user_id).scalar()
        )


def _einreichung(datenbank, status, user_id=PERSON, woche=None):
    kennung = str(uuid.uuid4())
    with datenbank.get_session() as s:
        s.add(
            UebungEinreichungZeile(
                id=kennung,
                user_id=user_id,
                art="antworten",
                inhalt={"aussage": "Eine Aussage"},
                status=status,
                eingereicht_am=JETZT,
                woche=woche,
            )
        )
    return kennung


def _zahl(datenbank, zeile):
    with datenbank.get_session() as s:
        return s.query(zeile).count()


class TestSaetze:
    def test_liste_und_nur_eigene_loeschbar(self, datenbank, repository, einwuerfe):
        (satz,) = repository.saetze(PERSON)
        assert (satz.satz, satz.einwurf) == (SATZ_DER_PERSON, "ein Fundstueck")
        fremd = _satz_id(datenbank, einwuerfe.fremd, ANDERE)

        assert repository.satz_loeschen(fremd, PERSON) is False
        assert repository.satz_loeschen(satz.id, PERSON) is True

        assert set(_saetze(datenbank, einwuerfe.fremd)) == {SATZ_DER_ANDEREN}
        assert _destilled_by(datenbank, einwuerfe.fremd) != PERSON
        assert repository.satz_loeschen(satz.id, PERSON) is False

    def test_einwuerfe_nur_eigene(self, repository, einwuerfe):
        assert [w.id for w in repository.einwuerfe(PERSON)] == [einwuerfe.eigen]


class TestUebungen:
    def test_erschienene_ganz_loeschen_nimmt_das_haeppchen_mit(self, datenbank):
        with datenbank.get_session() as s:
            s.add(
                HaeppchenZeile(
                    woche=WOCHE,
                    art="antworten",
                    inhalt={},
                    geaendert_am=JETZT,
                    eingereicht=True,
                )
            )
        einreichungen = UebungEinreichungRepository(datenbank)
        kennung = _einreichung(datenbank, "erschienen", woche=WOCHE)

        assert einreichungen.loeschen_ganz(kennung, ANDERE) is False
        assert einreichungen.loeschen_ganz(kennung, PERSON) is True

        assert _zahl(datenbank, HaeppchenZeile) == 0
        assert _zahl(datenbank, UebungEinreichungZeile) == 0

    def test_widerruf_behaelt_erschienene_bis_zum_auftrag(self, datenbank):
        einreichungen = UebungEinreichungRepository(datenbank)
        erschienen = _einreichung(datenbank, "erschienen", woche=WOCHE)
        _einreichung(datenbank, "offen")

        einreichungen.loeschen_nicht_erschienene(PERSON)
        assert [e.id for e in einreichungen.von(PERSON)] == [erschienen]

        auftraege = LoeschauftragRepository(datenbank)
        auftraege.anlegen(PERSON)
        (auftrag,) = auftraege.offene()
        auftraege.ausfuehren(auftrag)
        assert einreichungen.von(PERSON) == []


class TestBestaetigung:
    def test_merken_zaehlt_dazu_und_beginnt_nach_dem_auftrag_neu(self, repository):
        repository.merken(PERSON, "widerruf", 2)
        repository.merken(
            PERSON,
            "widerruf",
            1,
            fassung="f",
            bestaetigt_am=JETZT,
            behalten=4,
            stand=["a"],
        )
        zeile = repository.bestaetigung(PERSON, "widerruf")
        assert (zeile.geloescht, zeile.behalten, zeile.stand) == (3, 4, ["a"])

        repository.stand_leeren(PERSON, "widerruf")
        zeile = repository.bestaetigung(PERSON, "widerruf")
        assert (zeile.stand, zeile.geloescht) == (None, 3)

        repository.merken(PERSON, "widerruf", 1)
        assert repository.bestaetigung(PERSON, "widerruf").geloescht == 1

    def test_vermerk_ohne_person(self, datenbank, repository):
        auftrag = uuid.uuid4()
        repository.admin_zaehlen(auftrag)
        repository.admin_zaehlen(auftrag)
        assert repository.admin_zahl(auftrag) == 2

        repository.vermerken("widerruf", "durchgesehen", 2, auftrag)

        assert repository.admin_zahl(auftrag) == 0
        with datenbank.get_session() as s:
            (vermerk,) = s.query(LoeschVermerkZeile).all()
            assert (vermerk.art, vermerk.geloescht) == ("durchgesehen", 2)
        repository.vermerke_loeschen_vor(date(2099, 1, 1))
        assert _zahl(datenbank, LoeschVermerkZeile) == 0


def test_aussage_reste_lassen_die_rueckmeldung_stehen(datenbank, repository):
    aussage = uuid.uuid4()
    with datenbank.get_session() as s:
        s.add(
            SucheRueckmeldungZeile(
                suchtext="Suche",
                aussage_id=str(aussage),
                aussage_text="Wortlaut der Aussage",
                gezeigte_treffer=[],
                freitext="von jemand anderem",
                eingegangen_am=JETZT.date(),
            )
        )

    repository.aussage_reste(aussage)

    with datenbank.get_session() as s:
        (zeile,) = s.query(SucheRueckmeldungZeile).all()
        assert (zeile.aussage_text, zeile.freitext) == (None, "von jemand anderem")


def test_person_loeschen_sql(datenbank, repository):
    repository.merken(PERSON, "konto", 3, fassung="f", bestaetigt_am=JETZT, stand=["a"])
    with datenbank.get_session() as s:
        antrag = LoeschantragZeile(user_id=PERSON, beantragt_am=JETZT, frist=JETZT)
        s.add(antrag)
        s.flush()
        antrag_id = antrag.id
    repository.admin_zaehlen(antrag_id)

    _loeschen(datenbank, pruefung="bestaetigt")
    _loeschen(datenbank, pruefung="bestaetigt")

    assert _zahl(datenbank, LoeschBestaetigungZeile) == 0
    assert _zahl(datenbank, LoeschAdminZaehlerZeile) == 0
    with datenbank.get_session() as s:
        (vermerk,) = s.query(LoeschVermerkZeile).all()
        assert (vermerk.anlass, vermerk.art, vermerk.geloescht) == (
            "konto",
            "bestaetigt",
            4,
        )


def _antrag(datenbank):
    with datenbank.get_session() as s:
        s.add(LoeschantragZeile(user_id=PERSON, beantragt_am=JETZT, frist=JETZT))


@pytest.mark.parametrize(
    "pruefung, grund",
    [
        ("fehlt", "abbruch_pruefung_fehlt_oder_unbekannt"),
        ("ja", "abbruch_pruefung_fehlt_oder_unbekannt"),
        ("bestaetigt", "abbruch_keine_bestaetigung_zum_antrag"),
    ],
)
def test_person_loeschen_sql_ohne_pruefung_bricht_ab(
    datenbank, repository, pruefung, grund
):
    _antrag(datenbank)
    # Nur teilweise gelungen: keine Bestaetigung
    repository.merken(PERSON, "konto", 1)

    with pytest.raises(Exception, match=grund):
        _loeschen(datenbank, pruefung=pruefung)

    assert _zahl(datenbank, LoeschBestaetigungZeile) == 1
    assert _zahl(datenbank, LoeschVermerkZeile) == 0


def test_person_loeschen_sql_vermerkt_durchsicht_trotz_bestaetigung(
    datenbank, repository
):
    """Texte kamen nach der Bestaetigung dazu: Der Admin hat durchgesehen."""
    _antrag(datenbank)
    repository.merken(PERSON, "konto", 1, fassung="f", bestaetigt_am=JETZT, stand=[])

    _loeschen(datenbank, pruefung="durchgesehen")

    with datenbank.get_session() as s:
        (vermerk,) = s.query(LoeschVermerkZeile).all()
        assert vermerk.art == "durchgesehen"


def test_migration_passt_zum_modell(datenbank):
    """Das Skript legt an, was create_all anlegt, und laesst sich wiederholen."""
    namen = ("loesch_bestaetigungen", "loesch_admin_zaehler", "loesch_vermerke")
    spalten = text(
        "SELECT table_name, column_name, data_type, is_nullable"
        " FROM information_schema.columns WHERE table_schema = :schema"
        " AND table_name = ANY(:namen) ORDER BY 1, 2"
    )
    werte = {"schema": datenbank.schema, "namen": list(namen)}
    with datenbank.engine.connect().execution_options(
        isolation_level="AUTOCOMMIT"
    ) as c:
        vorher = c.execute(spalten, werte).all()
        for name in namen:
            c.execute(text(f"DROP TABLE {name}"))
        for _ in range(2):
            for anweisung in postgres.anweisungen(
                MIGRATION.read_text(encoding="utf-8")
            ):
                c.execute(text(anweisung))
        assert c.execute(spalten, werte).all() == vorher
