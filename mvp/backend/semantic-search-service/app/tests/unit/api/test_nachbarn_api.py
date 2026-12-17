"""
GET /api/v1/nachbarn/aussage/{id} und /beitrag/{id} (Netz, Schalter detail_netz).

Aus: 200 mit aktiv false (die Seiten fragen automatisch, CODING_STANDARDS.md "Endpoints").
Die Zahl "gesucht" gehoert zum Paket detail_netz (frueher detail_netz_gesucht) und
braucht den Not-Aus null_treffer_anzahl.
"""

import uuid
from unittest.mock import AsyncMock, Mock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import nachbarn as modul
from api.v1.nachbarn import gerundet, router
from domain.themen import NACH_SCHLUESSEL
from services.nachbarn_service import (
    AEHNLICH,
    ANTWORT,
    THEMA,
    AntwortMitNutzung,
    AussageNetz,
    Nachbar,
)
from domain.netz_naehe import Paar

URL = "/api/v1/nachbarn"
A = uuid.UUID("00000000-0000-4000-8000-0000000000a1")
A2 = uuid.UUID("00000000-0000-4000-8000-0000000000a2")
K1 = uuid.UUID("00000000-0000-4000-8000-0000000000b1")
THEMA_1 = next(iter(NACH_SCHLUESSEL))

pytestmark = pytest.mark.unit


def _netz():
    return AussageNetz(
        id=A,
        text="Die Waermepumpe ist teuer.",
        themen=[THEMA_1, "gibt-es-nicht"],
        antworten=[
            AntwortMitNutzung(id=K1, content_type="commentary", titel="T", nutzung=4)
        ],
        nachbarn=[
            Nachbar(id=K1, art="commentary", text="T", kante=ANTWORT),
            Nachbar(id=A2, art="aussage", text="Strom", kante=AEHNLICH, motiv="m.svg"),
            Nachbar(id=A2, art="aussage", text="Strom", kante=THEMA, thema=THEMA_1),
        ],
    )


def _client(an=True, notaus=True, netz=None, beitrag=None, gesucht=None):
    app = FastAPI()
    app.include_router(router, prefix=URL)
    service = Mock()
    service.aussage = AsyncMock(return_value=netz)
    service.beitrag = AsyncMock(return_value=beitrag)
    service.weiter = AsyncMock()
    service.naehe = AsyncMock(return_value=[])
    service.naehe_der_aussagen = AsyncMock(return_value=[])
    sot = Mock()
    sot.schon_gesucht = AsyncMock(return_value=gesucht)
    schalter = {"detail_netz": an}
    patcher = patch.multiple(
        modul,
        get_nachbarn_service=Mock(return_value=service),
        schalter_wirksam=Mock(side_effect=lambda name: schalter[name]),
        notaus_wirksam=Mock(return_value=notaus),
        get_suchen_ohne_treffer_service=Mock(return_value=sot),
        get_statement_service=Mock(),
    )
    return patcher, TestClient(app), service


@pytest.mark.parametrize("pfad", [f"/aussage/{A}", f"/beitrag/{K1}"])
def test_aus_heisst_200_ohne_daten(pfad):
    patcher, client, service = _client(an=False)
    with patcher:
        antwort = client.get(URL + pfad)
    assert antwort.status_code == 200
    assert antwort.json()["aktiv"] is False
    assert antwort.json()["nachbarn"] == []
    service.aussage.assert_not_awaited()
    service.beitrag.assert_not_awaited()


@pytest.mark.parametrize("pfad", [f"/aussage/{A}", f"/beitrag/{K1}"])
def test_nicht_sichtbar_404(pfad):
    patcher, client, _ = _client(netz=None, beitrag=None)
    with patcher:
        assert client.get(URL + pfad).status_code == 404


def test_aussage_mit_themen_antworten_und_nachbarn():
    patcher, client, _ = _client(netz=_netz())
    with patcher:
        daten = client.get(f"{URL}/aussage/{A}").json()
    assert daten["aktiv"] is True
    assert daten["aussage"]["text"] == "Die Waermepumpe ist teuer."
    # Unbekannte Themen fallen weg, bekannte kommen mit Name und Motiv
    assert [t["schluessel"] for t in daten["aussage"]["themen"]] == [THEMA_1]
    assert daten["aussage"]["themen"][0]["motiv"]
    assert daten["antworten"] == [
        {"id": str(K1), "content_type": "commentary", "titel": "T", "nutzung": 4}
    ]
    assert [n["kante"] for n in daten["nachbarn"]] == [ANTWORT, AEHNLICH, THEMA]
    assert daten["nachbarn"][2]["thema"]["schluessel"] == THEMA_1
    assert daten["gesucht"] is None


