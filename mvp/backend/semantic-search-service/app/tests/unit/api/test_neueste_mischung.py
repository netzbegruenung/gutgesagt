"""
"Frisch aus der Community" (/content/recent) mischt alle vier Beitragstypen nach Zeit
(Startseite lebendig, 07.12.2026).

Jura-Grenze: Posts und Bilder kommen mit genau den Feldern der anonymen Suche, auch fuer
Angemeldete; kein Anzeigename, keine Kennung, kein "eigener Beitrag". Kommentare und
Hintergrundinfos bleiben, wie sie waren.
"""

import datetime
from unittest.mock import AsyncMock

import pytest

from api.v1.content import neueste_mischen
from dependencies import get_image_service, get_post_service, get_reference_service
from dtos.beitrag import PostResponse
from dtos.image import BildResponse
from services.beitrag_fuer_aufrufer import Aufrufer, als_responses
from tests.unit.api.test_beitrag_responses import (  # noqa: F401 - Fixture
    ANONYM,
    AUTORIN,
    EIGEN,
    FREMD,
    NAME,
    _bild,
    _eintraege,
    _post,
    lese_app,
    lese_client,
)

UTC = datetime.timezone.utc


def _eintrag(name, created):
    return {"id": name, "created": created}


@pytest.mark.unit
class TestNeuesteMischen:
    def test_nach_zeit_ueber_alle_typen(self):
        kommentare = [_eintrag("k1", datetime.datetime(2026, 12, 5, tzinfo=UTC))]
        posts = [
            _eintrag("p1", datetime.datetime(2026, 12, 7, tzinfo=UTC)),
            _eintrag("p2", datetime.datetime(2026, 12, 1, tzinfo=UTC)),
        ]
        bilder = [_eintrag("b1", datetime.datetime(2026, 12, 6, tzinfo=UTC))]

        gemischt = neueste_mischen([kommentare, posts, bilder], 3)

        assert [e["id"] for e in gemischt] == ["p1", "b1", "k1"]

    def test_mit_und_ohne_zeitzone_und_als_text(self):
        gemischt = neueste_mischen(
            [
                [_eintrag("ohne_zone", datetime.datetime(2026, 12, 6, 12))],
                [_eintrag("mit_zone", datetime.datetime(2026, 12, 6, 13, tzinfo=UTC))],
                [_eintrag("text", "2026-12-06T14:00:00+00:00")],
                [_eintrag("ohne", None)],
            ],
            10,
        )

        assert [e["id"] for e in gemischt] == ["text", "mit_zone", "ohne_zone", "ohne"]

    def test_leer(self):
        assert neueste_mischen([[], []], 5) == []


def _jung(eintrag, stunden):
    eintrag.created = datetime.datetime.now() + datetime.timedelta(hours=stunden)
    return eintrag


@pytest.fixture
def mit_posts_und_bildern(lese_client):
    post = _jung(_post(), 2)
    bild = _jung(_bild(), 1)
    lese_app.dependency_overrides[get_post_service] = lambda: AsyncMock(
        get_recent=AsyncMock(return_value=[post])
    )
    lese_app.dependency_overrides[get_image_service] = lambda: AsyncMock(
        get_recent=AsyncMock(return_value=[bild])
    )
    return lese_client


def _je_typ(antwort):
    return {e["result_type"]: e for e in _eintraege(antwort.json())}


def _anonym_wie_in_der_suche(klasse, eintrag):
    """Die Felder, die die anonyme Suche von diesem Beitrag zeigt."""
    [anonym] = als_responses(klasse, [eintrag.model_dump()], Aufrufer())
    return set(anonym.model_dump(mode="json"))


@pytest.mark.unit
def test_posts_und_bilder_im_feed_neueste_zuerst(mit_posts_und_bildern):
    eintraege = _eintraege(mit_posts_und_bildern("content/recent", FREMD).json())

    assert [e["result_type"] for e in eintraege][:2] == ["post", "image"]
    assert {e["result_type"] for e in eintraege} == {
        "commentary",
        "generictext",
        "post",
        "image",
    }


