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
from domain.netz_naehe import GRUNDNAEHE
from domain.themen import NACH_SCHLUESSEL
from services import nachbarn_service
from services.nachbarn_service import (
    AEHNLICH,
    ANTWORT,
    AUSSAGE,
    GETEILT_NACHSCHLAGEN,
    NETZ_ANTWORTEN,
    THEMA,
    VARIANTE,
    WEITER_HOECHSTENS,
    WEITER_JE,
    AntwortMitNutzung,
    AussageNetz,
    Nachbar,
    NachbarnService,
    beste_zuerst,
    fuer_die_bruecke,
    je_sternbild,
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
A4 = uuid.UUID("00000000-0000-4000-8000-0000000000a4")
A5 = uuid.UUID("00000000-0000-4000-8000-0000000000a5")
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


async def test_hoechstens_netz_antworten_im_netz_alle_in_der_liste():
    ids = [uuid.UUID(int=i + 100) for i in range(NETZ_ANTWORTEN + 3)]
    service = _service(
        kuratiert=[_aussage(A, "Text", [(i, 0.5) for i in ids])],
        sichtbar=[_kurz(i) for i in ids],
    )
    netz = await service.aussage(A)
    assert len(netz.antworten) == NETZ_ANTWORTEN + 3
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
    # Die Richtung "beruht auf": nur das Original ist als solches markiert
    assert [n.original for n in nachbarn] == [False, True, False]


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


# --- Zweite Ebene (?tiefe=2): leicht, gedeckelt, ohne neue Vektorsuche ---


def _ring(*eintraege):
    return [Nachbar(id=i, art=art, text="T", kante=k) for i, art, k in eintraege]


async def test_weiter_je_nachbar_hoechstens_drei_antworten_zuerst():
    antworten = [uuid.UUID(int=800 + i) for i in range(5)]
    service = _service(
        kuratiert=[
            _aussage(A2, "Strom", [(i, 0.9 - n / 10) for n, i in enumerate(antworten)])
        ],
        sichtbar=[_kurz(i) for i in antworten],
        themen={A2: [THEMA_1]},
        meistgenutzt=[SimpleNamespace(statement_id=A3, text="Windraeder")],
    )
    ring = _ring((A2, AUSSAGE, AEHNLICH))

    await service.weiter(A, ring)

    assert [(n.id, n.kante) for n in ring[0].weiter] == [
        (i, ANTWORT) for i in antworten[:WEITER_JE]
    ]
    # Batch: eine Abfrage fuer alle Aussagen im Ring, eine fuer alle Antworten
    assert service._aussagen.kuratierte.await_count == 1
    assert service._aussagen.sichtbare_antworten.await_count == 1


async def test_weiter_thema_fuellt_auf_ohne_mitte_und_ring_zu_wiederholen():
    service = _service(
        kuratiert=[_aussage(A2, "Strom"), _aussage(A3, "Wind")],
        themen={A2: [THEMA_1]},
        meistgenutzt=[
            SimpleNamespace(statement_id=A, text="die Mitte"),
            SimpleNamespace(statement_id=A3, text="schon im Ring"),
            SimpleNamespace(statement_id=K2, text="neu"),
        ],
    )
    ring = _ring((A2, AUSSAGE, AEHNLICH), (A3, AUSSAGE, THEMA))

    await service.weiter(A, ring)

    assert [(n.id, n.kante, n.thema) for n in ring[0].weiter] == [(K2, THEMA, THEMA_1)]
    # Jedes Thema wird einmal nachgeschlagen, nicht je Nachbar
    assert service._meistgenutzte.await_count == 1


async def test_weiter_aehnlich_nur_aus_dem_zwischenspeicher():
    nachbarn_service._aehnliche_gemerkt[A2] = (
        nachbarn_service._uhr() + 100,
        "Strom",
        [(A3, "Wind")],
    )
    service = _service(
        kuratiert=[_aussage(A2, "Strom"), _aussage(A3, "Wind"), _aussage(K2, "X")]
    )
    ring = _ring((A2, AUSSAGE, AEHNLICH), (K2, AUSSAGE, THEMA))

    await service.weiter(A, ring)

    assert [(n.id, n.kante) for n in ring[0].weiter] == [(A3, AEHNLICH)]
    assert ring[1].weiter == []
    service._aussagen.search_filtered.assert_not_awaited()
    service._aussagen.ohne_widerspruch.assert_not_awaited()


async def test_weiter_gemerkte_aber_gesperrte_aehnliche_fallen_weg():
    nachbarn_service._aehnliche_gemerkt[A2] = (
        nachbarn_service._uhr() + 100,
        "Strom",
        [(A3, "gesperrt")],
    )
    service = _service(kuratiert=[_aussage(A2, "Strom")])
    ring = _ring((A2, AUSSAGE, AEHNLICH))
    await service.weiter(A, ring)
    assert ring[0].weiter == []


async def test_weiter_beitraege_im_ring_ueber_ihre_aussagen_in_einer_abfrage():
    service = _service(
        zu_antworten={K1: [_aussage(A2, " Strom ")], K2: [_aussage(A, "Mitte")]}
    )
    ring = _ring((K1, "commentary", ANTWORT), (K2, "commentary", VARIANTE))

    await service.weiter(A, ring)

    assert [(n.id, n.art, n.kante, n.text) for n in ring[0].weiter] == [
        (A2, AUSSAGE, ANTWORT, "Strom")
    ]
    assert ring[1].weiter == []
    service._aussagen.zu_antworten.assert_awaited_once_with([K1, K2])


async def test_weiter_ohne_antworten_laesst_die_antworten_der_mitte_aus():
    service = _service(
        zu_antworten={K1: [_aussage(A2, "Strom")]},
        meistgenutzt=[SimpleNamespace(statement_id=A3, text="Windraeder")],
        kuratiert=[_aussage(A2, "Strom")],
        themen={A2: [THEMA_1]},
    )
    ring = _ring((K1, "commentary", ANTWORT), (A2, AUSSAGE, AEHNLICH))

    await service.weiter(A, ring, ohne_antworten=True)

    assert ring[0].weiter == []
    assert [n.id for n in ring[1].weiter] == [A3]
    service._aussagen.zu_antworten.assert_not_awaited()


async def test_weiter_insgesamt_hoechstens_vierundzwanzig_und_keine_doppelten():
    ring_ids = [uuid.UUID(int=900 + i) for i in range(10)]
    antworten = [uuid.UUID(int=2000 + i) for i in range(40)]
    service = _service(
        # Jede Aussage im Ring hat dieselben 40 Antworten: Doppelte duerfen nicht kommen
        kuratiert=[_aussage(i, "T", [(a, 0.5) for a in antworten]) for i in ring_ids],
        sichtbar=[_kurz(a) for a in antworten],
    )
    ring = _ring(*[(i, AUSSAGE, THEMA) for i in ring_ids])

    await service.weiter(A, ring)

    alle = [n.id for r in ring for n in r.weiter]
    assert len(alle) <= WEITER_HOECHSTENS
    assert len(alle) == len(set(alle))
    assert all(len(r.weiter) <= WEITER_JE for r in ring)


async def test_weiter_ohne_ring_fragt_nichts():
    service = _service()
    await service.weiter(A, [])
    service._aussagen.kuratierte.assert_not_awaited()


# Naehe im Netz (domain/netz_naehe.py): nur aus den gezeigten Knoten


def _mit_vektoren(service, vektoren):
    abruf = AsyncMock(
        side_effect=lambda ids: {i: vektoren[i] for i in ids if i in vektoren}
    )
    service._vektoren = abruf
    return abruf


async def test_naehe_nur_aus_gezeigten_knoten_mit_einem_abruf():
    themen_gefragt = []

    def themen_von(ids):
        themen_gefragt.append(set(ids))
        return {A2: [THEMA_1], A3: [THEMA_1]}

    service = _service()
    service._themen_von = themen_von
    gleich = [1.0, 0.0]
    abruf = _mit_vektoren(service, {A: gleich, A2: gleich, A3: gleich, K1: gleich})
    ring = [
        Nachbar(id=A2, art=AUSSAGE, text="a2", kante=AEHNLICH),
        Nachbar(
            id=K1,
            art="commentary",
            text="k1",
            kante=ANTWORT,
            weiter=[Nachbar(id=A3, art=AUSSAGE, text="a3", kante=ANTWORT)],
        ),
    ]

    paare = await service.naehe(A, AUSSAGE, ring, [THEMA_1])

    abruf.assert_awaited_once()
    assert set(abruf.await_args.args[0]) == {A, A2, K1, A3}
    # Themen nur fuer Aussagen, die Mitte bringt ihre schon mit
    assert themen_gefragt == [{A2, A3}]
    assert ring[0].naehe == 1
    assert ring[1].naehe == 1
    assert ring[1].weiter[0].naehe == 1
    # A2 und A3 sind gleich, aber ohne Kante zwischen sich: ein starkes Paar
    assert any({p.a, p.b} == {A2, A3} for p in paare)
    assert all(A not in (p.a, p.b) for p in paare)


async def test_naehe_ohne_vektoren_nimmt_themen_und_grundnaehe():
    service = _service(themen={A2: [THEMA_1]})
    ring = [
        Nachbar(id=A2, art=AUSSAGE, text="a2", kante=THEMA, thema=THEMA_1),
        Nachbar(id=K1, art="commentary", text="k1", kante=ANTWORT),
    ]
    await service.naehe(A, AUSSAGE, ring, [THEMA_1])
    assert ring[0].naehe == 1
    # Kein Vektor, keine Themen am Beitrag: die Grundnaehe der Kante
    assert ring[1].naehe == GRUNDNAEHE[ANTWORT]


async def test_naehe_ohne_vektor_eines_knotens_kein_paar_aus_kosinus():
    # vektoren() laesst Gesperrte und Punkte ohne Vektor weg: K1 kommt nicht zurueck
    service = _service()
    gleich = [1.0, 0.0]
    _mit_vektoren(service, {A: gleich, A2: gleich, A3: gleich})
    ring = [
        Nachbar(id=A2, art=AUSSAGE, text="a2", kante=AEHNLICH),
        Nachbar(id=A3, art=AUSSAGE, text="a3", kante=AEHNLICH),
        Nachbar(id=K1, art="commentary", text="k1", kante=ANTWORT),
    ]

    paare = await service.naehe(A, AUSSAGE, ring, [])

    assert all(K1 not in (p.a, p.b) for p in paare)
    assert any({p.a, p.b} == {A2, A3} for p in paare)
    # Ohne Vektor und ohne Themen: nur die Grundnaehe der Kante
    assert ring[2].naehe == GRUNDNAEHE[ANTWORT]


async def test_naehe_ohne_ring_fragt_nichts():
    service = _service()
    abruf = _mit_vektoren(service, {})
    assert await service.naehe(A, AUSSAGE, []) == []
    abruf.assert_not_awaited()


# --- Mehrere Sternbilder auf der Beitragsseite (17.12.2026) ---


async def test_nur_antworten_ohne_suche_und_thema():
    service = _service(
        kuratiert=[_aussage(A, "Text", [(K1, 0.9)])],
        sichtbar=[_kurz(K1)],
        treffer=[_aussage(A2, "Strom")],
        themen={A: [THEMA_1]},
        meistgenutzt=[SimpleNamespace(statement_id=A3, text="x")],
    )
    netz = await service.aussage(A, nur_antworten=True)
    assert [(n.id, n.kante) for n in netz.nachbarn] == [(K1, ANTWORT)]
    service._aussagen.search_filtered.assert_not_awaited()
    service._meistgenutzte.assert_not_awaited()


def test_je_sternbild_zusammen_nicht_mehr_als_eines():
    assert je_sternbild(1) == NETZ_ANTWORTEN
    assert je_sternbild(2) == NETZ_ANTWORTEN // 2
    assert je_sternbild(3) == NETZ_ANTWORTEN // 3
    assert je_sternbild(0) == NETZ_ANTWORTEN


def test_fuer_die_bruecke_ohne_den_beitrag_und_gekappt():
    ids = [uuid.UUID(int=i + 100) for i in range(6)]
    netz = AussageNetz(
        id=A,
        text="Text",
        themen=[],
        antworten=[
            AntwortMitNutzung(id=i, content_type="commentary", titel="t", nutzung=1)
            for i in [ids[0], K1, *ids[1:]]
        ],
        nachbarn=[Nachbar(id=A2, art=AUSSAGE, text="x", kante=AEHNLICH)],
    )
    fuer_die_bruecke(netz, K1, 4)
    assert [a.id for a in netz.antworten] == ids[:4]
    assert [(n.id, n.kante) for n in netz.nachbarn] == [(i, ANTWORT) for i in ids[:4]]
    assert netz.mehr_antworten is True


def test_fuer_die_bruecke_passt_alles():
    netz = AussageNetz(
        id=A,
        text="Text",
        themen=[],
        antworten=[AntwortMitNutzung(id=K1, content_type="post", titel="t", nutzung=1)],
    )
    fuer_die_bruecke(netz, uuid.UUID(int=5), 4)
    assert [a.id for a in netz.antworten] == [K1]
    assert netz.mehr_antworten is False


# --- Geteilte Antwort = nah (17.12.2026) ---


async def test_geteilte_kommen_als_aehnliche_zuerst_dann_die_suche():
    service = _service(
        kuratiert=[_aussage(A, "Mitte", [(K1, 0.9), (K2, 0.8)])],
        sichtbar=[_kurz(K1), _kurz(K2)],
        treffer=[_aussage(A4, "Aus der Suche"), _aussage(A3, "auch geteilt")],
        zu_antworten={
            K1: [
                _aussage(A, "Mitte"),
                _aussage(A2, " Teilt eine "),
                _aussage(A3, "zwei"),
            ],
            K2: [_aussage(A, "Mitte"), _aussage(A3, "zwei")],
        },
    )

    netz = await service.aussage(A)

    aehnliche = [(n.id, n.text) for n in netz.nachbarn if n.kante == AEHNLICH]
    # Die meisten geteilten zuerst, dann die Suche fuellt auf; nichts doppelt
    assert aehnliche == [
        (A3, "zwei"),
        (A2, "Teilt eine"),
        (A4, "Aus der Suche"),
    ]
    # Eine Abfrage fuer alle Antworten, keine je Antwort
    service._aussagen.zu_antworten.assert_awaited_once_with([K1, K2])


async def test_geteilte_teilen_sich_den_deckel_mit_der_suche():
    andere = [_aussage(i, f"a{i.int}") for i in (A2, A3, A4, A5)]
    service = _service(
        kuratiert=[_aussage(A, "Mitte", [(K1, 0.9)])],
        sichtbar=[_kurz(K1)],
        treffer=[_aussage(A5, "Suche")],
        zu_antworten={K1: andere},
    )

    netz = await service.aussage(A)

    aehnliche = [n.id for n in netz.nachbarn if n.kante == AEHNLICH]
    assert aehnliche == [A2, A3, A4]
    # Voll: keine Vektorsuche, keine NLI-Stufe
    service._aussagen.search_filtered.assert_not_awaited()


async def test_geteilte_sind_eine_beigabe():
    service = _service(
        kuratiert=[_aussage(A, "Mitte", [(K1, 0.9)])],
        sichtbar=[_kurz(K1)],
        treffer=[_aussage(A2, "Suche")],
    )
    service._aussagen.zu_antworten.side_effect = RuntimeError("weg")

    netz = await service.aussage(A)

    assert [n.id for n in netz.nachbarn if n.kante == AEHNLICH] == [A2]


async def test_geteilte_laufen_durch_die_nli_stufe():
    """Wer der Mitte widerspricht, ist nicht "aehnlich", auch mit geteilter Antwort."""
    service = _service(
        kuratiert=[_aussage(A, "Mitte", [(K1, 0.9)])],
        sichtbar=[_kurz(K1)],
        treffer=[_aussage(A4, "Aus der Suche")],
        zu_antworten={K1: [_aussage(A2, "Gegenteil"), _aussage(A3, "passt")]},
    )
    service._aussagen.ohne_widerspruch.side_effect = lambda text, t, hoechstens=None: [
        x for x in t if x.text != "Gegenteil"
    ]

    netz = await service.aussage(A)

    assert [n.id for n in netz.nachbarn if n.kante == AEHNLICH] == [A3, A4]
    erster = service._aussagen.ohne_widerspruch.await_args_list[0]
    assert erster.args[0] == "Mitte"
    assert [n.id for n in erster.args[1]] == [A2, A3]


async def test_geteilte_urteil_gemerkt_aber_auswahl_frisch():
    """Das NLI-Urteil kommt aus dem Speicher, welche geteilt und sichtbar sind, nicht."""
    zu = {K1: [_aussage(A2, "Gegenteil"), _aussage(A3, "passt")]}
    service = _service(
        kuratiert=[_aussage(A, "Mitte", [(K1, 0.9)])],
        sichtbar=[_kurz(K1)],
        zu_antworten=zu,
    )
    nli = service._aussagen.ohne_widerspruch
    nli.side_effect = lambda text, t, hoechstens=None: [
        x for x in t if x.text != "Gegenteil"
    ]

    erst = await service.aussage(A)
    assert [n.id for n in erst.nachbarn if n.kante == AEHNLICH] == [A3]
    aufrufe = nli.await_count

    # A3 ist inzwischen verborgen (zu_antworten liefert nur Sichtbare): kein neues Urteil,
    # A3 kommt nicht ueber den Speicher zurueck, A2 bleibt draussen
    zu[K1] = [_aussage(A2, "Gegenteil")]
    zweit = await service.aussage(A)
    assert nli.await_count == aufrufe
    assert [n.id for n in zweit.nachbarn if n.kante == AEHNLICH] == []

    # Neu geteilt: nur die neue geht an das Modell; geaenderter Text wird neu beurteilt
    zu[K1] = [_aussage(A2, "jetzt einig"), _aussage(A5, "neu")]
    dritt = await service.aussage(A)
    assert [n.id for n in nli.await_args.args[1]] == [A2, A5]
    assert [n.id for n in dritt.nachbarn if n.kante == AEHNLICH] == [A2, A5]


async def test_geteilte_urteil_neu_nach_ablauf(monkeypatch):
    service = _service(
        kuratiert=[_aussage(A, "Mitte", [(K1, 0.9)])],
        sichtbar=[_kurz(K1)],
        zu_antworten={K1: [_aussage(A2, "zwei")]},
    )
    await service.aussage(A)
    vorher = service._aussagen.ohne_widerspruch.await_count
    jetzt = nachbarn_service._uhr()
    monkeypatch.setattr(
        nachbarn_service,
        "_uhr",
        lambda: jetzt + nachbarn_service.ZWISCHENSPEICHER_SEKUNDEN + 1,
    )
    await service.aussage(A)
    # Geteilte und Suche urteilen beide neu
    assert service._aussagen.ohne_widerspruch.await_count == vorher + 2


async def test_geteilte_antworten_deckel_je_aussage():
    service = _service(
        kuratiert=[
            _aussage(A, "a", [(K1, 0.9), (K2, 0.1)]),
            _aussage(A2, "a2", [(K2, 0.9), (K1, 0.1)]),
        ],
        sichtbar=[_kurz(K1), _kurz(K2)],
    )

    geteilt = await service.geteilte_antworten([A, A2], je_aussage_hoechstens=1)

    # Je Aussage nur ihre relevanteste: A prueft K1, A2 prueft K2, geteilt ist nichts
    assert geteilt == {}
    service._aussagen.sichtbare_antworten.assert_awaited_once_with([K1, K2])


async def test_naehe_deckelt_die_geteilten_und_sie_sind_eine_beigabe():
    service = _service(
        kuratiert=[_aussage(A, "a", [(K1, 0.9)]), _aussage(A2, "a2", [(K1, 0.9)])],
        sichtbar=[_kurz(K1)],
    )
    ring = [Nachbar(id=A2, art=AUSSAGE, text="a2", kante=AEHNLICH)]
    echt = service.geteilte_antworten
    aufrufe = []

    async def merken(ids, **kw):
        aufrufe.append(kw)
        return await echt(ids, **kw)

    service.geteilte_antworten = merken
    await service.naehe(A, AUSSAGE, ring, [])
    assert aufrufe == [{"je_aussage_hoechstens": GETEILT_NACHSCHLAGEN}]

    # Fehler der geteilten: die Naehe bleibt, nur ohne Zuschlag
    service._aussagen.kuratierte.side_effect = RuntimeError("weg")
    service.geteilte_antworten = echt
    await service.naehe(A, AUSSAGE, ring, [])
    assert ring[0].naehe == GRUNDNAEHE[AEHNLICH]


async def test_geteilte_antworten_nur_sichtbare_in_zwei_abfragen():
    service = _service(
        kuratiert=[
            _aussage(A, "a", [(K1, 0.9), (K2, 0.8), (H1, 0.7)]),
            _aussage(A2, "a2", [(K2, 0.9), (K1, 0.1)]),
            _aussage(A3, "a3", [(H1, 0.9)]),
        ],
        # H1 ist gesperrt: A und A3 teilen nichts Sichtbares
        sichtbar=[_kurz(K1), _kurz(K2)],
    )

    geteilt = await service.geteilte_antworten([A, A2, A3])

    assert geteilt == {frozenset((A, A2)): 2}
    service._aussagen.kuratierte.assert_awaited_once()
    service._aussagen.sichtbare_antworten.assert_awaited_once()


async def test_geteilte_antworten_unter_zwei_aussagen_fragt_nichts():
    service = _service()
    assert await service.geteilte_antworten([A, A]) == {}
    service._aussagen.kuratierte.assert_not_awaited()


async def test_naehe_eine_geteilte_antwort_macht_nah():
    service = _service(
        kuratiert=[_aussage(A, "a", [(K1, 0.9)]), _aussage(A2, "a2", [(K1, 0.9)])],
        sichtbar=[_kurz(K1)],
    )
    ring = [
        Nachbar(id=A2, art=AUSSAGE, text="a2", kante=AEHNLICH),
        Nachbar(id=A3, art=AUSSAGE, text="a3", kante=AEHNLICH),
    ]

    await service.naehe(A, AUSSAGE, ring, [])

    # Ohne Vektor und Themen: A2 teilt eine Antwort (Grund + Zuschlag), A3 nur die Grundnaehe
    assert ring[0].naehe == 0.75
    assert ring[1].naehe == GRUNDNAEHE[AEHNLICH]
    assert ring[0].naehe > ring[1].naehe


async def test_naehe_der_aussagen_geteilte_ruecken_naeher():
    service = _service(
        kuratiert=[
            _aussage(A, "a", [(K1, 0.9), (K2, 0.9)]),
            _aussage(A2, "a2", [(K1, 0.9), (K2, 0.9)]),
            _aussage(A3, "a3", [(K1, 0.9)]),
        ],
        sichtbar=[_kurz(K1), _kurz(K2)],
    )
    gleich = [1.0, 0.0]
    abruf = _mit_vektoren(service, {A: gleich, A2: [0.84, 0.54], A3: [0.84, 0.54]})

    paare = {
        frozenset((p.a, p.b)): p.naehe
        for p in await service.naehe_der_aussagen([A, A2, A3])
    }

    abruf.assert_awaited_once()
    assert set(paare) == {frozenset((A, A2)), frozenset((A, A3)), frozenset((A2, A3))}
    # Gleicher Kosinus zu A, aber A2 teilt zwei Antworten, A3 eine
    assert paare[frozenset((A, A2))] > paare[frozenset((A, A3))]


async def test_naehe_der_aussagen_unter_zwei_fragt_nichts():
    service = _service()
    abruf = _mit_vektoren(service, {})
    assert await service.naehe_der_aussagen([A]) == []
    abruf.assert_not_awaited()
