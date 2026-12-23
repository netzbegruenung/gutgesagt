"""
Beste Antworten der Themenseite (#1093, services/themenseite_service.py).
"""

import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from services import themenseite_service
from services.themen_aussagen_service import AussageDesThemas
from services.themenseite_service import (
    BESTE_HOECHSTENS,
    KANDIDATEN,
    VORRAT,
    ThemenseiteService,
    zwischenspeicher_leeren,
)

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]


@pytest.fixture(autouse=True)
def leerer_zwischenspeicher():
    zwischenspeicher_leeren()
    yield
    zwischenspeicher_leeren()


def _ids(anzahl):
    return [uuid.uuid4() for _ in range(anzahl)]


def _aussage(text, antwort_ids):
    return AussageDesThemas(uuid.uuid4(), text, len(antwort_ids), 0, tuple(antwort_ids))


def _service(
    aussagen, guete, nutzung=None, autor=None, keine_kommentare=(), gesperrt=()
):
    """``guete`` je Antwort; ``keine_kommentare`` sind da, aber anderer Typ oder gesperrt."""
    liste = MagicMock()
    liste.meistgenutzte = AsyncMock(return_value=(aussagen, len(aussagen)))
    kommentare = MagicMock()
    kommentare.viele = AsyncMock(
        side_effect=lambda ids: [
            SimpleNamespace(id=i, original_author=(autor or {}).get(i, "a"))
            for i in ids
            if i not in keine_kommentare
        ]
    )
    lesen = MagicMock()
    lesen.viele = AsyncMock(
        side_effect=lambda ids: [
            SimpleNamespace(id=a.statement_id, text=a.text)
            for a in aussagen
            if a.statement_id in ids and a.statement_id not in gesperrt
        ]
    )
    werte = AsyncMock(side_effect=lambda ks: {k.id: guete.get(k.id) for k in ks})
    zaehler = MagicMock(
        side_effect=lambda ids: {str(i): (nutzung or {}).get(i, 0) for i in ids}
    )
    return (
        ThemenseiteService(liste, kommentare, lesen, zaehler, werte),
        liste,
        kommentare,
        werte,
    )


async def test_hoechstens_drei_nach_guete_dann_nutzung():
    a, b, c, d, ohne = _ids(5)
    erste, zweite = _aussage("Erste", [a, b, ohne]), _aussage("Zweite", [c, d])
    service, *_ = _service(
        [erste, zweite],
        guete={a: 6, b: 9, c: 8, d: 8},
        nutzung={d: 5, c: 2, ohne: 100},
    )

    beste = await service.beste("klima")

    assert len(beste) == BESTE_HOECHSTENS
    assert [(x.kommentar.id, x.aussage.text) for x in beste] == [
        (b, "Erste"),
        (d, "Zweite"),
        (c, "Zweite"),
    ]


async def test_antwort_an_zwei_aussagen_steht_einmal():
    a = uuid.uuid4()
    service, *_ = _service(
        [_aussage("Meistgenutzt", [a]), _aussage("Andere", [a])], guete={a: 5}
    )

    beste = await service.beste("klima")

    assert [x.aussage.text for x in beste] == ["Meistgenutzt"]


async def test_hintergrundinfo_ist_keine_beste_antwort():
    info = uuid.uuid4()
    service, *_ = _service(
        [_aussage("Nur Hintergrundinfo", [info])], guete={}, keine_kommentare=[info]
    )

    assert await service.beste("klima") == []


async def test_leeres_thema_fragt_nichts_ab():
    service, _, kommentare, werte = _service([], guete={})

    assert await service.beste("klima") == []
    werte.assert_not_awaited()


async def test_blockierte_fehlen_und_die_naechsten_ruecken_nach():
    ids = _ids(VORRAT + 2)
    # Die ersten VORRAT Antworten stammen alle von der blockierten Person.
    service, *_ = _service(
        [_aussage("Eine", ids)],
        guete={i: 9 for i in ids[:VORRAT]} | {i: 3 for i in ids[VORRAT:]},
        autor={i: "x" for i in ids[:VORRAT]},
    )

    beste = await service.beste("klima", frozenset({"x"}))
    assert [b.kommentar.id for b in beste] == ids[VORRAT:]

    # Fuer alle anderen bleibt es bei der Guete, auch aus dem Zwischenspeicher.
    beste = await service.beste("klima")
    assert [b.kommentar.id for b in beste] == ids[:BESTE_HOECHSTENS]


async def test_vergleicht_hoechstens_die_meistgenutzten():
    ids = _ids(KANDIDATEN + 1)
    service, _, kommentare, _ = _service(
        [_aussage("Viele", ids)], guete={}, nutzung={ids[-1]: 7}
    )

    await service.beste("klima")

    verglichen = kommentare.viele.await_args_list[0].args[0]
    assert len(verglichen) == KANDIDATEN
    assert verglichen[0] == ids[-1]


async def test_reihenfolge_zwischengespeichert_kommentare_frisch(monkeypatch):
    a, b = _ids(2)
    gesperrt = []
    service, liste, _, werte = _service(
        [_aussage("Eine", [a, b])], guete={a: 9, b: 4}, keine_kommentare=gesperrt
    )

    await service.beste("klima")
    gesperrt.append(a)
    beste = await service.beste("klima")
    assert [x.kommentar.id for x in beste] == [b]
    assert werte.await_count == 1

    jetzt = themenseite_service._gemerkt.uhr()
    monkeypatch.setattr(
        themenseite_service._gemerkt,
        "uhr",
        lambda: jetzt + themenseite_service.ZWISCHENSPEICHER_SEKUNDEN + 1,
    )
    await service.beste("klima")
    assert liste.meistgenutzte.await_count == 2


async def test_antwort_an_eben_gesperrter_aussage_faellt_sofort_weg():
    a, b = _ids(2)
    erste, zweite = _aussage("Erste", [a]), _aussage("Zweite", [b])
    gesperrt = []
    service, *_ = _service([erste, zweite], guete={a: 9, b: 4}, gesperrt=gesperrt)

    assert len(await service.beste("klima")) == 2
    gesperrt.append(erste.statement_id)
    assert [x.aussage.text for x in await service.beste("klima")] == ["Zweite"]
