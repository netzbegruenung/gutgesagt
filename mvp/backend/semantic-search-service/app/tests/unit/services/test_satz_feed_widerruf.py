"""
Satz-Feed: Der Widerruf der Art.-9-Einwilligung hebt die Freigaben fuer die Startseite in
derselben Transaktion auf (Wirkung in PostgreSQL: tests/integration/test_satz_feed.py),
und eine Wartezeit unter 24 Stunden lehnt der Server ab.
"""

from unittest.mock import MagicMock

import pytest

from services.art9_einwilligung_service import Art9EinwilligungService

pytestmark = pytest.mark.unit


def test_widerruf_der_einwilligung_hebt_freigaben_in_derselben_transaktion_auf():
    """Satz-Feed: Freigaben enden mit der Einwilligung (Art9EinwilligungService)."""
    sitzung = object()
    repository = MagicMock()
    repository.widerrufen.side_effect = lambda user_id, im_selben_zug=None: (
        im_selben_zug(sitzung, True)
    )
    freigaben = MagicMock()

    Art9EinwilligungService(repository, startseite_freigaben=freigaben).widerrufen(
        "alice"
    )

    freigaben.assert_called_once_with(sitzung, "alice")


def test_wartezeit_unter_24_stunden_lehnt_der_server_ab():
    """Jura 08.12.2026 MUSS: Moderation vor dem Erscheinen ist Bedingung."""
    from services.einstellungen_service import (
        SATZ_FEED_WARTEZEIT,
        UngueltigerWert,
        wert_bereinigen,
    )

    for wert in ("0", "23"):
        with pytest.raises(UngueltigerWert):
            wert_bereinigen(SATZ_FEED_WARTEZEIT, wert)
    assert wert_bereinigen(SATZ_FEED_WARTEZEIT, "24") == "24"


def test_alter_wert_unter_24_stunden_gilt_als_24():
    from datetime import timedelta

    from services.einstellungen_service import (
        EinstellungenService,
        SATZ_FEED_WARTEZEIT,
        einstellungen_service_setzen,
        satz_feed_wartezeit,
    )

    einstellungen_service_setzen(
        EinstellungenService(lambda: {SATZ_FEED_WARTEZEIT: "2"}, lambda *a: None)
    )
    try:
        assert satz_feed_wartezeit() == timedelta(hours=24)
    finally:
        einstellungen_service_setzen(None)
