"""Suchrueckmeldung: was der Dienst speichert und wann er es loescht."""

import asyncio
from datetime import date
from unittest.mock import Mock

import pytest

from core.config import Settings
from services import suche_rueckmeldung_service as modul
from services.suche_rueckmeldung_service import (
    TREFFER_MAX,
    GezeigterTreffer,
    SucheRueckmeldung,
    SucheRueckmeldungService,
    aufbewahrungsgrenze,
    rueckmeldung_an,
)

pytestmark = pytest.mark.unit


def test_speichert_nur_tag_und_angaben():
    repo = Mock()
    SucheRueckmeldungService(repo).senden(
        SucheRueckmeldung(
            suchtext="Heizung",
            gezeigte_treffer=[GezeigterTreffer("b1", "beste", 0.5)],
            markierter_treffer=None,
            freitext="nur Verkehr",
        ),
        heute=date(2026, 11, 30),
    )

    werte = repo.anlegen.call_args.kwargs
    assert werte == {
        "suchtext": "Heizung",
        "aussage_id": None,
        "aussage_text": None,
        "themenfilter": None,
        "gezeigte_treffer": [{"beitrag_id": "b1", "gruppe": "beste", "score": 0.5}],
        "markierter_treffer": None,
        "freitext": "nur Verkehr",
        "eingegangen_am": date(2026, 11, 30),
    }


def test_schneidet_treffer_ab():
    repo = Mock()
    SucheRueckmeldungService(repo).senden(
        SucheRueckmeldung(
            suchtext="x",
            gezeigte_treffer=[
                GezeigterTreffer(f"b{i}", "beste") for i in range(TREFFER_MAX + 5)
            ],
        )
    )

    assert len(repo.anlegen.call_args.kwargs["gezeigte_treffer"]) == TREFFER_MAX


def test_frist_90_tage():
    assert aufbewahrungsgrenze(date(2026, 11, 30)) == date(2026, 9, 1)


def test_alte_loeschen_vor_der_grenze():
    repo = Mock()
    repo.loeschen_vor.return_value = 3

    assert SucheRueckmeldungService(repo).alte_loeschen(date(2026, 11, 30)) == 3
    repo.loeschen_vor.assert_called_once_with(date(2026, 9, 1))


def test_not_aus():
    assert rueckmeldung_an(Settings()) is True
    assert rueckmeldung_an(Settings(suche_rueckmeldung_aktiv=False)) is False


@pytest.mark.asyncio
async def test_loeschlauf_laeuft_weiter_nach_fehler():
    service = Mock()
    aufrufe = []

    def loeschen():
        aufrufe.append(1)
        if len(aufrufe) == 1:
            raise RuntimeError("weg")
        return 0

    service.alte_loeschen.side_effect = loeschen

    task = asyncio.create_task(modul.loeschen_im_takt(service, takt_sekunden=0.01))
    # Auf den zweiten Lauf warten statt fest 50 ms: unter Last in CI reichte das nicht
    for _ in range(200):
        if service.alte_loeschen.call_count >= 2:
            break
        await asyncio.sleep(0.01)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert service.alte_loeschen.call_count >= 2
