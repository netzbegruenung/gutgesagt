"""scripts/blog_bauen.py: Beiträge aus blog/ als statische Seite mit RSS (docs/BLOG.md)."""

import pathlib
import re
import xml.etree.ElementTree as ET

import pytest

import blog_bauen

WURZEL = pathlib.Path(__file__).resolve().parents[2]

# 1x1-PNG, reicht als Bild
PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000"
    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082"
)

BEITRAG = """---
titel: Gut gesagt 1.0.8: Willkommen zurück
datum: 2026-12-09
version: v1.0.8
bild: bilder/v1-0-8/titel.png
bild_alt: Startseite mit der Aussage der Woche
kurz: Wer wiederkommt, sieht gleich, was diese Woche zählt.
---

### Startseite für Rückkehrende

![Karte „Diese Woche liest du oft“](bilder/v1-0-8/start.png)

Du kommst zurück und weißt sofort, worauf du heute antworten kannst.

### Rundgang

![Rundgang, Schritt 1](bilder/v1-0-8/rundgang.png)

Fünf Schritte, und du hast deine erste Antwort gefunden, ganz ohne Anleitung.

### Kleinkram

![Karte mit Kurzfassung](bilder/v1-0-8/klein.png)

Weniger Text auf den Karten, mehr Platz für das, was **gut gesagt** ist.

Als Nächstes: Häppchen für alle, die in einer Minute kontern üben wollen.

## Kanal: Mastodon

Gut gesagt 1.0.8 ist da: Die Startseite zeigt dir, was diese Woche zählt, und der Rundgang
bringt dich in fünf Schritten zur ersten Antwort.

Alt-Texte:
- bilder/v1-0-8/start.png: Karte „Diese Woche liest du oft“ mit einer Aussage
- bilder/v1-0-8/rundgang.png: Rundgang, Schritt 1

## Kanal: Chatbegrünung

Zeile: Gut gesagt 1.0.8: Startseite für Rückkehrende und ein Rundgang, der zeigt statt erklärt.

Thread: Was neu ist, steht im Beitrag; Fragen gern hier im Thread.

## Kanal: Instagram

Nie wieder sprachlos: Gut gesagt zeigt dir jetzt jede Woche, worauf es ankommt.
"""


def anlegen(quelle: pathlib.Path, name="2026-12-09-v1-0-8.md", text=BEITRAG):
    (quelle / "bilder" / "v1-0-8").mkdir(parents=True, exist_ok=True)
    for bild in ("titel", "start", "rundgang", "klein"):
        (quelle / "bilder" / "v1-0-8" / f"{bild}.png").write_bytes(PNG)
    (quelle / name).write_text(text, encoding="utf-8")
    return quelle / name


@pytest.fixture
def quelle(tmp_path):
    q = tmp_path / "blog"
    (q / "entwuerfe").mkdir(parents=True)
    return q


def test_beitrag_liest_frontmatter_text_und_kanaele(quelle):
    beitrag = blog_bauen.lies_beitrag(anlegen(quelle))

    assert beitrag.kopf["titel"] == "Gut gesagt 1.0.8: Willkommen zurück"
    assert beitrag.kopf["version"] == "v1.0.8"
    assert beitrag.slug == "2026-12-09-v1-0-8"
    assert "### Rundgang" in beitrag.text
    assert "Kanal:" not in beitrag.text
    assert set(beitrag.kanaele) == {"Mastodon", "Chatbegrünung", "Instagram"}


def test_gueltiger_beitrag_hat_keine_befunde(quelle):
    assert blog_bauen.pruefen(blog_bauen.lies_beitrag(anlegen(quelle))) == []


