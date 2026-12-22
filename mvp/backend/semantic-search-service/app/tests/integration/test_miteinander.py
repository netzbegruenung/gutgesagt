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
    assert repo.team_freigegeben("BDK", "2026") == [PERSON]
    assert [(t.team_name, t.ja) for t in repo.eigene_teams(PERSON)] == [("BDK", True)]

    assert repo.team_antworten(PERSON, meine, False, "w") is True
    assert repo.team_freigegeben("BDK", "2026") == []
    repo.team_antworten(PERSON, meine, True, "w")
    assert TeamRepository(datenbank).verlassen(PERSON, meine)
    with datenbank.get_session() as s:
        zeilen = s.execute(text("SELECT count(*) FROM team_rangliste_freigaben"))
        assert zeilen.scalar() == 0


def test_je_paar_und_woche_nur_eine_in_beiden_richtungen(repo):
    repo.einladen(PERSON, "anna-1", WOCHE, "energie", FRAGEN)

    for von, an in ((PERSON, "anna-1"), ("anna-1", PERSON)):
        with pytest.raises(NichtMoeglich):
            repo.einladen(von, an, WOCHE, "energie", FRAGEN)
    repo.einladen(PERSON, "anna-1", date(2026, 12, 28), "energie", FRAGEN)


def test_grenze_der_einladungen_je_woche(repo):
    for i in range(EINLADUNGEN_JE_WOCHE):
        repo.einladen(PERSON, f"p{i}", WOCHE, "energie", FRAGEN)

    with pytest.raises(NichtMoeglich):
        repo.einladen(PERSON, "noch-wer", WOCHE, "energie", FRAGEN)


def test_annehmen_nur_eingeladene_und_nur_eine_zugleich(repo):
    repo.einladen("anna-1", PERSON, WOCHE, "energie", FRAGEN)
    repo.einladen("bo-1", PERSON, WOCHE, "energie", FRAGEN)
    erste, zweite = repo.der_woche(PERSON, WOCHE)

    assert repo.beantworten("anna-1", erste.id, WOCHE, True) is False
    assert repo.beantworten(PERSON, erste.id, date(2026, 12, 28), True) is False
    assert repo.beantworten(PERSON, erste.id, WOCHE, True, {"anna-1"}) is False
    assert repo.beantworten(PERSON, erste.id, WOCHE, True) is True
    with pytest.raises(NichtMoeglich):
        repo.beantworten(PERSON, zweite.id, WOCHE, True)
    assert repo.beantworten(PERSON, zweite.id, WOCHE, False) is True
    # Schon beantwortet
    assert repo.beantworten(PERSON, zweite.id, WOCHE, False) is False
    angenommen, abgelehnt = repo.der_woche(PERSON, WOCHE)
    assert angenommen.angenommen_am and not angenommen.abgelehnt_am
    assert abgelehnt.abgelehnt_am and not abgelehnt.angenommen_am


def test_laufende_mit_blockierter_person_sperrt_nicht(repo):
    repo.einladen("anna-1", PERSON, WOCHE, "energie", FRAGEN)
    repo.beantworten(PERSON, repo.der_woche(PERSON, WOCHE)[0].id, WOCHE, True)

    with pytest.raises(NichtMoeglich):
        repo.einladen(PERSON, "bo-1", WOCHE, "energie", FRAGEN)
    repo.einladen(PERSON, "bo-1", WOCHE, "energie", FRAGEN, {"anna-1"})


def test_nein_loescht_herausforderungen_beider_richtungen(repo):
    repo.zustimmen(PERSON, Freigabe.HERAUSFORDERUNG, "w")
    repo.einladen(PERSON, "anna-1", WOCHE, "energie", FRAGEN)
    repo.einladen("bo-1", PERSON, WOCHE, "energie", FRAGEN)
    repo.einladen("bo-1", "anna-1", WOCHE, "energie", FRAGEN)

    repo.zuruecknehmen(PERSON, Freigabe.KLEIN)
    assert repo.anzahl() == 3
    repo.zuruecknehmen(PERSON, Freigabe.HERAUSFORDERUNG)

    assert repo.anzahl() == 1
    assert repo.der_woche(PERSON, WOCHE) == []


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
    assert repo.team_freigegeben("BDK", "2026") == ["anna-1"]
    assert len(repo.eigene_ja("anna-1")) == 2
    assert repo.anzahl() == 0


def test_vergangene_wochen_gehen(repo):
    repo.einladen(PERSON, "anna-1", date(2026, 12, 14), "energie", FRAGEN)
    repo.einladen(PERSON, "anna-1", WOCHE, "energie", FRAGEN)

    montag = datetime(2026, 12, 21, tzinfo=timezone.utc)
    assert repo.loeschen_vor(montag) == 1
    assert len(repo.der_woche(PERSON, WOCHE)) == 1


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
    repo.einladen(PERSON, "anna-1", WOCHE, "energie", FRAGEN)
    assert repo.anzahl() == 1
