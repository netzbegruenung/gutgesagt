"""Uebungen einreichen und freigeben (services/uebung_einreichung_service.py)."""

from dataclasses import replace
from datetime import date, datetime, timezone
from unittest.mock import MagicMock, patch

import pytest

from repositories.uebung_einreichung_repository import Einreichung
from services import uebung_einreichung_service as modul
from services.haeppchen_service import STARTINHALT, HaeppchenUngueltig

JETZT = datetime(2026, 12, 23, 10, tzinfo=timezone.utc)
MONTAG = date(2026, 12, 21)


def _einreichung(**werte) -> Einreichung:
    basis = Einreichung(
        id="e1",
        user_id="kim",
        art="antworten",
        inhalt=STARTINHALT["antworten"],
        status="offen",
        grund=None,
        eingereicht_am=JETZT,
        entschieden_am=None,
        vorgezogen=False,
        woche=None,
    )
    return replace(basis, **werte)


@pytest.fixture
def repo():
    repo = MagicMock()
    repo.holen.return_value = _einreichung()
    repo.aendern.return_value = True
    repo.anlegen.return_value = "neu"
    repo.nachruecken.return_value = 0
    return repo


@pytest.fixture
def vergessen():
    return MagicMock()


@pytest.fixture
def dienst(repo, vergessen):
    return modul.UebungEinreichungService(
        repo,
        heute=lambda: date(2026, 12, 23),
        jetzt=lambda: JETZT,
        haeppchen_vergessen=vergessen,
    )


def test_einreichen_prueft_den_inhalt_wie_ein_haeppchen(dienst, repo):
    with pytest.raises(HaeppchenUngueltig):
        dienst.einreichen("kim", "antworten", {"aussage": "nur das"}, None)
    with pytest.raises(HaeppchenUngueltig):
        dienst.einreichen("kim", "quiz", STARTINHALT["antworten"], None)
    repo.anlegen.assert_not_called()


def test_zu_viele_offene(dienst, repo):
    repo.anlegen.return_value = None
    with pytest.raises(modul.EinreichungKonflikt):
        dienst.einreichen("kim", "antworten", STARTINHALT["antworten"], None)


@pytest.mark.parametrize(
    "tun",
    [
        lambda d: d.freigeben("kim", "e1"),
        lambda d: d.ablehnen("kim", "e1", "ton"),
        lambda d: d.vorziehen("kim", "e1"),
    ],
)
def test_nie_die_eigene(dienst, repo, tun):
    with pytest.raises(modul.EigeneUebung):
        tun(dienst)
    repo.aendern.assert_not_called()


def test_freigabe_durch_jemand_anderen(dienst, repo):
    dienst.freigeben("alex", "e1")
    repo.aendern.assert_called_once_with(
        "e1",
        ("offen",),
        status="freigegeben",
        entschieden_am=JETZT,
        entschieden_von="alex",
    )


def test_inzwischen_entschieden(dienst, repo):
    repo.aendern.return_value = False
    with pytest.raises(modul.EinreichungKonflikt):
        dienst.freigeben("alex", "e1")


def test_ablehnen_nur_mit_grund_aus_der_auswahl(dienst, repo):
    with pytest.raises(HaeppchenUngueltig):
        dienst.ablehnen("alex", "e1", "weil")
    repo.aendern.assert_not_called()


def test_zurueckziehen_leert_den_cache(dienst, repo, vergessen):
    dienst.zurueckziehen("alex", "e1", "fakten")
    assert repo.zurueckziehen.call_args.kwargs["grund"] == "fakten"
    vergessen.assert_called_once_with()


def test_nur_die_felder_des_formulars_werden_gespeichert(dienst, repo):
    roh = dict(STARTINHALT["antworten"], masche="ungeprueft", restsatz="ungeprueft")
    dienst.einreichen("kim", "antworten", roh, None)
    inhalt = repo.anlegen.call_args.args[2]
    assert set(inhalt) == {*modul.FELDER, "antworten"}
    assert all(set(a) == {"text", "urteil"} for a in inhalt["antworten"])


@pytest.mark.parametrize("wirkt, woche", [(False, MONTAG), (True, date(2026, 12, 14))])
def test_warteschlange_ruht(dienst, repo, wirkt, woche):
    with patch.object(modul, "schalter_wirksam", return_value=wirkt):
        dienst.nachruecken(woche)
    repo.nachruecken.assert_not_called()


def test_warteschlange_nimmt_nur_vor_wochenbeginn_freigegebene(dienst, repo):
    with patch.object(modul, "schalter_wirksam", return_value=True):
        dienst.nachruecken(MONTAG)
    woche, _arten, grenze = repo.nachruecken.call_args.args
    assert woche == MONTAG
    assert grenze.isoformat() == "2026-12-21T00:00:00+01:00"