@pytest.mark.parametrize(
    "ersetzen, befund",
    [
        (("version: v1.0.8\n", ""), "version"),
        (("datum: 2026-12-09", "datum: 9.12.2026"), "datum"),
        (("![Karte mit Kurzfassung](bilder/v1-0-8/klein.png)\n", ""), "Bild"),
        (("Als Nächstes: ", "Danach: "), "Als Nächstes"),
        (("bilder/v1-0-8/klein.png)", "https://example.org/klein.png)"), "extern"),
        (("bilder/v1-0-8/klein.png)", "bilder/v1-0-8/fehlt.png)"), "fehlt"),
        (("bilder/v1-0-8/klein.png)", "bilder/_kandidaten/v1-0-8/klein.png)"), "_kandidaten"),
        (("rundgang.png: Rundgang, Schritt 1", "rundgang.png:"), "Alt-Text"),
        (("Zeile: ", "Erste: "), "Zeile"),
        (("## Kanal: Instagram\n", "## Kanal: Insta\n"), "Instagram"),
        (("datum: 2026-12-09", "datum: 2026-12-10"), "Dateiname passt nicht"),
        (("ganz ohne Anleitung.", "ganz ohne Anleitung. " + "Noch mehr Text. " * 12), "ein Satz"),
    ],
)
def test_pruefen_meldet_verstoesse_gegen_die_vorlage(quelle, ersetzen, befund):
    text = BEITRAG.replace(*ersetzen)
    assert text != BEITRAG

    befunde = blog_bauen.pruefen(blog_bauen.lies_beitrag(anlegen(quelle, text=text)))

    assert any(befund in b for b in befunde), befunde


def test_dateiname_im_format_datum_version(quelle):
    befunde = blog_bauen.pruefen(blog_bauen.lies_beitrag(anlegen(quelle, name="neu.md")))

    assert any("Dateiname" in b for b in befunde)


def test_hoechstens_fuenf_neuigkeiten(quelle):
    weitere = "".join(
        f"### Extra {i}\n\n![Bild {i}](bilder/v1-0-8/klein.png)\n\nEin Satz.\n\n" for i in range(3)
    )
    text = BEITRAG.replace("Als Nächstes:", weitere + "Als Nächstes:")

    befunde = blog_bauen.pruefen(blog_bauen.lies_beitrag(anlegen(quelle, text=text)))

    assert any("3–5 Neuigkeiten" in b for b in befunde)


def test_hoechstens_300_woerter(quelle):
    text = BEITRAG.replace("ganz ohne Anleitung.", "ganz ohne Anleitung " + "wort " * 300 + ".")

    befunde = blog_bauen.pruefen(blog_bauen.lies_beitrag(anlegen(quelle, text=text)))

    assert any("300 Wörter" in b for b in befunde)


def test_mastodon_hoechstens_500_zeichen(quelle):
    text = BEITRAG.replace("zur ersten Antwort.", "zur ersten Antwort. " + "x" * 500)

    befunde = blog_bauen.pruefen(blog_bauen.lies_beitrag(anlegen(quelle, text=text)))

    assert any("500 Zeichen" in b for b in befunde)


def test_markdown_escaped_html_und_kennt_bild_link_fett():
    html = blog_bauen.markdown_zu_html(
        "Ein <script>x</script> **fett** und [Link](https://gutgesagt.net/).\n\n"
        "![Alt \"mit\" Zeichen](bilder/a.png)"
    )

    assert "<script>" not in html
    assert "&lt;script&gt;" in html
    assert "<strong>fett</strong>" in html
    assert '<a href="https://gutgesagt.net/">Link</a>' in html
    assert '<img src="bilder/a.png" alt="Alt &quot;mit&quot; Zeichen"' in html


def test_fett_zerbricht_keine_adressen():
    html = blog_bauen.markdown_zu_html("[x](https://a.de/**b**) und **c**")

    assert '<a href="https://a.de/**b**">x</a>' in html
    assert "<strong>c</strong>" in html


def test_markdown_laesst_keine_javascript_links_durch():
    html = blog_bauen.markdown_zu_html("[klick](javascript:alert(1))")

    assert "javascript:" not in html


def test_tokens_kommen_aus_dem_frontend_theme():
    hell, dunkel = blog_bauen.tokens(blog_bauen.THEME.read_text(encoding="utf-8"))

    assert hell["--primaer"] == "#005437"
    assert hell["--akzent-schrift"] == "#005437"  # var(--primaer) aufgelöst
    assert dunkel["--flaeche"] == "#1b2125"
    assert dunkel["--text"] == "#ededee"
    for name in blog_bauen.FARBEN:
        assert re.fullmatch(r"#[0-9a-f]{6}", hell[name]), name
        assert re.fullmatch(r"#[0-9a-f]{6}", dunkel[name]), name


