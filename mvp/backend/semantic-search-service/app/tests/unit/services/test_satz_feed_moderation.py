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
    einwuerfe.startseite_sperren.return_value = text
    einwuerfe.satz_freigegeben.return_value = text is not None
    moderation_repo = MagicMock()
    moderation_repo.laden = AsyncMock(return_value=None)
    service = ModerationService(
        report_repo=report_repo,
        moderation_repo=moderation_repo,
        einwurf_repo=einwuerfe,
        mitteilung=MagicMock(),
    )
    return service, report_repo, moderation_repo, einwuerfe


async def test_aus_dem_feed_nehmen_sperrt_und_bearbeitet_alle_meldungen():
    service, report_repo, _, einwuerfe = _service()
    service._entscheidung_mitteilen = AsyncMock()

    def melder(**kwargs):
        kwargs["melder_adressen"].append(MagicMock())
        return 1

    report_repo.update_reports_by_content_id.side_effect = melder

    assert (
        await service.satz_aus_dem_feed_nehmen(
            SATZ_ID, "admin-1", "personendaten_dritter"
        )
        is True
    )

    einwuerfe.startseite_sperren.assert_called_once_with(
        uuid.UUID(SATZ_ID), "personendaten_dritter"
    )

    aufruf = report_repo.update_reports_by_content_id.call_args.kwargs
    assert aufruf["content_id"] == uuid.UUID(SATZ_ID)
    assert aufruf["status"] == "reviewed"
    assert aufruf["reviewed_by"] == "admin-1"
    assert (
        service._entscheidung_mitteilen.call_args.args[1] is Entscheidung.AUS_DEM_FEED
    )


async def test_aus_dem_feed_ohne_meldung_sperrt_ohne_mail():
    """Admins nehmen Saetze auch ohne Meldung heraus (Liste der freigegebenen)."""
    service, report_repo, _, einwuerfe = _service()
    report_repo.update_reports_by_content_id.return_value = 0
    service._entscheidung_mitteilen = AsyncMock()

    assert (
        await service.satz_aus_dem_feed_nehmen(
            SATZ_ID, "admin-1", "personendaten_dritter"
        )
        is True
    )

    einwuerfe.startseite_sperren.assert_called_once()
    service._entscheidung_mitteilen.assert_not_called()


async def test_aus_dem_feed_ohne_satz_false():
    service, report_repo, _, _ = _service(text=None)

    assert (
        await service.satz_aus_dem_feed_nehmen(
            SATZ_ID, "admin-1", "personendaten_dritter"
        )
        is False
    )
    report_repo.update_reports_by_content_id.assert_not_called()


async def test_admin_liste_zeigt_den_satz_statt_qdrant():
    service, report_repo, moderation_repo, _ = _service()
    report_repo.get_reports.return_value = [
        {"content_id": SATZ_ID, "content_type": "feed_satz"}
    ]
    service._namen_anhaengen = AsyncMock()

    [meldung] = await service.get_reports()

    assert meldung["satz"] == "Ein gemeldeter Satz"
    assert meldung["content"] is None
    moderation_repo.laden.assert_not_called()


async def test_satz_existiert_nur_freigegebene():
    """Melden mit feed_satz nur fuer freigegebene Saetze: nur die stehen im Feed."""
    service, _, _, _ = _service()
    assert await service.satz_existiert(SATZ_ID) is True
    assert await service.satz_existiert("keine-uuid") is False
    service, _, _, _ = _service(text=None)
    assert await service.satz_existiert(SATZ_ID) is False


async def test_aus_dem_feed_nur_mit_bekanntem_grund():
    """Der Grund geht an die Autorin (Art. 17 DSA): ohne gueltigen keine Sperre."""
    from services.moderation_service import SperreUngueltig

    service, _, _, einwuerfe = _service()

    with pytest.raises(SperreUngueltig):
        await service.satz_aus_dem_feed_nehmen(SATZ_ID, "admin-1", "erfunden")
    einwuerfe.startseite_sperren.assert_not_called()
