"""
Rangliste miteinander gegen ein echtes PostgreSQL: Einwilligungen, Herausforderungen
mit ihren Grenzen, Widerruf, Loeschen, Blockierung in beide Richtungen und die Migration.
"""

import uuid
from datetime import date, datetime, timezone

import pytest
from sqlalchemy import text

from domain.miteinander import EINLADUNGEN_JE_WOCHE, Freigabe
from infrastructure.database.models import TeamMitgliedschaftZeile
from repositories.blockierung_repository import BlockierungRepository
from repositories.miteinander_repository import MiteinanderRepository, NichtMoeglich
from repositories.team_repository import TeamRepository
from tests.integration import postgres
from tests.integration.test_loeschkommando import (  # noqa: F401 (Fixtures)
    PERSON,
    datenbank,
)

MIGRATION = postgres.MIGRATIONEN / "2026-12-22-rangliste-miteinander.sql"
WOCHE = date(2026, 12, 21)
FRAGEN = ["f1", "f2", "f3"]

pytestmark = pytest.mark.integration


@pytest.fixture
def repo(datenbank):
    return MiteinanderRepository(datenbank)


@pytest.fixture
def runde(repo):
    """Alle Beteiligten nehmen Herausforderungen an."""
    for kennung in (PERSON, "anna-1", "bo-1", "noch-wer", "p0", "p1", "p2"):
        repo.zustimmen(kennung, Freigabe.HERAUSFORDERUNG, "w")
    return repo


def _mitglied(datenbank, konto, nummer, team="BDK") -> uuid.UUID:
    kennung = uuid.uuid4()
    with datenbank.get_session() as s:
        s.add(
            TeamMitgliedschaftZeile(
                id=kennung,
                konto_kennung=konto,
                team_name=team,
                saison="2026",
                nummer=nummer,
                eingetreten_am=WOCHE,
                einwilligung_kennung="team-2026-11-28",
                einwilligung_zeitpunkt=datetime.now(timezone.utc),
            )
        )
    return kennung


def test_ja_und_nein_mit_neuer_adresse_je_ja(repo, datenbank):
    repo.zuruecknehmen(PERSON, Freigabe.KLEIN)
    assert repo.eigene_ja(PERSON) == {}
    with datenbank.get_session() as s:
        assert s.execute(text("SELECT count(*) FROM rangliste_freigaben")).scalar() == 0

    repo.zustimmen(PERSON, Freigabe.KLEIN, "w1")
    erste = repo.freigegeben(Freigabe.KLEIN)
    repo.zuruecknehmen(PERSON, Freigabe.KLEIN)
    assert repo.freigegeben(Freigabe.KLEIN) == {}
    repo.zustimmen(PERSON, Freigabe.KLEIN, "w1")

    assert repo.eigene_ja(PERSON) == {Freigabe.KLEIN: "w1"}
    assert repo.freigegeben(Freigabe.KLEIN) != erste
    assert repo.freigegeben(Freigabe.HERAUSFORDERUNG) == {}


def test_team_nur_eigene_mitgliedschaft_und_weg_mit_dem_verlassen(repo, datenbank):
    meine = _mitglied(datenbank, PERSON, 1)
    fremde = _mitglied(datenbank, "anna-1", 2)

    assert repo.team_antworten(PERSON, fremde, True, "w") is False
    assert repo.team_antworten(PERSON, meine, True, "w") is True
    assert list(repo.team_freigegeben("BDK", "2026")) == [PERSON]
    assert [(t.team_name, t.ja) for t in repo.eigene_teams(PERSON)] == [("BDK", True)]

    assert repo.team_antworten(PERSON, meine, False, "w") is True
    assert repo.team_freigegeben("BDK", "2026") == {}
    repo.team_antworten(PERSON, meine, True, "w")
    assert TeamRepository(datenbank).verlassen(PERSON, meine)
    with datenbank.get_session() as s:
        zeilen = s.execute(text("SELECT count(*) FROM team_rangliste_freigaben"))
        assert zeilen.scalar() == 0