def test_gesucht_kommt_mit_dem_paket():
    """Schalter-Diaet 14.12.2026: kein eigener Schalter mehr, das Paket detail_netz reicht."""
    patcher, client, _ = _client(netz=_netz(), gesucht=7)
    with patcher:
        assert client.get(f"{URL}/aussage/{A}").json()["gesucht"] == 7


def test_gesucht_nicht_bei_notaus():
    patcher, client, _ = _client(netz=_netz(), notaus=False, gesucht=7)
    with patcher:
        assert client.get(f"{URL}/aussage/{A}").json()["gesucht"] is None


def test_gesucht_gerundet():
    patcher, client, _ = _client(netz=_netz(), gesucht=34)
    with patcher:
        assert client.get(f"{URL}/aussage/{A}").json()["gesucht"] == 30


@pytest.mark.parametrize(
    "roh, erwartet",
    [(None, None), (3, 3), (9, 9), (10, 10), (14, 10), (15, 20), (25, 30), (96, 100)],
)
def test_rundung(roh, erwartet):
    assert gerundet(roh) == erwartet


def test_beitrag_nachbarn():
    patcher, client, _ = _client(
        beitrag=[
            Nachbar(id=A, art="aussage", text="Aussage", kante=ANTWORT, motiv="m.svg")
        ]
    )
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}").json()
    assert daten["nachbarn"] == [
        {
            "id": str(A),
            "art": "aussage",
            "text": "Aussage",
            "kante": ANTWORT,
            "motiv": "m.svg",
            "thema": None,
            "naehe": None,
            "original": False,
            "weiter": [],
        }
    ]
    assert daten["paare"] == []


def test_naehe_an_kanten_und_starke_paare():
    patcher, client, service = _client(netz=_netz())

    async def naehe(mitte, art, ring, themen=None):
        assert (mitte, art, themen) == (A, "aussage", [THEMA_1, "gibt-es-nicht"])
        ring[0].naehe = 0.7
        return [Paar(K1, A2, 0.66)]

    service.naehe.side_effect = naehe
    with patcher:
        daten = client.get(f"{URL}/aussage/{A}").json()
    assert daten["nachbarn"][0]["naehe"] == 0.7
    assert daten["nachbarn"][1]["naehe"] is None
    assert daten["paare"] == [{"a": str(K1), "b": str(A2), "naehe": 0.66}]


@pytest.mark.parametrize("pfad", [f"/aussage/{A}", f"/beitrag/{K1}"])
def test_naehe_ist_eine_beigabe(pfad):
    beitrag = [Nachbar(id=A, art="aussage", text="Aussage", kante=ANTWORT)]
    patcher, client, service = _client(netz=_netz(), beitrag=beitrag)

    async def kaputt(mitte, art, ring, themen=None):
        ring[0].naehe = 0.5
        raise RuntimeError("qdrant weg")

    service.naehe.side_effect = kaputt
    with patcher:
        antwort = client.get(URL + pfad)
    assert antwort.status_code == 200
    assert antwort.json()["paare"] == []
    assert all(n["naehe"] is None for n in antwort.json()["nachbarn"])


def test_fehler_500_ohne_details():
    patcher, client, service = _client()
    service.aussage.side_effect = RuntimeError("geheim")
    with patcher:
        antwort = client.get(f"{URL}/aussage/{A}")
    assert antwort.status_code == 500
    assert "geheim" not in antwort.text


# --- ?tiefe=2: die zweite Ebene ---


def _mit_weiter(mitte, ring, **_):
    ring[0].weiter = [
        Nachbar(id=A, art="aussage", text="Weiter", kante=THEMA, thema=THEMA_1)
    ]


@pytest.mark.parametrize("pfad", [f"/aussage/{A}", f"/beitrag/{K1}"])
def test_ohne_tiefe_keine_zweite_ebene(pfad):
    patcher, client, service = _client(
        netz=_netz(), beitrag=[Nachbar(id=A, art="aussage", text="A", kante=ANTWORT)]
    )
    with patcher:
        daten = client.get(URL + pfad).json()
    service.weiter.assert_not_awaited()
    assert all(n["weiter"] == [] for n in daten["nachbarn"])


