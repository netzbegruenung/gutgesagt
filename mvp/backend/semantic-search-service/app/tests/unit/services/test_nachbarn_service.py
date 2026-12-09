"""
Das Netz (Schalter detail_netz, services/nachbarn_service.py): Nachbarn nur aus
vorhandenen Verknuepfungen, nur Sichtbares.
"""

import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from domain.models.content_type import ContentType
from domain.models.statement import AntwortKurz
from domain.themen import NACH_SCHLUESSEL
from services import nachbarn_service
from services.nachbarn_service import (
    AEHNLICH,
    ANTWORT,
    AUSSAGE,
    NETZ_ANTWORTEN,
    THEMA,
    VARIANTE,
    NachbarnService,
    beste_zuerst,
    zwischenspeicher_leeren,
)

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]


@pytest.fixture(autouse=True)
def leerer_zwischenspeicher():
    zwischenspeicher_leeren()
    yield
    zwischenspeicher_leeren()


A = uuid.UUID("00000000-0000-4000-8000-0000000000a1")
A2 = uuid.UUID("00000000-0000-4000-8000-0000000000a2")
A3 = uuid.UUID("00000000-0000-4000-8000-0000000000a3")
K1 = uuid.UUID("00000000-0000-4000-8000-0000000000b1")
K2 = uuid.UUID("00000000-0000-4000-8000-0000000000b2")
H1 = uuid.UUID("00000000-0000-4000-8000-0000000000c1")
THEMA_1 = next(iter(NACH_SCHLUESSEL))


def _aussage(id_, text, antworten=()):
    return SimpleNamespace(
        id=id_,
        text=text,
        replysuggestions=[SimpleNamespace(id=a, relevance=r) for a, r in antworten],
    )


def _kurz(id_, typ=ContentType.COMMENTARY, titel="Titel"):
    return AntwortKurz(id=id_, content_type=typ, titel=titel)


def _service(
    kuratiert=(),
    sichtbar=(),
    treffer=(),
    themen=None,
    meistgenutzt=(),
    nutzung=None,
    zu_antwort=(),
    original=None,
    varianten=(),
    zu_antworten=None,
    verknuepft=None,
):
    aussagen = MagicMock()
    aussagen.settings = SimpleNamespace(aussage_vorschlag_schwelle=0.885)
    kuratiert_ids = {k.id: k for k in kuratiert}
    aussagen.kuratierte = AsyncMock(
        side_effect=lambda ids: [kuratiert_ids[i] for i in ids if i in kuratiert_ids]
    )
    sichtbar_ids = {s.id: s for s in sichtbar}
    aussagen.sichtbare_antworten = AsyncMock(
        side_effect=lambda ids: [sichtbar_ids[i] for i in ids if i in sichtbar_ids]
    )
    aussagen.search_filtered = AsyncMock(return_value=list(treffer))
    aussagen.ohne_widerspruch = AsyncMock(
        side_effect=lambda text, t, hoechstens=None: list(t)
    )
    aussagen.zu_antwort = AsyncMock(return_value=list(zu_antwort))
    zu_antworten = zu_antworten or {}
    aussagen.zu_antworten = AsyncMock(
        side_effect=lambda ids: {i: zu_antworten[i] for i in ids if i in zu_antworten}
    )
    themen = themen or {}
    var = MagicMock()
    var.original_von.return_value = original
    var.varianten_von.return_value = list(varianten)
    verknuepft = verknuepft or {}
    var.verknuepfte.side_effect = lambda ids: {
        i: verknuepft[i] for i in ids if i in verknuepft
    }
    return NachbarnService(
        aussagen,
        lambda ids: {i: themen.get(i, []) for i in ids},
        AsyncMock(return_value=list(meistgenutzt)),
        lambda ids: nutzung or {},
        var,
    )


async def test_nicht_kuratierte_aussage_gibt_es_nicht():
    assert await _service().aussage(A) is None


async def test_aussage_mit_antworten_aehnlichen_und_thema():
    service = _service(
        kuratiert=[_aussage(A, " Die Waermepumpe ist teuer. ", [(H1, 0.9), (K1, 0.8)])],
        sichtbar=[_kurz(H1, ContentType.GENERIC_TEXT), _kurz(K1)],
        treffer=[_aussage(A, "selbst"), _aussage(A2, "Strom ist zu teuer")],
        themen={A: [THEMA_1], A2: [THEMA_1]},
        meistgenutzt=[
            SimpleNamespace(statement_id=A, text="selbst"),
            SimpleNamespace(statement_id=A2, text="schon da"),
            SimpleNamespace(statement_id=A3, text="Windraeder bringen nichts"),
        ],
        nutzung={str(H1): 50, str(K1): 3},
    )

    netz = await service.aussage(A)

    assert netz.text == "Die Waermepumpe ist teuer."
    assert netz.themen == [THEMA_1]
    # Kommentare zuerst, auch wenn die Hintergrundinfo mehr genutzt ist
    assert [a.id for a in netz.antworten] == [K1, H1]
    kanten = [(n.id, n.kante, n.art) for n in netz.nachbarn]
    assert kanten == [
        (K1, ANTWORT, "commentary"),
        (H1, ANTWORT, "generic_text"),
        (A2, AEHNLICH, AUSSAGE),
        (A3, THEMA, AUSSAGE),
    ]
    # Aussagen tragen das Motiv ihres ersten Themas, die Themen-Kante ihr Thema
    assert netz.nachbarn[2].motiv == NACH_SCHLUESSEL[THEMA_1].motiv
    assert netz.nachbarn[3].thema == THEMA_1


