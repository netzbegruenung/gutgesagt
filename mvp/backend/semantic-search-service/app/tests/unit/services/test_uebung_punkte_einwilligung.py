"""
Freigegebene eingereichte Uebungen zaehlen nur mit einer Spielgefuehl-Antwort, deren
Wortlaut Uebungen nennt (Jura 23.12.2026). Geprueft an der einen Quelle in dependencies.py,
aus der Punkte (auch Rangliste, Punkteflug, Saison) und Meilensteine lesen.
"""

from datetime import date, datetime, timezone
from unittest.mock import MagicMock

import pytest

import dependencies
from core.config import Settings
from domain.spielgefuehl import Stufe
from repositories.spielgefuehl_repository import SpielgefuehlAntwort
from services import (
    schalter_service,
    spielgefuehl_service,
    uebung_einreichung_service,
)

pytestmark = pytest.mark.unit

ALT = "spielgefuehl-2026-12-18"
NEU = "spielgefuehl-2026-12-23"
FREIGABE = date(2026, 12, 20)


@pytest.fixture
def quelle(monkeypatch, spielgefuehl_ohne_datenbank):
    """``antwort(wortlaut, stufe)`` setzt die juengste Antwort; ``schalter`` die Schalter."""
    schalter = {"uebung_einreichen": True, "spielgefuehl_buehne": True}
    dienst = MagicMock()
    dienst.freigabetage.return_value = [FREIGABE]
    monkeypatch.setattr(schalter_service, "schalter_wirksam", lambda n, *_: schalter[n])
    monkeypatch.setattr(
        spielgefuehl_service, "buehne_aktiv", lambda *_: schalter["spielgefuehl_buehne"]
    )
    monkeypatch.setattr(
        uebung_einreichung_service, "get_uebung_einreichung_service", lambda: dienst
    )

    def antwort(wortlaut, stufe):
        spielgefuehl_ohne_datenbank.lesen.return_value = SpielgefuehlAntwort(
            stufe, False, wortlaut, datetime(2026, 12, 28, tzinfo=timezone.utc), None
        )

    return MagicMock(antwort=antwort, schalter=schalter, dienst=dienst)


def _tage():
    return dependencies._uebungen_freigegeben("kim")


def test_ohne_antwort_keine(quelle):
    assert _tage() == []


@pytest.mark.parametrize("stufe", [Stufe.FUER_MICH, Stufe.RANGLISTE])
def test_alte_fassung_keine_neue_fassung_auch_rueckwirkend(quelle, stufe):
    quelle.antwort(ALT, stufe)
    assert _tage() == []
    quelle.dienst.freigabetage.assert_not_called()

    # Die Freigabe lag vor der neuen Antwort und zaehlt danach trotzdem
    quelle.antwort(NEU, stufe)
    assert _tage() == [FREIGABE]


def test_widerruf_nimmt_sie_wieder_weg(quelle):
    quelle.antwort(NEU, Stufe.FUER_MICH)
    assert _tage() == [FREIGABE]
    quelle.antwort(NEU, Stufe.AUS)
    assert _tage() == []


@pytest.mark.parametrize("name", ["uebung_einreichen", "spielgefuehl_buehne"])
def test_ohne_schalter_keine(quelle, name):
    quelle.antwort(NEU, Stufe.RANGLISTE)
    quelle.schalter[name] = False
    assert _tage() == []


def test_punkte_und_meilensteine_lesen_aus_dieser_quelle(monkeypatch):
    import repositories.punkte_repository as punkte_modul
    import repositories.usage_tracking_repository as nutzung_modul

    monkeypatch.setattr(punkte_modul, "get_punkte_repository", MagicMock())
    monkeypatch.setattr(nutzung_modul, "get_usage_repository", MagicMock())
    monkeypatch.setattr(dependencies, "_sichtbare_beitraege", MagicMock())
    for bauen in (
        dependencies.get_punkte_service,
        dependencies.get_meilensteine_service,
    ):
        dienst = bauen(Settings())
        assert dienst._uebungen_freigegeben is dependencies._uebungen_freigegeben
        # Von Haus aus aus: laeuft ohne Fehler und ohne Datenbank
        assert dienst._uebungen_freigegeben("kim") == []