def test_aussage_tiefe_zwei_liefert_weiter_am_nachbarn():
    patcher, client, service = _client(netz=_netz())
    service.weiter.side_effect = _mit_weiter
    with patcher:
        daten = client.get(f"{URL}/aussage/{A}?tiefe=2").json()
    service.weiter.assert_awaited_once()
    assert service.weiter.await_args.args[0] == A
    weiter = daten["nachbarn"][0]["weiter"]
    assert [(w["id"], w["kante"], w["thema"]["schluessel"]) for w in weiter] == [
        (str(A), THEMA, THEMA_1)
    ]
    # Die zweite Ebene hat keine dritte
    assert "weiter" not in weiter[0]


def test_beitrag_tiefe_zwei_liefert_weiter():
    patcher, client, service = _client(
        beitrag=[Nachbar(id=A2, art="aussage", text="A", kante=ANTWORT)]
    )
    service.weiter.side_effect = _mit_weiter
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}?tiefe=2").json()
    assert service.weiter.await_args.args[0] == K1
    assert daten["nachbarn"][0]["weiter"][0]["text"] == "Weiter"


def test_zweite_ebene_ist_eine_beigabe_fehler_lassen_die_erste_stehen():
    patcher, client, service = _client(netz=_netz())
    service.weiter.side_effect = RuntimeError("geheim")
    with patcher:
        antwort = client.get(f"{URL}/aussage/{A}?tiefe=2")
    assert antwort.status_code == 200
    assert len(antwort.json()["nachbarn"]) == 3
    assert "geheim" not in antwort.text


@pytest.mark.parametrize("tiefe", ["0", "3", "x"])
def test_tiefe_nur_eins_oder_zwei(tiefe):
    patcher, client, _ = _client(netz=_netz())
    with patcher:
        assert client.get(f"{URL}/aussage/{A}?tiefe={tiefe}").status_code == 422


# --- Sternbild der Aussage auf der Beitragsseite ---


def test_beitrag_bringt_das_sternbild_seiner_aussage():
    patcher, client, service = _client(
        netz=_netz(),
        beitrag=[Nachbar(id=A, art="aussage", text="Aussage", kante=ANTWORT)],
    )
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}?tiefe=2").json()
    service.aussage.assert_awaited_once_with(A)
    stern = daten["sternbild"]
    assert stern["aussage"]["id"] == str(A)
    assert stern["antworten"] == [
        {"id": str(K1), "content_type": "commentary", "titel": "T", "nutzung": 4}
    ]
    assert len(stern["nachbarn"]) == 3
    # Ohne "gesucht": das gehoert zur Aussageseite
    assert stern["gesucht"] is None
    # Die Antworten der Aussage bekommen keine zweite Ebene
    assert service.weiter.await_args_list[-1].kwargs == {"ohne_antworten": True}


def test_mit_sternbild_weder_tiefe_noch_naehe_des_beitrags():
    variante = Nachbar(id=A2, art="commentary", text="V", kante="variante")
    patcher, client, service = _client(
        netz=_netz(),
        beitrag=[Nachbar(id=A, art="aussage", text="Aussage", kante=ANTWORT), variante],
    )
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}?tiefe=2").json()
    # Zweite Ebene und Naehe nur fuer das Sternbild (Mitte: die Aussage), nie fuer den Beitrag
    assert [c.args[0] for c in service.weiter.await_args_list] == [A]
    assert [c.args[0] for c in service.naehe.await_args_list] == [A]
    assert daten["sternbild"]["aussage"]["id"] == str(A)
    # Die Varianten kommen weiter mit (die Seite haengt sie an den Beitrag)
    assert [(n["id"], n["kante"]) for n in daten["nachbarn"]] == [
        (str(A), ANTWORT),
        (str(A2), "variante"),
    ]
    assert daten["paare"] == []


def test_ohne_sternbild_tiefe_und_naehe_des_beitrags():
    patcher, client, service = _client(
        beitrag=[Nachbar(id=A, art="aussage", text="Aussage", kante=ANTWORT)]
    )
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}?tiefe=2").json()
    assert daten["sternbild"] is None
    assert [c.args[0] for c in service.weiter.await_args_list] == [K1]
    assert [c.args[0] for c in service.naehe.await_args_list] == [K1]


def test_beitrag_ohne_aussage_ohne_sternbild():
    patcher, client, service = _client(
        netz=_netz(),
        beitrag=[Nachbar(id=A2, art="commentary", text="V", kante="variante")],
    )
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}").json()
    service.aussage.assert_not_awaited()
    assert daten["sternbild"] is None


