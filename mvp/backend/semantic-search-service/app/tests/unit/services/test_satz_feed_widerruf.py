"""
Satz-Feed: Der Widerruf der Art.-9-Einwilligung hebt die Freigaben fuer die Startseite
in derselben Transaktion auf. Die Wirkung in PostgreSQL prueft
tests/integration/test_satz_feed.py.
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