def _kontrast(a: str, b: str) -> float:
    def leuchte(farbe):
        kanaele = [int(farbe[i : i + 2], 16) / 255 for i in (1, 3, 5)]
        lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in kanaele]
        return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]

    hell, dunkel = sorted((leuchte(a), leuchte(b)), reverse=True)
    return (hell + 0.05) / (dunkel + 0.05)


@pytest.mark.parametrize("schema", [0, 1])
@pytest.mark.parametrize(
    "vorder, grund, mindestens",
    [
        ("--text", "--flaeche", 4.5),
        ("--text-leise", "--flaeche", 4.5),
        ("--primaer-text", "--flaeche", 4.5),
        ("--akzent-schrift", "--flaeche", 4.5),
        ("--feldrand", "--flaeche", 3.0),
    ],
)
def test_kontraste_wcag_aa_hell_und_dunkel(schema, vorder, grund, mindestens):
    farben = blog_bauen.tokens(blog_bauen.THEME.read_text(encoding="utf-8"))[schema]

    assert _kontrast(farben[vorder], farben[grund]) >= mindestens


@pytest.fixture
def gebaut(quelle, tmp_path):
    anlegen(quelle)
    anlegen(quelle / "entwuerfe", name="2026-12-20-v1-1-0.md",
            text=BEITRAG.replace("1.0.8", "1.1.0").replace("v1.0.8", "v1.1.0")
            .replace("2026-12-09", "2026-12-20"))
    ziel = tmp_path / "seite"
    blog_bauen.bauen(quelle, ziel, basis_url="https://gutgesagt.net/blog/")
    return ziel


def test_bauen_erzeugt_index_beitragsseite_und_feed(gebaut):
    assert (gebaut / "index.html").is_file()
    assert (gebaut / "2026-12-09-v1-0-8" / "index.html").is_file()
    assert (gebaut / "feed.xml").is_file()
    assert (gebaut / "bilder" / "v1-0-8" / "start.png").is_file()


def test_kandidaten_kommen_nicht_auf_die_seite(quelle, tmp_path):
    anlegen(quelle)
    (quelle / "bilder" / "_kandidaten" / "v1-0-8").mkdir(parents=True)
    (quelle / "bilder" / "_kandidaten" / "v1-0-8" / "pr1-1.png").write_bytes(PNG)

    blog_bauen.bauen(quelle, tmp_path / "seite")

    assert not (tmp_path / "seite" / "bilder" / "_kandidaten").exists()


def test_entwuerfe_nur_mit_schalter(gebaut, quelle, tmp_path):
    assert not (gebaut / "2026-12-20-v1-1-0").exists()

    ziel = tmp_path / "vorschau"
    blog_bauen.bauen(quelle, ziel, basis_url="https://gutgesagt.net/blog/", entwuerfe=True)

    seite = (ziel / "2026-12-20-v1-1-0" / "index.html").read_text(encoding="utf-8")
    assert "Entwurf" in seite
    assert '<meta name="robots" content="noindex">' in seite
    assert '<meta name="robots" content="noindex">' in (ziel / "index.html").read_text(encoding="utf-8")
    assert "noindex" not in (gebaut / "index.html").read_text(encoding="utf-8")


def test_beitragsseite_ohne_kanaele_und_mit_relativen_pfaden(gebaut):
    seite = (gebaut / "2026-12-09-v1-0-8" / "index.html").read_text(encoding="utf-8")

    assert "<h1>Gut gesagt 1.0.8: Willkommen zurück</h1>" in seite
    assert 'src="../bilder/v1-0-8/start.png"' in seite
    assert "Kanal:" not in seite and "Alt-Texte" not in seite
    assert '<html lang="de">' in seite


def test_seiten_laden_nichts_von_aussen_und_setzen_nichts(gebaut):
    for datei in list(gebaut.rglob("*.html")) + list(gebaut.rglob("*.css")):
        inhalt = datei.read_text(encoding="utf-8")
        # Links (<a href>) dürfen nach außen zeigen, geladen wird nur Eigenes
        geladen = re.findall(r'(?:src|srcset)="([^"]+)"|<link[^>]+href="([^"]+)"|url\(([^)]+)\)', inhalt)
        for treffer in geladen:
            adresse = next(t for t in treffer if t)
            assert not re.match(r"(https?:)?//", adresse), (datei, adresse)
        assert "<script" not in inhalt
        assert "cookie" not in inhalt.lower()