def test_sternbild_ist_eine_beigabe():
    patcher, client, service = _client(
        beitrag=[Nachbar(id=A, art="aussage", text="Aussage", kante=ANTWORT)]
    )
    service.aussage.side_effect = RuntimeError("geheim")
    with patcher:
        antwort = client.get(f"{URL}/beitrag/{K1}")
    assert antwort.status_code == 200
    assert antwort.json()["sternbild"] is None
    assert len(antwort.json()["nachbarn"]) == 1
    assert "geheim" not in antwort.text


# --- Mehrere Aussagen: je eine ein Sternbild, der Beitrag als Bruecke (17.12.2026) ---

A3 = uuid.UUID("00000000-0000-4000-8000-0000000000a3")


def _netz_mit(aussage_id, antworten):
    return AussageNetz(
        id=aussage_id,
        text=f"Aussage {aussage_id.int}",
        themen=[THEMA_1],
        antworten=[
            AntwortMitNutzung(
                id=i, content_type="commentary", titel=f"T{i.int}", nutzung=n
            )
            for i, n in antworten
        ],
        nachbarn=[
            Nachbar(id=i, art="commentary", text=f"T{i.int}", kante=ANTWORT)
            for i, _ in antworten
        ],
    )


def _antworten(start, anzahl):
    return [(uuid.UUID(int=start + i), 100 - i) for i in range(anzahl)]


def test_mehrere_aussagen_je_ein_sternbild():
    netze = {
        A: _netz_mit(A, [(K1, 50)] + _antworten(1000, 9)),
        A2: _netz_mit(A2, _antworten(2000, 3) + [(K1, 2)]),
    }
    patcher, client, service = _client(
        beitrag=[
            Nachbar(id=A, art="aussage", text="Eins", kante=ANTWORT),
            Nachbar(id=A2, art="aussage", text="Zwei", kante=ANTWORT),
        ],
    )
    service.aussage.side_effect = lambda i, **kw: netze[i]
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}?tiefe=2").json()
    # Leicht: nur Antworten, ohne zweite Ebene
    assert [c.kwargs for c in service.aussage.await_args_list] == [
        {"nur_antworten": True},
        {"nur_antworten": True},
    ]
    service.weiter.assert_not_awaited()
    bilder = daten["sternbilder"]
    assert [b["aussage"]["id"] for b in bilder] == [str(A), str(A2)]
    # Der Beitrag steht nicht im Sternbild (er ist die Bruecke), je Bild hoechstens 14 // 2
    erstes = [a["id"] for a in bilder[0]["antworten"]]
    assert str(K1) not in erstes and len(erstes) == 7
    assert bilder[0]["mehr_antworten"] is True
    assert [n["id"] for n in bilder[0]["nachbarn"]] == erstes
    assert [a["id"] for a in bilder[1]["antworten"]] == [
        str(uuid.UUID(int=2000 + i)) for i in range(3)
    ]
    assert bilder[1]["mehr_antworten"] is False
    # Aeltere Seiten lesen weiter "sternbild": das erste
    assert daten["sternbild"] == bilder[0]
    assert len(daten["nachbarn"]) == 2


def test_sternbilder_meistgenutzte_aussage_zuerst():
    """Die Reihenfolge folgt der Nutzung ihrer Antworten, nicht der ID (Review #1089)."""
    netze = {
        A: _netz_mit(A, [(K1, 1), (uuid.UUID(int=1000), 2)]),
        A2: _netz_mit(A2, [(K1, 1), (uuid.UUID(int=2000), 30)]),
    }
    patcher, client, service = _client(
        beitrag=[
            Nachbar(id=A, art="aussage", text="Eins", kante=ANTWORT),
            Nachbar(id=A2, art="aussage", text="Zwei", kante=ANTWORT),
        ],
    )
    service.aussage.side_effect = lambda i, **kw: netze[i]
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}").json()
    assert [b["aussage"]["id"] for b in daten["sternbilder"]] == [str(A2), str(A)]
    assert daten["sternbild"]["aussage"]["id"] == str(A2)


def test_drei_aussagen_kappen_auf_vier():
    netze = {
        a: _netz_mit(a, _antworten(1000 * (j + 1), 8))
        for j, a in enumerate([A, A2, A3])
    }
    patcher, client, service = _client(
        beitrag=[
            Nachbar(id=a, art="aussage", text="x", kante=ANTWORT) for a in (A, A2, A3)
        ],
    )
    service.aussage.side_effect = lambda i, **kw: netze[i]
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}").json()
    assert [len(b["antworten"]) for b in daten["sternbilder"]] == [4, 4, 4]


