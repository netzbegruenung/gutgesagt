"""
Summen des Admin-Dashboards der Bilanz (repositories/dashboard_repository.py) gegen ein
echtes PostgreSQL: Eintritte je Team und Tag, verschiedene Personen je Woche beim
Haeppchen-Ueben und wie viele davon in mindestens zwei Wochen. Nur Zahlen, keine Kennung.
Wegwerf-Schema aus der Fixture ``datenbank`` von ``test_loeschkommando.py``.
"""

import uuid
from datetime import date, datetime, timezone

import pytest
from sqlalchemy import text

from infrastructure.database.models import (
    AuswertungWiderspruchZeile,
    HaeppchenGeuebtZeile,
    TeamMitgliedschaftZeile,
)
from repositories.dashboard_repository import DashboardRepository
from tests.integration import postgres
from tests.integration.test_loeschkommando import _anweisungen
from tests.integration.test_loeschkommando import datenbank  # noqa: F401

WIDERSPRUCH_SKRIPT = (
    postgres.REPO_WURZEL / "mvp" / "scripts" / "manual" / "auswertung_widerspruch.sql"
)

pytestmark = pytest.mark.integration


def _mitglied(session, konto, team, saison, nummer, tag):
    session.add(
        TeamMitgliedschaftZeile(
            id=uuid.uuid4(),
            konto_kennung=konto,
            team_name=team,
            saison=saison,
            nummer=nummer,
            eingetreten_am=tag,
            einwilligung_kennung="teams-v1",
            einwilligung_zeitpunkt=datetime(2026, 12, 1, tzinfo=timezone.utc),
        )
    )


class TestEintritte:
    def test_je_team_saison_und_tag_im_zeitraum(self, datenbank):  # noqa: F811
        with datenbank.get_session() as s:
            _mitglied(s, "a", "Entdecker", "Winter", 1, date(2026, 12, 10))
            _mitglied(s, "b", "Entdecker", "Winter", 2, date(2026, 12, 10))
            _mitglied(s, "c", "Entdecker", "Winter", 3, date(2026, 12, 11))
            _mitglied(s, "a", "Entdecker", "Sommer", 1, date(2026, 12, 11))
            _mitglied(s, "d", "Entdecker", "Winter", 4, date(2026, 11, 1))

        ergebnis = DashboardRepository(datenbank).eintritte_je_team_und_tag(
            date(2026, 12, 1), date(2026, 12, 12)
        )

        assert ergebnis == {
            ("Entdecker", "Winter"): {date(2026, 12, 10): 2, date(2026, 12, 11): 1},
            ("Entdecker", "Sommer"): {date(2026, 12, 11): 1},
        }


class TestHaeppchen:
    def _ueben(self, datenbank, *zeilen):  # noqa: F811
        with datenbank.get_session() as s:
            for user, woche, art in zeilen:
                s.add(
                    HaeppchenGeuebtZeile(user_id=user, woche=woche, art=art, punkte=5)
                )

    def test_personen_je_woche_und_mehrfach(self, datenbank):  # noqa: F811
        w1, w2, w3 = date(2026, 11, 23), date(2026, 11, 30), date(2026, 12, 7)
        self._ueben(
            datenbank,
            ("a", w2, "antworten"),
            ("a", w2, "nachfragen"),  # zwei Arten, eine Person
            ("a", w3, "antworten"),
            ("b", w3, "antworten"),
            ("c", w1, "antworten"),  # vor dem Zeitraum
            ("c", w3, "einladen"),
        )
        repo = DashboardRepository(datenbank)

        assert repo.haeppchen_personen_je_woche(w2, w3) == {w2: 1, w3: 3}
        assert repo.haeppchen_mehrfach(w2, w3) == 1
        assert repo.haeppchen_mehrfach(w1, w3) == 2

    def test_konten_mit_widerspruch_zaehlen_nicht(self, datenbank):  # noqa: F811
        """Art. 21 Abs. 6 DSGVO (Jura 13.12.2026): Widerspruch nimmt das Konto heraus."""
        w2, w3 = date(2026, 11, 30), date(2026, 12, 7)
        self._ueben(
            datenbank,
            ("a", w2, "antworten"),
            ("a", w3, "antworten"),
            ("b", w2, "antworten"),
            ("b", w3, "antworten"),
            ("c", w3, "antworten"),
        )
        with datenbank.get_session() as s:
            s.add(AuswertungWiderspruchZeile(user_id="b", seit=date(2026, 12, 13)))
        repo = DashboardRepository(datenbank)

        assert repo.haeppchen_personen_je_woche(w2, w3) == {w2: 1, w3: 2}
        assert repo.haeppchen_mehrfach(w2, w3) == 1

    def test_skript_traegt_widerspruch_ein_und_ist_wiederholbar(
        self, datenbank  # noqa: F811
    ):
        """mvp/scripts/manual/auswertung_widerspruch.sql: zwei Laeufe, eine Zeile."""
        w3 = date(2026, 12, 7)
        self._ueben(datenbank, ("a", w3, "antworten"), ("b", w3, "antworten"))
        skript = WIDERSPRUCH_SKRIPT.read_text(encoding="utf-8")
        with datenbank.engine.connect().execution_options(
            isolation_level="AUTOCOMMIT"
        ) as c:
            for _ in range(2):
                for anweisung in _anweisungen(skript):
                    c.execute(text(anweisung), {"uid": "b"})
            assert (
                c.execute(text("SELECT count(*) FROM auswertung_widerspruch")).scalar()
                == 1
            )

        assert DashboardRepository(datenbank).haeppchen_personen_je_woche(w3, w3) == {
            w3: 1
        }