def test_teamname_je_ja_neu_je_team_eigen_und_nie_aus_der_rangliste(
    repo, datenbank, monkeypatch
):
    import repositories.miteinander_repository as modul
    from repositories.rangliste_einwilligung_repository import (
        RanglisteEinwilligungRepository,
    )

    RanglisteEinwilligungRepository(datenbank).antworten(
        PERSON, True, False, "rangliste-2026-12-09", "Flinke Amsel 42"
    )
    vergeben = []
    echt = modul.neuer_ranglistenname
    monkeypatch.setattr(
        modul,
        "neuer_ranglistenname",
        lambda namen: vergeben.append(set(namen)) or echt(namen),
    )
    bdk = _mitglied(datenbank, PERSON, 1)
    ulm = _mitglied(datenbank, PERSON, 1, team="Ulm")
    repo.team_antworten(PERSON, bdk, True, "w")
    repo.team_antworten(PERSON, ulm, True, "w")

    erster = repo.team_freigegeben("BDK", "2026")[PERSON].name
    assert repo.team_freigegeben("Ulm", "2026")[PERSON].name != erster
    assert "Flinke Amsel 42" in vergeben[0] and erster in vergeben[1]

    zeilen = RanglisteEinwilligungRepository(datenbank).vergebene_namen()
    assert erster in zeilen

    repo.team_antworten(PERSON, bdk, False, "w")
    with datenbank.get_session() as s:
        namen = s.execute(
            text("SELECT name FROM team_rangliste_freigaben WHERE NOT ja")
        ).scalars()
        assert list(namen) == [None]
    repo.team_antworten(PERSON, bdk, True, "w")
    assert repo.team_freigegeben("BDK", "2026")[PERSON].name


def test_je_paar_und_woche_nur_eine_in_beiden_richtungen(runde):
    runde.einladen(PERSON, "anna-1", WOCHE, "energie", FRAGEN)

    for von, an in ((PERSON, "anna-1"), ("anna-1", PERSON)):
        with pytest.raises(NichtMoeglich):
            runde.einladen(von, an, WOCHE, "energie", FRAGEN)
    runde.einladen(PERSON, "anna-1", date(2026, 12, 28), "energie", FRAGEN)


def test_grenze_der_einladungen_je_woche(runde):
    for i in range(EINLADUNGEN_JE_WOCHE):
        runde.einladen(PERSON, f"p{i}", WOCHE, "energie", FRAGEN)

    with pytest.raises(NichtMoeglich):
        runde.einladen(PERSON, "noch-wer", WOCHE, "energie", FRAGEN)


def test_annehmen_nur_eingeladene_und_nur_eine_zugleich(runde):
    runde.einladen("anna-1", PERSON, WOCHE, "energie", FRAGEN)
    runde.einladen("bo-1", PERSON, WOCHE, "energie", FRAGEN)
    erste, zweite = runde.der_woche(PERSON, WOCHE)

    assert runde.beantworten("anna-1", erste.id, WOCHE, True) is False
    assert runde.beantworten(PERSON, erste.id, date(2026, 12, 28), True) is False
    assert runde.beantworten(PERSON, erste.id, WOCHE, True, {"anna-1"}) is False
    assert runde.beantworten(PERSON, erste.id, WOCHE, True) is True
    with pytest.raises(NichtMoeglich):
        runde.beantworten(PERSON, zweite.id, WOCHE, True)
    assert runde.beantworten(PERSON, zweite.id, WOCHE, False) is True
    # Schon beantwortet
    assert runde.beantworten(PERSON, zweite.id, WOCHE, False) is False
    angenommen, abgelehnt = runde.der_woche(PERSON, WOCHE)
    assert angenommen.angenommen_am and not angenommen.abgelehnt_am
    assert abgelehnt.abgelehnt_am and not abgelehnt.angenommen_am


def test_laufende_mit_blockierter_person_sperrt_nicht(runde):
    runde.einladen("anna-1", PERSON, WOCHE, "energie", FRAGEN)
    runde.beantworten(PERSON, runde.der_woche(PERSON, WOCHE)[0].id, WOCHE, True)

    with pytest.raises(NichtMoeglich):
        runde.einladen(PERSON, "bo-1", WOCHE, "energie", FRAGEN)
    runde.einladen(PERSON, "bo-1", WOCHE, "energie", FRAGEN, {"anna-1"})


def test_annehmen_trotz_laufender_der_einladenden_mit_einer_blockierten(runde):
    runde.einladen("anna-1", "bo-1", WOCHE, "energie", FRAGEN)
    runde.beantworten("bo-1", runde.der_woche("bo-1", WOCHE)[0].id, WOCHE, True)
    runde.einladen("anna-1", PERSON, WOCHE, "energie", FRAGEN, {"bo-1"})
    einladung = runde.der_woche(PERSON, WOCHE)[0].id

    with pytest.raises(NichtMoeglich):
        runde.beantworten(PERSON, einladung, WOCHE, True)
    assert runde.beantworten(PERSON, einladung, WOCHE, True, (), {"bo-1"}) is True


def test_annehmen_nimmt_die_uebrigen_einladungen_beider_mit(runde):
    for an in (PERSON, "p0", "p1"):
        runde.einladen("anna-1", an, WOCHE, "energie", FRAGEN)
    runde.einladen("bo-1", "anna-1", WOCHE, "energie", FRAGEN)
    runde.beantworten("p0", runde.der_woche("p0", WOCHE)[0].id, WOCHE, False)

    runde.beantworten(PERSON, runde.der_woche(PERSON, WOCHE)[0].id, WOCHE, True)

    # Offene und abgelehnte gleich; die an anna-1 bleibt, sonst merkte bo-1 es
    assert {h.gegenueber("anna-1") for h in runde.der_woche("anna-1", WOCHE)} == {
        PERSON,
        "bo-1",
    }