@pytest.mark.unit
@pytest.mark.parametrize("kopf", [ANONYM, FREMD, EIGEN])
def test_posts_und_bilder_ohne_namen_fuer_jeden(mit_posts_und_bildern, kopf):
    antwort = mit_posts_und_bildern("content/recent", kopf)
    je_typ = _je_typ(antwort)

    for typ in ("post", "image"):
        assert je_typ[typ]["autor_name"] is None
        assert je_typ[typ]["ist_eigener_beitrag"] is None
        assert je_typ[typ]["original_author"] is None
        assert je_typ[typ]["autor_abzeichen"] is None
        assert je_typ[typ]["autor_teams"] is None
    assert AUTORIN not in str({k: je_typ[k] for k in ("post", "image")})


@pytest.mark.unit
def test_anonym_bei_keinem_typ_ein_anzeigename(mit_posts_und_bildern):
    """Jura 08.12.2026: ohne Anmeldung kein Anzeigename, bei allen vier Typen."""
    antwort = mit_posts_und_bildern("content/recent", ANONYM)
    je_typ = _je_typ(antwort)

    assert set(je_typ) == {"commentary", "generictext", "post", "image"}
    for typ, eintrag in je_typ.items():
        assert eintrag["autor_name"] is None, typ
    assert NAME not in antwort.text and AUTORIN not in antwort.text


@pytest.mark.unit
def test_kommentare_behalten_den_namen(mit_posts_und_bildern):
    je_typ = _je_typ(mit_posts_und_bildern("content/recent", FREMD))

    assert je_typ["commentary"]["autor_name"] == NAME


@pytest.mark.unit
def test_felder_genau_wie_in_der_anonymen_suche(mit_posts_und_bildern):
    je_typ = _je_typ(mit_posts_und_bildern("content/recent", FREMD))
    # Dazu kommen nur result_type und aussage ("Antwort auf"), wie bei allen Typen
    beiwerk = {"result_type", "aussage"}

    assert set(je_typ["post"]) - beiwerk == _anonym_wie_in_der_suche(
        PostResponse, _post()
    )
    assert set(je_typ["image"]) - beiwerk == _anonym_wie_in_der_suche(
        BildResponse, _bild()
    )
    # Vorschaubild nur am Bild, wie in der Suche
    assert je_typ["image"]["image_url"] == "https://example.org/solar.jpg"
    assert "image_url" not in je_typ["post"]


@pytest.mark.unit
def test_ohne_bilddienst_ohne_bilder(mit_posts_und_bildern):
    lese_app.dependency_overrides[get_image_service] = lambda: None

    je_typ = _je_typ(mit_posts_und_bildern("content/recent", FREMD))

    assert "image" not in je_typ and "post" in je_typ


@pytest.mark.unit
def test_ein_fehler_bei_posts_laesst_den_rest_stehen(mit_posts_und_bildern):
    lese_app.dependency_overrides[get_post_service] = lambda: AsyncMock(
        get_recent=AsyncMock(side_effect=RuntimeError("qdrant weg"))
    )

    antwort = mit_posts_und_bildern("content/recent", FREMD)

    assert antwort.status_code == 200
    je_typ = _je_typ(antwort)
    assert "post" not in je_typ and {"image", "commentary"} <= set(je_typ)


@pytest.mark.unit
def test_herkuenfte_nur_fuer_die_gezeigten(mit_posts_und_bildern):
    referenzen = AsyncMock()
    lese_app.dependency_overrides[get_reference_service] = lambda: referenzen
    posts = [_jung(_post(), 3) for _ in range(8)]
    lese_app.dependency_overrides[get_post_service] = lambda: AsyncMock(
        get_recent=AsyncMock(return_value=posts)
    )

    eintraege = _eintraege(mit_posts_und_bildern("content/recent", FREMD).json())

    # 8 Posts + Bild + Kommentar + Hintergrundinfo, gezeigt werden 6 (Standard-limit):
    # Herkuenfte nur fuer diese 6
    assert len(eintraege) == 6
    assert referenzen.herkunft_ergaenzen.await_count == 6