def test_eine_aussage_lesbar_wie_bisher():
    """Ist nur eine der Aussagen lesbar, gilt das volle Sternbild der ersten wie bisher."""
    patcher, client, service = _client(
        beitrag=[
            Nachbar(id=A, art="aussage", text="Eins", kante=ANTWORT),
            Nachbar(id=A2, art="aussage", text="Zwei", kante=ANTWORT),
        ],
    )
    service.aussage.side_effect = lambda i, **kw: (
        None if kw.get("nur_antworten") and i == A2 else _netz()
    )
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}?tiefe=2").json()
    assert daten["sternbilder"] == []
    assert daten["sternbild"]["aussage"]["id"] == str(A)
    assert service.aussage.await_args_list[-1].args == (A,)
    assert service.aussage.await_args_list[-1].kwargs == {}


def test_eine_aussage_ohne_sternbilder():
    patcher, client, _ = _client(
        netz=_netz(),
        beitrag=[Nachbar(id=A, art="aussage", text="Aussage", kante=ANTWORT)],
    )
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}").json()
    assert daten["sternbilder"] == []
    assert daten["sternbild"]["aussage"]["id"] == str(A)


def test_sternbilder_sind_eine_beigabe():
    patcher, client, service = _client(
        beitrag=[
            Nachbar(id=A, art="aussage", text="Eins", kante=ANTWORT),
            Nachbar(id=A2, art="aussage", text="Zwei", kante=ANTWORT),
        ],
    )
    service.aussage.side_effect = RuntimeError("geheim")
    with patcher:
        antwort = client.get(f"{URL}/beitrag/{K1}")
    assert antwort.status_code == 200
    assert antwort.json()["sternbilder"] == []
    assert antwort.json()["sternbild"] is None
    assert "geheim" not in antwort.text


def test_variante_nennt_das_original():
    """Die Seite zeichnet "beruht auf" als Richtung: das Original ist markiert."""
    patcher, client, _ = _client(
        beitrag=[
            Nachbar(id=A2, art="commentary", text="O", kante="variante", original=True),
            Nachbar(id=K1, art="commentary", text="V", kante="variante"),
        ]
    )
    with patcher:
        daten = client.get(f"{URL}/beitrag/{uuid.UUID(int=7)}").json()
    assert [n["original"] for n in daten["nachbarn"]] == [True, False]


def _zwei_sternbilder():
    netze = {
        A: _netz_mit(A, _antworten(1000, 3)),
        A2: _netz_mit(A2, _antworten(2000, 3)),
    }
    patcher, client, service = _client(
        beitrag=[
            Nachbar(id=A, art="aussage", text="Eins", kante=ANTWORT),
            Nachbar(id=A2, art="aussage", text="Zwei", kante=ANTWORT),
        ],
    )
    service.aussage.side_effect = lambda i, **kw: netze[i]
    return patcher, client, service


def test_sternbild_paare_nennen_die_naehe_der_aussagen():
    """Geteilte Antwort = nah (17.12.2026): Die Seite legt nahe Sternbilder dichter."""
    patcher, client, service = _zwei_sternbilder()
    service.naehe_der_aussagen.return_value = [Paar(A, A2, 0.8)]
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}").json()
    service.naehe_der_aussagen.assert_awaited_once_with([A, A2])
    assert daten["sternbild_paare"] == [{"a": str(A), "b": str(A2), "naehe": 0.8}]


def test_sternbild_paare_sind_eine_beigabe():
    patcher, client, service = _zwei_sternbilder()
    service.naehe_der_aussagen.side_effect = RuntimeError("geheim")
    with patcher:
        antwort = client.get(f"{URL}/beitrag/{K1}")
    assert antwort.status_code == 200
    assert len(antwort.json()["sternbilder"]) == 2
    assert antwort.json()["sternbild_paare"] == []
    assert "geheim" not in antwort.text


def test_eine_aussage_ohne_sternbild_paare():
    patcher, client, service = _client(
        netz=_netz(),
        beitrag=[Nachbar(id=A, art="aussage", text="Aussage", kante=ANTWORT)],
    )
    with patcher:
        daten = client.get(f"{URL}/beitrag/{K1}").json()
    assert daten["sternbild_paare"] == []
    service.naehe_der_aussagen.assert_not_awaited()