async def test_aehnliche_wie_nicht_dabei_gefiltert():
    service = _service(kuratiert=[_aussage(A, "Text")])
    await service.aussage(A)
    aufruf = service._aussagen.search_filtered.await_args
    assert aufruf.kwargs["nur_kuratiert"] is True
    assert aufruf.kwargs["min_similarity"] == 0.885
    service._aussagen.ohne_widerspruch.assert_awaited()


async def test_hoechstens_vier_antworten_im_netz_alle_in_der_liste():
    ids = [uuid.UUID(int=i + 100) for i in range(7)]
    service = _service(
        kuratiert=[_aussage(A, "Text", [(i, 0.5) for i in ids])],
        sichtbar=[_kurz(i) for i in ids],
    )
    netz = await service.aussage(A)
    assert len(netz.antworten) == 7
    assert len([n for n in netz.nachbarn if n.kante == ANTWORT]) == NETZ_ANTWORTEN


async def test_unsichtbare_antworten_fehlen():
    service = _service(
        kuratiert=[_aussage(A, "Text", [(K1, 0.9), (K2, 0.8)])], sichtbar=[_kurz(K2)]
    )
    netz = await service.aussage(A)
    assert [a.id for a in netz.antworten] == [K2]


def test_beste_zuerst_bei_gleichstand_bleibt_reihenfolge():
    reihe = beste_zuerst([_kurz(K1), _kurz(K2)], {})
    assert [a.id for a in reihe] == [K1, K2]


async def test_unsichtbarer_beitrag_gibt_es_nicht():
    assert await _service().beitrag(K1) is None


async def test_beitrag_mit_aussage_original_und_variante():
    service = _service(
        sichtbar=[_kurz(K1), _kurz(K2, titel="Original"), _kurz(H1)],
        zu_antwort=[_aussage(A, "Aussage")],
        themen={A: [THEMA_1]},
        original=K2,
        varianten=[H1, uuid.UUID(int=999)],
    )
    nachbarn = await service.beitrag(K1)
    assert [(n.id, n.kante, n.art) for n in nachbarn] == [
        (A, ANTWORT, AUSSAGE),
        (K2, VARIANTE, "commentary"),
        (H1, VARIANTE, "commentary"),
    ]
    assert nachbarn[0].motiv == NACH_SCHLUESSEL[THEMA_1].motiv


async def test_aehnliche_gemerkt_aber_sichtbarkeit_frisch():
    service = _service(
        kuratiert=[_aussage(A, "Text"), _aussage(A2, "Zwei"), _aussage(A3, "Drei")],
        treffer=[_aussage(A2, "Zwei"), _aussage(A3, "Drei")],
    )
    erst = await service.aussage(A)
    assert [n.id for n in erst.nachbarn if n.kante == AEHNLICH] == [A2, A3]

    # A3 ist inzwischen gesperrt: kein neuer Suchlauf, aber A3 faellt heraus
    texte = {A: "Text", A2: "Zwei"}
    service._aussagen.kuratierte.side_effect = lambda ids: [
        _aussage(i, texte[i]) for i in ids if i in texte
    ]
    zweit = await service.aussage(A)
    assert service._aussagen.search_filtered.await_count == 1
    assert [n.id for n in zweit.nachbarn if n.kante == AEHNLICH] == [A2]


async def test_aehnliche_neu_nach_ablauf(monkeypatch):
    service = _service(kuratiert=[_aussage(A, "Text")])
    await service.aussage(A)
    jetzt = nachbarn_service._uhr()
    monkeypatch.setattr(
        nachbarn_service,
        "_uhr",
        lambda: jetzt + nachbarn_service.ZWISCHENSPEICHER_SEKUNDEN + 1,
    )
    await service.aussage(A)
    assert service._aussagen.search_filtered.await_count == 2


