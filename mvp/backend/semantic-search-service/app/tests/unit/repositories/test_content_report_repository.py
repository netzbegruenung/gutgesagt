"""
ContentReportRepository.update_reports_by_content_id: Fehler nicht verschlucken.

Sperren setzt alle Meldungen zum Beitrag auf bearbeitet. Lieferte das Repository
bei einem Datenbankfehler still 0, meldete Sperren Erfolg, waehrend die Meldungen
offen blieben.
"""

import uuid
from unittest.mock import MagicMock, patch

import pytest

from repositories.content_report_repository import ContentReportRepository


@pytest.mark.unit
class TestUpdateReportsByContentId:
    def test_datenbankfehler_wird_weitergereicht(self):
        datenbank = MagicMock()
        datenbank.get_session.side_effect = RuntimeError("PostgreSQL weg")
        with patch(
            "repositories.content_report_repository.get_app_database",
            return_value=datenbank,
        ):
            repository = ContentReportRepository()

        with pytest.raises(RuntimeError):
            repository.update_reports_by_content_id(
                content_id=uuid.uuid4(), status="reviewed", reviewed_by="admin-1"
            )


@pytest.mark.unit
class TestNachrichtMerken:
    """Die eigene Nachricht an die meldende Person bleibt nur, wo eine Mail hingeht."""

    def test_nur_offene_meldungen_mit_adresse(self):
        from types import SimpleNamespace

        from repositories.content_report_repository import _nachricht_merken

        mit = SimpleNamespace(
            status="pending", melder_email="a@example.org", nachricht_an_melder=None
        )
        ohne = SimpleNamespace(
            status="pending", melder_email=None, nachricht_an_melder=None
        )
        erledigt = SimpleNamespace(
            status="reviewed", melder_email="b@example.org", nachricht_an_melder=None
        )

        _nachricht_merken([mit, ohne, erledigt], "Danke!")

        assert mit.nachricht_an_melder == "Danke!"
        assert ohne.nachricht_an_melder is None
        assert erledigt.nachricht_an_melder is None

    def test_ohne_nachricht_bleibt_alles(self):
        from types import SimpleNamespace

        from repositories.content_report_repository import _nachricht_merken

        meldung = SimpleNamespace(
            status="pending", melder_email="a@example.org", nachricht_an_melder="alt"
        )
        _nachricht_merken([meldung], None)
        assert meldung.nachricht_an_melder == "alt"
