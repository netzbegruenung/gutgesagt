"""
Seitenaufrufe je Seite und Tag (#761, Umbau nach Jura 09.12.2026) gegen ein echtes
PostgreSQL: zaehlen je Seite, Summen je Tag, ohne Pseudonym. Wegwerf-Schema aus der
Fixture ``datenbank`` von ``test_loeschkommando.py``.
"""

from datetime import date

import pytest
from sqlalchemy import text

from repositories.aufrufe_repository import AufrufeRepository, AufrufTag
from tests.integration.test_loeschkommando import datenbank  # noqa: F401

pytestmark = pytest.mark.integration

VORGESTERN = date(2026, 11, 20)
GESTERN = date(2026, 11, 21)
HEUTE = date(2026, 11, 22)


class TestAufrufeRepository:
    def test_zaehlen_je_seite_und_heute(self, datenbank):  # noqa: F811
        repo = AufrufeRepository(datenbank)
        repo.zaehlen(HEUTE, "beitrag|b-1")
        repo.zaehlen(HEUTE, "beitrag|b-1")
        repo.zaehlen(HEUTE, "start")

        assert repo.heute(HEUTE) == AufrufTag(HEUTE, aufrufe=3)
        assert repo.heute(GESTERN) == AufrufTag(GESTERN, aufrufe=0)
        with datenbank.get_session() as s:
            zeilen = s.execute(
                text("SELECT seite, aufrufe FROM aufrufe_seiten ORDER BY seite")
            ).all()
        assert [tuple(z) for z in zeilen] == [("beitrag|b-1", 2), ("start", 1)]

    def test_tage_ohne_den_laufenden(self, datenbank):  # noqa: F811
        repo = AufrufeRepository(datenbank)
        repo.zaehlen(VORGESTERN, "start")
        repo.zaehlen(GESTERN, "start")
        repo.zaehlen(GESTERN, "suche")
        repo.zaehlen(HEUTE, "start")

        assert repo.tage(VORGESTERN, HEUTE) == [
            AufrufTag(GESTERN, aufrufe=2),
            AufrufTag(VORGESTERN, aufrufe=1),
        ]
        assert repo.tage(GESTERN, HEUTE) == [AufrufTag(GESTERN, aufrufe=2)]

    def test_loeschen_vor(self, datenbank):  # noqa: F811
        from datetime import datetime, timezone

        repo = AufrufeRepository(datenbank)
        repo.zaehlen(VORGESTERN, "start")
        repo.zaehlen(GESTERN, "start")

        grenze = datetime(2026, 11, 21, tzinfo=timezone.utc)
        assert repo.loeschen_vor(grenze) == 1
        assert repo.tage(VORGESTERN, HEUTE) == [AufrufTag(GESTERN, aufrufe=1)]
