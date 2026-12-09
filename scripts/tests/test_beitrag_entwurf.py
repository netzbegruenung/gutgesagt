"""scripts/beitrag_entwurf.py: Beitragsentwurf aus Änderungsliste und PR-Beschreibungen."""

import pytest

import beitrag_entwurf
import blog_bauen

CHANGELOG = """Stand: v1.0.8 (2026-12-09), seit v1.0.7 (2026-12-08)

## Neu

- feat(startseite): Anlass zur Rückkehr ([#950](https://git.verdigado.com/Netzbegruenung/gutgesagt/pulls/950))

## Sonstiges

- Rundgang zeigt statt zu erklären ([#944](https://git.verdigado.com/Netzbegruenung/gutgesagt/pulls/944))
- Release v1.0.8 ([#958](https://git.verdigado.com/Netzbegruenung/gutgesagt/pulls/958))
- chore: ohne PR (abcdef12)
"""

ANHANG = "https://git.verdigado.com/attachments/26cbce0c-1c1d-40e4-a543-5ad1328d2ff9"


def test_prs_aus_der_aenderungsliste_ohne_release_pr():
    assert beitrag_entwurf.prs_aus_changelog(CHANGELOG) == [
        (950, "feat(startseite): Anlass zur Rückkehr"),
        (944, "Rundgang zeigt statt zu erklären"),
    ]


def test_bilder_aus_markdown_und_img_ohne_doppelte():
    text = (
        f"![vorher hell]({ANHANG})\n"
        '<img src="https://git.verdigado.com/attachments/aaaa" alt="x">\n'
        f"![nochmal]({ANHANG})\n"
    )

    assert beitrag_entwurf.bilder_aus_text(text) == [
        ("vorher hell", ANHANG),
        ("x", "https://git.verdigado.com/attachments/aaaa"),
    ]


def test_img_tag_mit_alt_vorher_faellt_weg_wie_markdown():
    text = '<img alt="vorher" src="https://git.verdigado.com/attachments/a"> <img src="https://git.verdigado.com/attachments/b" alt="nachher">'

    assert beitrag_entwurf.bilder_aus_text(text) == [
        ("vorher", "https://git.verdigado.com/attachments/a"),
        ("nachher", "https://git.verdigado.com/attachments/b"),
    ]


@pytest.mark.parametrize(
    "daten, endung",
    [(b"\x89PNGxx", ".png"), (b"\xff\xd8\xffxx", ".jpg"), (b"GIF89a", ".gif"), (b"RIFF0000WEBPx", ".webp")],
)
def test_endung_aus_den_ersten_bytes(daten, endung):
    assert beitrag_entwurf.endung(daten) == endung


def test_token_geht_nicht_mit_einer_weiterleitung_mit(monkeypatch):
    gesendet = []

    class Antwort:
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return b"{}"

    def urlopen(anfrage, timeout):
        gesendet.append(anfrage)
        return Antwort()

    monkeypatch.setattr(beitrag_entwurf.urllib.request, "urlopen", urlopen)
    holen = beitrag_entwurf.holen_mit_token("geheim")

    holen(ANHANG)
    holen("https://example.org/attachments/x")

    anhang, fremd = gesendet
    assert anhang.unredirected_hdrs == {"Authorization": "token geheim"}
    assert "Authorization" not in anhang.headers
    assert not fremd.has_header("Authorization")


@pytest.mark.parametrize(
    "url, erlaubt",
    [
        (ANHANG, True),
        ("https://git.verdigado.com/Netzbegruenung/gutgesagt/attachments/abc", True),
        ("https://example.org/attachments/abc", False),
        ("http://git.verdigado.com/attachments/abc", False),
        ("https://git.verdigado.com.example.org/attachments/abc", False),
    ],
)
def test_token_nur_an_anhaenge_von_forgejo(url, erlaubt):
    assert beitrag_entwurf.forgejo_anhang(url) is erlaubt


def _vorlage():
    return (blog_bauen.QUELLE / "_vorlage.md").read_text(encoding="utf-8")


def test_entwurf_fuellt_version_datum_und_listet_kandidaten():
    prs = [(950, "Anlass zur Rückkehr", [("nachher hell", "bilder/v1-0-8/pr950-1.png")])]

    text = beitrag_entwurf.entwurf(_vorlage(), "v1.0.8", "2026-12-09", prs)

    assert "version: v1.0.8" in text
    assert "datum: 2026-12-09" in text
    assert "titel: Gut gesagt 1.0.8:" in text
    assert "bilder/v1-0-8/neu-1.png" in text
    assert "vX" not in text and "X.Y.Z" not in text
    assert "#950 Anlass zur Rückkehr" in text
    assert "bilder/v1-0-8/pr950-1.png (nachher hell)" in text
    # Kandidaten stehen im Kommentar, nicht auf der Seite
    kandidaten = text.index("Kandidaten")
    assert text.rfind("<!--", 0, kandidaten) > text.rfind("-->", 0, kandidaten)


def test_ausfuehren_legt_entwurf_mit_bildern_an(tmp_path):
    blog = tmp_path / "blog"
    (blog / "entwuerfe").mkdir(parents=True)
    (blog / "_vorlage.md").write_text(_vorlage(), encoding="utf-8")
    abrufe = []

    def holen(url):
        abrufe.append(url)
        if url.endswith("/pulls/950"):
            return f'{{"body": "![vorher](https://git.verdigado.com/attachments/alt) ![nachher]({ANHANG})"}}'.encode()
        if url.endswith("/pulls/944"):
            return b'{"body": "![fremd](https://example.org/a.png)"}'
        return b"\x89PNG\r\n\x1a\nrest"

    pfad = beitrag_entwurf.ausfuehren("v1.0.8", CHANGELOG, blog, holen, heute="2026-12-09")

    assert pfad == blog / "entwuerfe" / "2026-12-09-v1-0-8.md"
    # geladen nach _kandidaten (nicht im Repo), vorher-Bilder weggelassen
    assert (blog / "bilder" / "_kandidaten" / "v1-0-8" / "pr950-1.png").read_bytes().startswith(b"\x89PNG")
    text = pfad.read_text(encoding="utf-8")
    assert "bilder/_kandidaten/v1-0-8/pr950-1.png (nachher)" in text
    assert "attachments/alt" not in text and not any(a.endswith("/alt") for a in abrufe)
    # fremde Bilder nur als Adresse, nicht geladen
    assert "https://example.org/a.png" in text
    assert "https://example.org/a.png" not in abrufe


def test_ausfuehren_ueberschreibt_keinen_entwurf(tmp_path):
    blog = tmp_path / "blog"
    (blog / "entwuerfe").mkdir(parents=True)
    (blog / "_vorlage.md").write_text(_vorlage(), encoding="utf-8")
    (blog / "entwuerfe" / "2026-12-09-v1-0-8.md").write_text("schon da", encoding="utf-8")

    with pytest.raises(SystemExit):
        beitrag_entwurf.ausfuehren("v1.0.8", CHANGELOG, blog, lambda url: b"{}", heute="2026-12-09")

    assert (blog / "entwuerfe" / "2026-12-09-v1-0-8.md").read_text(encoding="utf-8") == "schon da"


def test_version_muss_v_x_y_z_sein(tmp_path):
    with pytest.raises(SystemExit):
        beitrag_entwurf.ausfuehren("1.0.8", CHANGELOG, tmp_path, lambda url: b"{}")