def test_einladen_nur_wenn_beide_noch_zustimmen(runde):
    runde.zuruecknehmen("anna-1", Freigabe.HERAUSFORDERUNG)

    for von, an in ((PERSON, "anna-1"), ("anna-1", PERSON)):
        with pytest.raises(NichtMoeglich):
            runde.einladen(von, an, WOCHE, "energie", FRAGEN)
    assert runde.anzahl() == 0


def test_zweites_ja_laesst_das_geltende_stehen(repo, datenbank):
    meine = _mitglied(datenbank, PERSON, 1)

    def ja():
        repo.zustimmen(PERSON, Freigabe.KLEIN, "w")
        repo.team_antworten(PERSON, meine, True, "w")
        return repo.freigegeben(Freigabe.KLEIN), repo.team_freigegeben("BDK", "2026")

    assert ja() == ja()

    repo.zustimmen(PERSON, Freigabe.KLEIN, "w2")
    assert repo.eigene_ja(PERSON) == {Freigabe.KLEIN: "w2"}


def test_nein_loescht_herausforderungen_beider_richtungen(runde):
    runde.zustimmen(PERSON, Freigabe.HERAUSFORDERUNG, "w")
    runde.einladen(PERSON, "anna-1", WOCHE, "energie", FRAGEN)
    runde.einladen("bo-1", PERSON, WOCHE, "energie", FRAGEN)
    runde.einladen("bo-1", "anna-1", WOCHE, "energie", FRAGEN)

    runde.zuruecknehmen(PERSON, Freigabe.KLEIN)
    assert runde.anzahl() == 3
    runde.zuruecknehmen(PERSON, Freigabe.HERAUSFORDERUNG)

    assert runde.anzahl() == 1
    assert runde.der_woche(PERSON, WOCHE) == []


def test_alles_zuruecknehmen(repo, datenbank):
    meine = _mitglied(datenbank, PERSON, 1)
    andere = _mitglied(datenbank, "anna-1", 2)
    for konto, mitgliedschaft in ((PERSON, meine), ("anna-1", andere)):
        repo.team_antworten(konto, mitgliedschaft, True, "w")
        for art in (Freigabe.KLEIN, Freigabe.HERAUSFORDERUNG):
            repo.zustimmen(konto, art, "w")
    repo.einladen("anna-1", PERSON, WOCHE, "energie", FRAGEN)

    repo.alles_zuruecknehmen(PERSON)

    assert repo.eigene_ja(PERSON) == {}
    assert list(repo.team_freigegeben("BDK", "2026")) == ["anna-1"]
    assert len(repo.eigene_ja("anna-1")) == 2
    assert repo.anzahl() == 0


def test_vergangene_wochen_gehen(runde):
    runde.einladen(PERSON, "anna-1", date(2026, 12, 14), "energie", FRAGEN)
    runde.einladen(PERSON, "anna-1", WOCHE, "energie", FRAGEN)

    montag = datetime(2026, 12, 21, tzinfo=timezone.utc)
    assert runde.loeschen_vor(montag) == 1
    assert len(runde.der_woche(PERSON, WOCHE)) == 1


def test_blockierungen_in_beide_richtungen(datenbank):
    blockierungen = BlockierungRepository(datenbank)
    blockierungen.blockieren(PERSON, "anna-1")
    blockierungen.blockieren("bo-1", PERSON)
    blockierungen.blockieren("bo-1", "anna-1")

    assert blockierungen.in_beide_richtungen(PERSON) == {"anna-1", "bo-1"}
    assert blockierungen.in_beide_richtungen("niemand") == frozenset()


def test_migration_legt_dasselbe_schema_an_und_ist_wiederholbar(datenbank):
    with datenbank.engine.begin() as c:
        c.execute(
            text(
                "DROP TABLE rangliste_freigaben, team_rangliste_freigaben,"
                " herausforderungen"
            )
        )
    postgres.migration(datenbank, MIGRATION)
    postgres.migration(datenbank, MIGRATION)

    repo = MiteinanderRepository(datenbank)
    repo.zustimmen(PERSON, Freigabe.KLEIN, "w")
    repo.team_antworten(PERSON, _mitglied(datenbank, PERSON, 1), True, "w")
    for kennung in (PERSON, "anna-1"):
        repo.zustimmen(kennung, Freigabe.HERAUSFORDERUNG, "w")
    repo.einladen(PERSON, "anna-1", WOCHE, "energie", FRAGEN)
    assert repo.anzahl() == 1