async def test_gleiches_thema_ueber_mehrere_themen_hoechstens_drei():
    zweites = list(NACH_SCHLUESSEL)[1]
    ids = [uuid.UUID(int=500 + i) for i in range(5)]
    meist = {
        THEMA_1: [SimpleNamespace(statement_id=ids[0], text="a")],
        zweites: [SimpleNamespace(statement_id=i, text="b") for i in ids[1:]],
    }
    service = _service(kuratiert=[_aussage(A, "Text")], themen={A: [THEMA_1, zweites]})
    service._meistgenutzte = AsyncMock(side_effect=lambda t, h: meist[t])
    netz = await service.aussage(A)
    thema = [n for n in netz.nachbarn if n.kante == THEMA]
    assert [n.id for n in thema] == ids[:3]
    assert [n.thema for n in thema] == [THEMA_1, zweites, zweites]


async def test_verstecktes_original_und_versteckte_varianten_belegen_keinen_platz():
    sichtbare = [uuid.UUID(int=700 + i) for i in range(6)]
    service = _service(
        sichtbar=[_kurz(K1)] + [_kurz(v) for v in sichtbare],
        original=K2,  # nicht sichtbar
        varianten=[uuid.UUID(int=999)] + sichtbare,
    )
    nachbarn = await service.beitrag(K1)
    assert [n.id for n in nachbarn] == sichtbare[:5]


async def test_mehr_antworten_als_nachgeschlagen():
    ids = [
        uuid.UUID(int=1000 + i)
        for i in range(nachbarn_service.ANTWORTEN_HOECHSTENS + 1)
    ]
    service = _service(kuratiert=[_aussage(A, "Text", [(i, 0.5) for i in ids])])
    assert (await service.aussage(A)).mehr_antworten is True


# Zahl der Nachbarn je Treffer (Keimling an der Karte)


async def test_anzahl_wie_das_netz_des_beitrags():
    """Dieselben Quellen und Grenzen wie beitrag(): die Zahl passt zum Netz."""
    unsichtbar = uuid.UUID(int=999)
    sichtbare = [uuid.UUID(int=700 + i) for i in range(6)]
    aussagen = [_aussage(uuid.UUID(int=800 + i), "A") for i in range(4)]
    service = _service(
        sichtbar=[_kurz(K1), _kurz(K2)] + [_kurz(v) for v in sichtbare],
        zu_antwort=aussagen,
        original=K2,
        varianten=[unsichtbar] + sichtbare,
        zu_antworten={K1: aussagen},
        verknuepft={K1: [K2, unsichtbar] + sichtbare},
    )

    netz = await service.beitrag(K1)
    anzahl = await service.anzahl_je_beitrag([K1, H1])

    assert anzahl == {K1: len(netz), H1: 0}
    assert anzahl[K1] == 3 + 5


async def test_anzahl_fuer_alle_treffer_mit_einer_abfrage_je_quelle():
    service = _service(
        sichtbar=[_kurz(K2)],
        zu_antworten={K1: [_aussage(A, "A")], H1: [_aussage(A, "A")]},
        verknuepft={K1: [K2], H1: [K2]},
    )

    anzahl = await service.anzahl_je_beitrag([K1, H1, K1])

    assert anzahl == {K1: 2, H1: 2}
    service._aussagen.zu_antworten.assert_awaited_once()
    service._aussagen.sichtbare_antworten.assert_awaited_once()
    assert service._varianten.verknuepfte.call_count == 1
    service._aussagen.zu_antwort.assert_not_awaited()


async def test_anzahl_gemerkt_und_neu_nach_ablauf(monkeypatch):
    service = _service(zu_antworten={K1: [_aussage(A, "A")]})
    assert await service.anzahl_je_beitrag([K1]) == {K1: 1}
    # Zweiter Abruf aus dem Speicher, auch fuer eine Teilmenge
    assert await service.anzahl_je_beitrag([K1]) == {K1: 1}
    assert service._aussagen.zu_antworten.await_count == 1

    jetzt = nachbarn_service._uhr()
    monkeypatch.setattr(
        nachbarn_service,
        "_uhr",
        lambda: jetzt + nachbarn_service.ZWISCHENSPEICHER_SEKUNDEN + 1,
    )
    await service.anzahl_je_beitrag([K1])
    assert service._aussagen.zu_antworten.await_count == 2


async def test_anzahl_ohne_treffer_fragt_nichts():
    service = _service()
    assert await service.anzahl_je_beitrag([]) == {}
    service._aussagen.zu_antworten.assert_not_awaited()


async def test_anzahl_speicher_bleibt_begrenzt(monkeypatch):
    monkeypatch.setattr(nachbarn_service, "ANZAHL_GEMERKT_HOECHSTENS", 2)
    service = _service()
    await service.anzahl_je_beitrag([uuid.UUID(int=1), uuid.UUID(int=2)])
    await service.anzahl_je_beitrag([uuid.UUID(int=3)])
    assert len(nachbarn_service._anzahl_gemerkt) <= 2
