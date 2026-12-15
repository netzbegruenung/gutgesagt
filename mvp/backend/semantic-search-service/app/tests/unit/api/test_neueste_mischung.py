"""
"Frisch aus der Community" (/content/recent) mischt alle vier Beitragstypen nach Zeit
(Startseite lebendig, 07.12.2026).

Jura-Grenze: Posts und Bilder kommen mit genau den Feldern der anonymen Suche, auch fuer
Angemeldete; kein Anzeigename, keine Kennung, kein "eigener Beitrag". Kommentare und
Hintergrundinfos bleiben, wie sie waren.
"""

import datetime
import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from api.v1.content import MISCHEN_AUS, neueste_mischen, themen_streuen
from dependencies import get_image_service, get_post_service, get_reference_service
from dtos.beitrag import PostResponse
from dtos.image import BildResponse
from services.beitrag_fuer_aufrufer import Aufrufer, als_responses
from tests.unit.api.test_beitrag_responses import (  # noqa: F401 - Fixture
    ANONYM,
    AUTORIN,
    EIGEN,
    FREMD,
    GET,
    NAME,
    ROUTEN,
    _bild,
    _eintraege,
    _kommentar,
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


def _beitraege(*namen, typ="commentary"):
    return [{"beitrag": SimpleNamespace(id=name), "result_type": typ} for name in namen]


def _aussagen(**je_beitrag):
    """Je Beitrag "aussage:thema", ohne Thema nur "aussage"."""
    ergebnis = {}
    for name, wert in je_beitrag.items():
        aussage, _, thema = wert.partition(":")
        ergebnis[name] = {
            "id": aussage,
            "themen": [{"schluessel": thema}] if thema else [],
        }
    return ergebnis


def _namen(eintraege):
    return [e["beitrag"].id for e in eintraege]


@pytest.mark.unit
class TestThemenStreuen:
    def test_ein_thema_kommt_erst_wieder_wenn_alle_da_waren(self):
        aussagen = _aussagen(
            e1="1:europa", e2="2:europa", e3="3:europa", k1="4:klima", v1="5:verkehr"
        )

        gestreut = themen_streuen(_beitraege("e1", "e2", "e3", "k1", "v1"), aussagen, 4)

        assert _namen(gestreut) == ["e1", "k1", "v1", "e2"]

    def test_je_aussage_einer_die_uebrigen_fuellen_auf(self):
        aussagen = _aussagen(a1="1:klima", a2="1:klima", b1="2:klima")
        beitraege = _beitraege("a1", "a2", "b1")

        assert _namen(themen_streuen(beitraege, aussagen, 2)) == ["a1", "b1"]
        assert _namen(themen_streuen(beitraege, aussagen, 9)) == ["a1", "b1", "a2"]

    def test_ohne_thema_ist_eine_gruppe_wie_jede_andere(self):
        aussagen = _aussagen(x1="1", x2="2", k1="3:klima")

        gestreut = themen_streuen(_beitraege("x1", "x2", "k1"), aussagen, 3)

        assert _namen(gestreut) == ["x1", "k1", "x2"]

    @pytest.mark.parametrize("typ", ["post", "image"])
    def test_posts_und_bilder_verdraengen_keine_antwort(self, typ):
        """Nur Antworten werden Kachel; der neuere Post zur selben Aussage nicht."""
        aussagen = _aussagen(p="1:klima", k1="1:klima", k2="2:klima")
        beitraege = _beitraege("p", typ=typ) + _beitraege("k1", "k2")

        assert _namen(themen_streuen(beitraege, aussagen, 2)) == ["k1", "k2"]
        assert _namen(themen_streuen(beitraege, aussagen, 9)) == ["k1", "k2", "p"]

    def test_ganz_ohne_themen_oder_aussagen_bleibt_die_zeit(self):
        beitraege = _beitraege("a", "b", "c")

        assert _namen(themen_streuen(beitraege, {}, 2)) == ["a", "b"]
        ohne_thema = _aussagen(a="1", b="2", c="3")
        assert _namen(themen_streuen(beitraege, ohne_thema, 2)) == ["a", "b"]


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


@pytest.fixture
def mit_kommentaren(lese_client):
    """/recent mit vier Kommentaren, der neueste zuerst; dazu das Repository."""
    kommentare = [_jung(_kommentar(uuid.uuid4()), 9 - i) for i in range(4)]
    repository = MagicMock(get_recent=AsyncMock(return_value=kommentare))
    leer = MagicMock(get_recent=AsyncMock(return_value=[]))
    for dienst in (get_post_service, get_image_service):
        lese_app.dependency_overrides[dienst] = lambda: leer
    factory = MagicMock()
    factory.create_commentary_repository.return_value = repository
    factory.create_generic_text_repository.return_value = leer

    def ids(parameter, aussagen):
        route = {"content/recent": (GET, f"/api/v1/content/recent?{parameter}")}
        with patch(
            "api.v1.content.QdrantRepositoryFactory", return_value=factory
        ), patch(
            "api.v1.content.aussagen_fuers_album", side_effect=aussagen
        ), patch.dict(
            ROUTEN, route
        ):
            eintraege = _eintraege(lese_client("content/recent", FREMD).json())
        return [e["id"] for e in eintraege]

    return [str(k.id) for k in kommentare], repository.get_recent, ids


@pytest.mark.unit
def test_gemischt_waehlt_aus_mehr_als_den_neuesten(mit_kommentaren):
    alle, get_recent, ids = mit_kommentaren
    themen = dict(zip(alle, ["europa", "europa", "europa", "klima"]))

    async def aussagen(beitrag_ids, *_):
        return {
            i: {
                "id": uuid.uuid4(),
                "text": "Aussage",
                "themen": [{"schluessel": themen[str(i)]}],
            }
            for i in beitrag_ids
        }

    gemischt = ids("limit=2&gemischt=true", aussagen)
    get_recent.assert_awaited_with(limit=MISCHEN_AUS)
    neueste = ids("limit=2", aussagen)
    get_recent.assert_awaited_with(limit=2)

    assert gemischt == [alle[0], alle[3]]
    assert neueste == alle[:2]


@pytest.mark.unit
def test_gemischt_ohne_aussagen_bleibt_bei_den_neuesten(mit_kommentaren):
    alle, _, ids = mit_kommentaren

    assert ids("limit=2&gemischt=true", RuntimeError("weg")) == alle[:2]
