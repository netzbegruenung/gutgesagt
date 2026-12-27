"""
Einladung zur Nutzerumfrage (services/umfrage_service.py): Link nur als https-Adresse,
Zeile nur im Zeitfenster von hoechstens 35 Tagen.
"""

from datetime import date, timedelta
from unittest.mock import patch

import pytest

from core.config import Settings
from services import umfrage_service
from services.umfrage_service import Umfrage, umfrage_stand

pytestmark = pytest.mark.unit

LINK = "https://umfrage.example.org/runde?tool=gutgesagt"
VON = date(2027, 2, 1)
BIS = date(2027, 2, 14)


@pytest.fixture(autouse=True)
def warnungen():
    umfrage_service._warnen.cache_clear()
    with patch.object(umfrage_service.logger, "warning") as warnung:
        yield warnung
    umfrage_service._warnen.cache_clear()


def stand(heute=VON, **werte):
    werte = {
        "umfrage_link": LINK,
        "umfrage_zeile_von": VON,
        "umfrage_zeile_bis": BIS,
        **werte,
    }
    return umfrage_stand(Settings(**werte), heute=lambda: heute)


def test_ohne_link_nichts(warnungen):
    assert umfrage_stand(Settings()) is None
    assert stand(umfrage_link=None) is None
    warnungen.assert_not_called()


@pytest.mark.parametrize(
    "heute, an",
    [
        (VON - timedelta(days=1), False),
        (VON, True),
        (BIS, True),
        (BIS + timedelta(days=1), False),
    ],
)
def test_grenztage(heute, an):
    # Vor und nach dem Fenster auch keine Runde
    assert stand(heute) == Umfrage(link=LINK, zeile=an, runde=VON if an else None)


@pytest.mark.parametrize(
    "link",
    [
        "http://umfrage.example.org",
        "javascript:alert(1)",
        "//umfrage.example.org",
        "https://",
        "https:///pfad",
        "https://name:geheim@umfrage.example.org",
        "https://umfrage.example.org:abc",
        "https://[kaputt",
        "https://umfrage.example.org/a b",
        "https://umfrage.example.org\\@anders.example.org",
    ],
)
def test_ungueltiger_link_ist_kein_link(link, warnungen):
    assert stand(umfrage_link=link) is None
    assert stand(umfrage_link=link) is None
    # Einmal gewarnt, ohne den Wert
    warnungen.assert_called_once()
    assert link not in warnungen.call_args.args[0]


@pytest.mark.parametrize("tage, an", [(35, True), (36, False)])
def test_fensterlaenge(tage, an, warnungen):
    bis = VON + timedelta(days=tage - 1)
    ergebnis = stand(umfrage_zeile_bis=bis)
    assert (ergebnis.zeile, ergebnis.runde) == (an, VON if an else None)
    assert warnungen.call_count == (0 if an else 1)


def test_nur_beginn(warnungen):
    assert stand(umfrage_zeile_bis=None) == Umfrage(LINK, False, None)
    warnungen.assert_called_once()


def test_nur_ende(warnungen):
    assert stand(umfrage_zeile_von=None) == Umfrage(LINK, False, None)
    warnungen.assert_called_once()


def test_ende_vor_beginn():
    ergebnis = stand(umfrage_zeile_bis=VON - timedelta(days=1))
    assert ergebnis == Umfrage(LINK, False, None)


def test_ohne_fenster_nur_der_link(warnungen):
    ergebnis = stand(umfrage_zeile_von=None, umfrage_zeile_bis=None)
    assert ergebnis == Umfrage(LINK, False, None)
    warnungen.assert_not_called()


def test_einstellungen_aus_der_umgebung(monkeypatch):
    monkeypatch.setenv("SEMANTIC_SEARCH_UMFRAGE_LINK", LINK)
    monkeypatch.setenv("SEMANTIC_SEARCH_UMFRAGE_ZEILE_VON", "2027-02-01")
    monkeypatch.setenv("SEMANTIC_SEARCH_UMFRAGE_ZEILE_BIS", "2027-02-14")
    assert umfrage_stand(Settings(), heute=lambda: BIS) == Umfrage(LINK, True, VON)
