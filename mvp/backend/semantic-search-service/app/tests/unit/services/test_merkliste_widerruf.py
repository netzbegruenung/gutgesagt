"""
Merkliste (#758): Der Widerruf der Art.-9-Einwilligung leert sie in derselben Transaktion
(Wirkung in PostgreSQL: tests/integration/test_merkliste.py, TestWiderruf), und der
Dienst im Betrieb ist mit der Merkliste verdrahtet (DSE-Satz, Jura 09.12.2026).
"""

from unittest.mock import MagicMock, patch

import pytest

import services.art9_einwilligung_service as modul
from services.art9_einwilligung_service import Art9EinwilligungService

pytestmark = pytest.mark.unit


def test_widerruf_leert_die_merkliste_in_derselben_transaktion():
    sitzung = object()
    repository = MagicMock()
    repository.widerrufen.side_effect = lambda user_id, im_selben_zug=None: (
        im_selben_zug(sitzung, True)
    )
    merkliste = MagicMock()

    Art9EinwilligungService(repository, merkliste=merkliste).widerrufen("alice")

    merkliste.loeschen_fuer_person.assert_called_once_with("alice", session=sitzung)


def test_dienst_im_betrieb_loescht_die_merkliste():
    merkliste = MagicMock()
    with patch.object(modul, "_service", None), patch.object(
        modul, "get_art9_einwilligung_repository", MagicMock()
    ), patch.object(modul, "VoteRepository", MagicMock()), patch.object(
        modul, "get_loeschauftrag_repository", MagicMock()
    ), patch.object(
        modul, "get_merkliste_repository", return_value=merkliste
    ), patch.object(
        modul, "get_spickzettel_repository", MagicMock()
    ), patch.object(
        modul, "get_uebung_einreichung_repository", MagicMock()
    ), patch.object(
        modul, "get_themen_stimmen_repository", MagicMock()
    ):
        dienst = modul.get_art9_einwilligung_service()
        assert dienst._merkliste is merkliste


def test_widerruf_leert_den_spickzettel_im_konto_in_derselben_transaktion():
    # Jura 10.12.2026: sofort mit der Art.-9-Einwilligung, wie haeppchen_geuebt
    sitzung = object()
    repository = MagicMock()
    repository.widerrufen.side_effect = lambda user_id, im_selben_zug=None: (
        im_selben_zug(sitzung, True)
    )
    spickzettel = MagicMock()

    Art9EinwilligungService(repository, spickzettel=spickzettel).widerrufen("alice")

    spickzettel.loeschen_fuer_person.assert_called_once_with("alice", session=sitzung)


def test_dienst_im_betrieb_loescht_den_spickzettel():
    spickzettel = MagicMock()
    with patch.object(modul, "_service", None), patch.object(
        modul, "get_art9_einwilligung_repository", MagicMock()
    ), patch.object(modul, "VoteRepository", MagicMock()), patch.object(
        modul, "get_loeschauftrag_repository", MagicMock()
    ), patch.object(
        modul, "get_merkliste_repository", MagicMock()
    ), patch.object(
        modul, "get_spickzettel_repository", return_value=spickzettel
    ), patch.object(
        modul, "get_uebung_einreichung_repository", MagicMock()
    ), patch.object(
        modul, "get_themen_stimmen_repository", MagicMock()
    ):
        dienst = modul.get_art9_einwilligung_service()
        assert dienst._spickzettel is spickzettel
