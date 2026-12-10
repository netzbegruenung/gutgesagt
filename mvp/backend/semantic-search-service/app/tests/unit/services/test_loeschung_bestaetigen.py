"""
Mail "Konto ist gelöscht" vor Schritt 4 des Löschablaufs (Jura 10.12.2026): Dienst und
Wrapper mvp/scripts/manual/loeschung_bestaetigen.py.
"""

import importlib.util
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from infrastructure.mail.versand import MailNichtVerschickt
from services.wartung.loeschung_bestaetigen import (
    BETREFF,
    Ergebnis,
    loeschung_bestaetigen,
)

pytestmark = pytest.mark.unit

REPO_WURZEL = next(p for p in Path(__file__).parents if (p / "mvp").is_dir())
SKRIPT = REPO_WURZEL / "mvp" / "scripts" / "manual" / "loeschung_bestaetigen.py"


@pytest.fixture
def adressen():
    realm = MagicMock()
    realm.bestaetigte_adressen.return_value = {"person-1": "a@example.org"}
    return realm


def test_verschickt_an_die_bestaetigte_adresse(adressen):
    versand = MagicMock()

    assert loeschung_bestaetigen("person-1", adressen, versand) is Ergebnis.VERSCHICKT

    adressen.bestaetigte_adressen.assert_called_once_with(["person-1"])
    [mail] = versand.senden.call_args.args
    assert mail.an == "a@example.org"
    assert mail.betreff == BETREFF
    assert mail.text.startswith("Dein Konto bei Gut gesagt ist gelöscht.")
    assert mail.html is None


def test_ohne_bestaetigte_adresse_keine_mail(adressen):
    adressen.bestaetigte_adressen.return_value = {}
    versand = MagicMock()

    assert (
        loeschung_bestaetigen("person-1", adressen, versand) is Ergebnis.KEINE_ADRESSE
    )
    versand.senden.assert_not_called()


@pytest.mark.parametrize("realm_fehlt", [True, False])
def test_nicht_eingerichtet(adressen, realm_fehlt):
    versand = MagicMock()
    ergebnis = loeschung_bestaetigen(
        "person-1",
        None if realm_fehlt else adressen,
        versand if realm_fehlt else None,
    )

    assert ergebnis is Ergebnis.NICHT_EINGERICHTET
    versand.senden.assert_not_called()


def test_gescheiterter_versand_wirft(adressen):
    versand = MagicMock()
    versand.senden.side_effect = MailNichtVerschickt("SMTPServerDisconnected")

    with pytest.raises(MailNichtVerschickt):
        loeschung_bestaetigen("person-1", adressen, versand)


@pytest.fixture
def skript(monkeypatch, adressen):
    spec = importlib.util.spec_from_file_location(
        "loeschung_bestaetigen_skript", SKRIPT
    )
    modul = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modul)
    versand = MagicMock()
    monkeypatch.setattr(modul, "get_adressen_im_realm", lambda: adressen)
    monkeypatch.setattr(modul, "get_mailversand", lambda settings: versand)

    def aufrufen(*argumente):
        monkeypatch.setattr("sys.argv", ["loeschung_bestaetigen.py", *argumente])
        return modul.main()

    aufrufen.versand = versand
    return aufrufen


def test_skript_verschickt(skript, capsys):
    assert skript("person-1") == 0
    ausgabe = capsys.readouterr().out
    assert "Mail verschickt" in ausgabe
    # Die Adresse steht nie in der Ausgabe
    assert "a@example.org" not in ausgabe


def test_skript_ohne_adresse_exit_1(skript, capsys):
    assert skript("unbekannt") == 1
    assert "keine Mail" in capsys.readouterr().out
    skript.versand.senden.assert_not_called()


def test_skript_gescheiterter_versand_exit_1(skript, capsys):
    skript.versand.senden.side_effect = MailNichtVerschickt("SMTPServerDisconnected")
    assert skript("person-1") == 1
    assert "Versand gescheitert" in capsys.readouterr().out


def test_skript_realm_fehler_exit_1_ohne_traceback(skript, adressen, capsys):
    adressen.bestaetigte_adressen.side_effect = RuntimeError("https://realm/users/x")
    assert skript("person-1") == 1
    ausgabe = capsys.readouterr().out
    assert "Adresse nicht lesbar (RuntimeError)" in ausgabe
    assert "realm" not in ausgabe
    skript.versand.senden.assert_not_called()
