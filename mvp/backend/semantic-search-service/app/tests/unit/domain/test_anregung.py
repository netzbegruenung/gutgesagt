"""
Anregungen Stufe 1 (#804): Kniff, Lernpunkte und Kopiervorlage am Post, und wann zwei
Posts als verwandt gelten (Jura-Ampel 09.12.2026, Bedingung 2).
"""

import pytest
from pydantic import ValidationError

from domain.anregung import (
    KNIFFE,
    KNIFFE_HOECHSTENS,
    KOPIERVORLAGE_MAX,
    LERNPUNKT_MAX,
    LERNPUNKTE_HOECHSTENS,
    gepostet_von_vergleichsform,
    ohne_anregung,
    verwandt,
)
from domain.models.content_type import ContentType
from domain.models.post import Post

pytestmark = pytest.mark.unit


def _post(**werte) -> Post:
    standard = dict(
        content_type=ContentType.POST,
        title="Solardach in zwei Bildern",
        text="Vorher, nachher, ohne Worte",
        platform="Instagram",
        url="https://www.instagram.com/p/abc/",
    )
    standard.update(werte)
    return Post(**standard)


def test_feste_liste_der_kniffe():
    assert [k for k, _ in KNIFFE] == [
        "humor",
        "vorleben",
        "zahl_im_alltag",
        "vorher_nachher",
        "von_vor_ort",
        "mitmachen",
    ]
    assert dict(KNIFFE)["vorher_nachher"] == "Vorher – nachher"


def test_ohne_anregung_wie_bisher():
    post = _post()
    assert post.kniffe == []
    assert post.lernpunkte == []
    assert post.kopiervorlage is None


def test_kniffe_ohne_doppelte_und_hoechstens_zwei():
    post = _post(kniffe=["humor", "humor", "vorleben"])
    assert post.kniffe == ["humor", "vorleben"]
    with pytest.raises(ValidationError):
        _post(kniffe=["humor", "vorleben", "mitmachen"])
    assert KNIFFE_HOECHSTENS == 2


def test_unbekannter_kniff_abgelehnt():
    with pytest.raises(ValidationError):
        _post(kniffe=["clickbait"])


def test_lernpunkte_ohne_leere_und_hoechstens_drei():
    post = _post(lernpunkte=["  Erst das Bild, dann der Satz ", "", "   "])
    assert post.lernpunkte == ["Erst das Bild, dann der Satz"]
    with pytest.raises(ValidationError):
        _post(lernpunkte=["eins!", "zwei!", "drei!", "vier!"])
    assert LERNPUNKTE_HOECHSTENS == 3


def test_lernpunkt_hat_eine_grenze():
    with pytest.raises(ValidationError):
        _post(lernpunkte=["x" * (LERNPUNKT_MAX + 1)])


def test_kopiervorlage_leer_heisst_keine():
    assert _post(kopiervorlage="   ").kopiervorlage is None
    assert _post(kopiervorlage=" [Hier dein Dach] ").kopiervorlage == (
        "[Hier dein Dach]"
    )
    with pytest.raises(ValidationError):
        _post(kopiervorlage="x" * (KOPIERVORLAGE_MAX + 1))


def test_ohne_anregung_leert_die_neuen_felder():
    """Ohne Schalter speichert der Server nichts Neues (Datenminimierung)."""
    post = ohne_anregung(
        _post(kniffe=["humor"], lernpunkte=["Kurz halten"], kopiervorlage="Vorlage")
    )
    assert (post.kniffe, post.lernpunkte, post.kopiervorlage) == ([], [], None)
    assert post.title == "Solardach in zwei Bildern"


@pytest.mark.parametrize(
    "eingabe, erwartet",
    [
        ("@BuergerEnergie", "buergerenergie"),
        ("  buergerenergie ", "buergerenergie"),
        ("@@Bürger Energie", "bürgerenergie"),
        ("", None),
        ("  @ ", None),
        (None, None),
    ],
)
def test_gepostet_von_vergleichsform(eingabe, erwartet):
    assert gepostet_von_vergleichsform(eingabe) == erwartet


def test_verwandt_ueber_link_und_gepostet_von():
    a = _post(url="https://www.instagram.com/p/abc/?igsh=x", author="@solar")
    gleicher_link = _post(url="https://instagram.com/p/abc", author=None)
    gleiches_konto = _post(url="https://www.instagram.com/p/xyz/", author="Solar")
    fremd = _post(url="https://www.instagram.com/p/xyz/", author="@wind")

    assert verwandt(a, gleicher_link) == {"link"}
    assert verwandt(a, gleiches_konto) == {"gepostet_von"}
    assert verwandt(a, _post(url=a.url, author="@SOLAR")) == {
        "link",
        "gepostet_von",
    }
    assert verwandt(a, fremd) == set()


def test_gleiches_konto_auf_anderer_plattform_nicht_verwandt():
    a = _post(url="https://www.instagram.com/p/abc/", author="@solar")
    auf_x = _post(url="https://x.com/solar/status/1", author="Solar", platform="X")
    assert verwandt(a, auf_x) == set()


def test_ohne_gepostet_von_nie_verwandt_ueber_das_konto():
    assert (
        verwandt(
            _post(url="https://a.example/1", author=None),
            _post(url="https://a.example/2", author=None),
        )
        == set()
    )


def test_verwandt_auch_mit_payload_der_moderation():
    assert verwandt(
        {
            "url": "https://bsky.app/profile/a/post/1",
            "author": "@a",
            "platform": "Bluesky",
        },
        {
            "url": "https://bsky.app/profile/a/post/2",
            "author": "A",
            "platform": "bluesky",
        },
    ) == {"gepostet_von"}
    assert (
        verwandt(
            {"url": "https://bsky.app/profile/a/post/1", "author": "@a"},
            {"url": "https://bsky.app/profile/a/post/2", "author": "A"},
        )
        == set()
    )