def test_seite_bringt_hell_und_dunkel_aus_den_tokens(gebaut):
    css = (gebaut / "blog.css").read_text(encoding="utf-8")

    assert "--primaer: #005437" in css
    assert "@media (prefers-color-scheme: dark)" in css
    assert "--flaeche: #1b2125" in css
    assert (gebaut / "schriften" / "GrueneTypeNeue-Regular.woff2").is_file()


def test_index_listet_beitraege_neueste_zuerst(quelle, tmp_path):
    anlegen(quelle)
    anlegen(quelle, name="2026-12-01-v1-0-7.md",
            text=BEITRAG.replace("1.0.8", "1.0.7").replace("2026-12-09", "2026-12-01"))
    ziel = tmp_path / "seite"
    blog_bauen.bauen(quelle, ziel, basis_url="https://gutgesagt.net/blog/")

    index = (ziel / "index.html").read_text(encoding="utf-8")
    assert index.index("1.0.8") < index.index("1.0.7")
    assert 'href="2026-12-09-v1-0-8/"' in index
    assert 'type="application/rss+xml"' in index


def test_feed_ist_gueltiges_rss_mit_absoluten_links(gebaut):
    wurzel = ET.parse(gebaut / "feed.xml").getroot()

    assert wurzel.tag == "rss" and wurzel.get("version") == "2.0"
    selbst = wurzel.find("./channel/{http://www.w3.org/2005/Atom}link")
    assert selbst.get("rel") == "self" and selbst.get("href") == "https://gutgesagt.net/blog/feed.xml"
    eintraege = wurzel.findall("./channel/item")
    assert len(eintraege) == 1
    eintrag = eintraege[0]
    assert eintrag.findtext("title") == "Gut gesagt 1.0.8: Willkommen zurück"
    assert eintrag.findtext("link") == "https://gutgesagt.net/blog/2026-12-09-v1-0-8/"
    assert eintrag.findtext("guid") == "https://gutgesagt.net/blog/2026-12-09-v1-0-8/"
    assert eintrag.findtext("pubDate").startswith("Wed, 09 Dec 2026")
    assert "Wer wiederkommt" in eintrag.findtext("description")


def test_bauen_bricht_bei_befund_ab(quelle, tmp_path):
    anlegen(quelle, text=BEITRAG.replace("version: v1.0.8\n", ""))

    with pytest.raises(blog_bauen.Befund) as fehler:
        blog_bauen.bauen(quelle, tmp_path / "seite", basis_url="https://gutgesagt.net/blog/")

    assert "version" in str(fehler.value)


def test_vorlage_und_beispielbeitrag_im_repo_bestehen_die_pruefung():
    blog = WURZEL / "blog"
    beitraege = sorted(blog.glob("*.md")) + sorted((blog / "entwuerfe").glob("*.md"))
    beitraege = [b for b in beitraege if b.name not in ("README.md", "_vorlage.md")]
    assert beitraege, "Beispielbeitrag fehlt"

    for pfad in beitraege:
        assert blog_bauen.pruefen(blog_bauen.lies_beitrag(pfad)) == [], pfad


def test_woodpecker_baut_den_blog_bei_aenderungen_an_dem_was_er_liest():
    yaml = pytest.importorskip("yaml")
    workflow = yaml.safe_load((WURZEL / ".woodpecker" / "blog.yaml").read_text())
    bedingung = workflow["when"][0]
    befehle = " ".join(workflow["steps"][0]["commands"])

    assert set(bedingung["event"]) == {"pull_request", "push"} and bedingung["branch"] == "main"
    pfade = bedingung["path"]["include"]
    assert "blog/**" in pfade and "scripts/blog_bauen.py" in pfade
    assert str(blog_bauen.THEME.relative_to(WURZEL)) in pfade
    assert "--entwuerfe" in befehle and "blog.tar.gz" in befehle
    assert "secrets" not in str(workflow) and "from_secret" not in str(workflow)
