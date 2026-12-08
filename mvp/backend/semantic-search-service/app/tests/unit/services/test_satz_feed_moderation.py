"""
Satz-Feed in der Moderation: Meldungen zu einem Satz (content_type feed_satz) zeigen den
Text in der Admin-Liste, und "Aus dem Feed nehmen" setzt alle Meldungen auf bearbeitet.
"""

import uuid
from unittest.mock import AsyncMock, MagicMock

import pytest

from services.meldung_mitteilen import Entscheidung
from services.moderation_service import ModerationService

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]

SATZ_ID = "00000000-0000-4000-8000-0000000000a1"


def _service(text="Ein gemeldeter Satz"):
    report_repo = MagicMock()
    report_repo.update_reports_by_content_id = MagicMock(return_value=2)
    einwuerfe = MagicMock()
    einwuerfe.satz_text.return_value = text
    moderation_repo = MagicMock()
    moderation_repo.laden = AsyncMock(return_value=None)
    service = ModerationService(
        report_repo=report_repo,
        moderation_repo=moderation_repo,
        einwurf_repo=einwuerfe,
        mitteilung=MagicMock(),
    )
    return service, report_repo, moderation_repo


async def test_aus_dem_feed_nehmen_bearbeitet_alle_meldungen():
    service, report_repo, _ = _service()
    service._entscheidung_mitteilen = AsyncMock()

    assert await service.satz_aus_dem_feed_nehmen(SATZ_ID, "admin-1") is True

    aufruf = report_repo.update_reports_by_content_id.call_args.kwargs
    assert aufruf["content_id"] == uuid.UUID(SATZ_ID)
    assert aufruf["status"] == "reviewed"
    assert aufruf["reviewed_by"] == "admin-1"
    assert (
        service._entscheidung_mitteilen.call_args.args[1] is Entscheidung.AUS_DEM_FEED
    )


async def test_aus_dem_feed_ohne_satz_false():
    service, report_repo, _ = _service(text=None)

    assert await service.satz_aus_dem_feed_nehmen(SATZ_ID, "admin-1") is False
    report_repo.update_reports_by_content_id.assert_not_called()


async def test_admin_liste_zeigt_den_satz_statt_qdrant():
    service, report_repo, moderation_repo = _service()
    report_repo.get_reports.return_value = [
        {"content_id": SATZ_ID, "content_type": "feed_satz"}
    ]
    service._namen_anhaengen = AsyncMock()

    [meldung] = await service.get_reports()

    assert meldung["satz"] == "Ein gemeldeter Satz"
    assert meldung["content"] is None
    moderation_repo.laden.assert_not_called()


async def test_satz_existiert():
    service, _, _ = _service()
    assert await service.satz_existiert(SATZ_ID) is True
    assert await service.satz_existiert("keine-uuid") is False
    service, _, _ = _service(text=None)
    assert await service.satz_existiert(SATZ_ID) is False
