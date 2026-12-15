"""
Blockierungen leeren nach langem Aus (docs/LOESCHKONZEPT.md, Jura 10.12.2026): Dienst und
Wrapper mvp/scripts/manual/blockierungen_leeren.py.
"""

import importlib.util
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from services.wartung.blockierungen_leeren import blockierungen_leeren

pytestmark = pytest.mark.unit

REPO_WURZEL = next(p for p in Path(__file__).parents if (p / "mvp").is_dir())
SKRIPT = REPO_WURZEL / "mvp" / "scripts" / "manual" / "blockierungen_leeren.py"


def _repo(anzahl=7):
    return MagicMock(
        **{"anzahl.return_value": anzahl, "alle_loeschen.return_value": anzahl}
    )


def test_ohne_ausfuehren_nur_zaehlen():
    repo = _repo()
    bericht = blockierungen_leeren(repo, schalter_an=False, ausfuehren=False)
    assert (bericht.eintraege, bericht.geloescht) == (7, 0)
    repo.alle_loeschen.assert_not_called()


def test_mit_ausfuehren_alles_loeschen():
    repo = _repo()
    bericht = blockierungen_leeren(repo, schalter_an=False, ausfuehren=True)
    assert bericht.geloescht == 7
    repo.alle_loeschen.assert_called_once_with()


def test_wirkt_der_schalter_loescht_es_nichts():
    repo = _repo()
    bericht = blockierungen_leeren(repo, schalter_an=True, ausfuehren=True)
    assert bericht.schalter_an and bericht.geloescht == 0
    repo.alle_loeschen.assert_not_called()


@pytest.fixture
def skript(monkeypatch):
    spec = importlib.util.spec_from_file_location("blockierungen_leeren_skript", SKRIPT)
    modul = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modul)
    repo = _repo(3)
    monkeypatch.setattr(modul, "get_blockierung_repository", lambda: repo)
    gefragt = []

    def aufrufen(*argumente, an=False):
        def wirksam(name):
            gefragt.append(name)
            return an

        monkeypatch.setattr(modul, "schalter_wirksam", wirksam)
        monkeypatch.setattr("sys.argv", ["blockierungen_leeren.py", *argumente])
        return modul.main()

    aufrufen.repo = repo
    aufrufen.gefragt = gefragt
    return aufrufen


def test_skript_zaehlt_ohne_argument(skript, capsys):
    assert skript() == 0
    assert "zu loeschen: 3" in capsys.readouterr().out
    skript.repo.alle_loeschen.assert_not_called()


def test_skript_loescht_mit_ausfuehren(skript, capsys):
    assert skript("--ausfuehren") == 0
    assert "geloescht: 3" in capsys.readouterr().out
    assert skript.gefragt == ["blockieren"]


def test_skript_bricht_bei_wirkendem_schalter_ab(skript, capsys):
    assert skript("--ausfuehren", an=True) == 1
    assert "nichts geloescht" in capsys.readouterr().out
    skript.repo.alle_loeschen.assert_not_called()
