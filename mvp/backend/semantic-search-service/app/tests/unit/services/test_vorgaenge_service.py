"""Vorgangszaehler: feste Liste, Schalter, Fehler ohne Wirkung nach aussen."""

from datetime import date
from unittest.mock import Mock

import pytest

from services import vorgaenge_service
from services.vorgaenge_service import VorgaengeService, VorgangTag

pytestmark = pytest.mark.unit

HEUTE = date(2026, 12, 23)


@pytest.fixture
def an(monkeypatch):
    monkeypatch.setattr(vorgaenge_service, "schalter_wirksam", lambda *_: True)


@pytest.fixture
def repository():
    return Mock()


@pytest.mark.parametrize(
    "vorgang,stufe", [("anmeldung", "halb"), ("/login?code=x", "fertig")]
)
def test_nur_die_feste_liste(repository, vorgang, stufe):
    with pytest.raises(ValueError):
        VorgaengeService(repository).zaehlen(vorgang, stufe, Mock())

    repository.zaehlen.assert_not_called()


def test_zaehlt_tag_vorgang_und_stufe(an, repository):
    VorgaengeService(repository).zaehlen("anmeldung", "fertig", Mock(), HEUTE)

    repository.zaehlen.assert_called_once_with(HEUTE, "anmeldung", "fertig")


def test_schalter_aus_zaehlt_nicht(monkeypatch, repository):
    monkeypatch.setattr(vorgaenge_service, "schalter_wirksam", lambda *_: False)

    VorgaengeService(repository).zaehlen("anmeldung", "fertig", Mock(), HEUTE)

    repository.zaehlen.assert_not_called()


def test_fehler_beim_speichern_bleibt_im_dienst(an, repository):
    repository.zaehlen.side_effect = RuntimeError("db weg")

    VorgaengeService(repository).zaehlen("anmeldung", "fertig", Mock(), HEUTE)


def test_je_tag_eine_zeile_juengster_zuerst(repository):
    repository.ab.return_value = [
        (date(2026, 12, 22), "anmeldung", "angefangen", 3),
        (HEUTE, "anmeldung", "angefangen", 2),
        (HEUTE, "anmeldung", "fertig", 1),
        (HEUTE, "entfallen", "fertig", 9),
    ]

    zeilen = VorgaengeService(repository).tage(30, HEUTE)

    repository.ab.assert_called_once_with(date(2026, 11, 24))
    assert zeilen == [
        VorgangTag(HEUTE, "anmeldung", 2, 1),
        VorgangTag(date(2026, 12, 22), "anmeldung", 3, 0),
    ]
