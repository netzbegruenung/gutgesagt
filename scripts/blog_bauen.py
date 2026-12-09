"""Baut aus den Beiträgen unter blog/ eine statische Seite: Index, eine Seite je Beitrag und
feed.xml (RSS 2.0). Form der Beiträge: docs/BLOG.md und blog/_vorlage.md.

    python3 scripts/blog_bauen.py [--ziel build/blog] [--entwuerfe] [--basis-url URL]
    python3 scripts/blog_bauen.py --nur-pruefen [--entwuerfe]

Nur Standardbibliothek. Die Seite lädt nichts von außen, setzt keine Cookies und hat kein
Skript; Farben kommen aus den Tokens des Frontends (custom-theme.scss), Schriften und Marke aus
dessen public/. Ein Beitrag, der die Vorlage verletzt, bricht den Bau ab (Exit 1).
"""

import argparse
import dataclasses
import email.utils
import html
import pathlib
import re
import shutil
import struct
import sys
import xml.etree.ElementTree as ET
from datetime import date, datetime, timezone

WURZEL = pathlib.Path(__file__).resolve().parent.parent
QUELLE = WURZEL / "blog"
FRONTEND = WURZEL / "mvp" / "frontend" / "gutgesagt-frontend"
THEME = FRONTEND / "src" / "theme" / "custom-theme.scss"
SCHRIFTEN = ["GrueneTypeNeue-Regular.woff2", "PTS55F.ttf", "PTS75F.ttf"]
MARKE = {"logo.svg": "marke/logo.svg", "favicon.svg": "marke/favicon-v4.svg"}
BASIS_URL = "https://gutgesagt.net/blog/"
ATOM = "http://www.w3.org/2005/Atom"

# Tokens, die die Seite nutzt; Werte hell und dunkel aus dem Frontend
FARBEN = [
    "--flaeche",
    "--mulde",
    "--text",
    "--text-leise",
    "--linie",
    "--feldrand",
    "--primaer",
    "--primaer-text",
    "--akzent-schrift",
    "--akzent-tanne",
    "--kopf",
]

PFLICHT = ["titel", "datum", "version", "bild", "bild_alt", "kurz"]
KANAELE = ["Mastodon", "Chatbegrünung", "Instagram"]
NICHT_BEITRAEGE = {"README.md", "_vorlage.md"}
BILD = re.compile(r"!\[([^\]]*)\]\(([^)\s]+)\)")
LINK = re.compile(r"\[([^\]]+)\]\(([^)\s]+)\)")
FETT = re.compile(r"\*\*(.+?)\*\*")


class Befund(Exception):
    """Ein oder mehrere Beiträge verletzen die Vorlage."""


@dataclasses.dataclass
class Beitrag:
    pfad: pathlib.Path
    kopf: dict
    text: str
    kanaele: dict
    entwurf: bool = False

    @property
    def slug(self) -> str:
        return self.pfad.stem

    @property
    def datum(self) -> date:
        return date.fromisoformat(self.kopf["datum"])


# --- Lesen ---------------------------------------------------------------------------------


def lies_beitrag(pfad: pathlib.Path, entwurf: bool = False) -> Beitrag:
    roh = pfad.read_text(encoding="utf-8")
    kopf: dict = {}
    rest = roh
    teile = re.match(r"---\n(.*?)\n---\n(.*)", roh, re.S)
    if teile:
        for zeile in teile.group(1).splitlines():
            if ":" in zeile and not zeile.startswith("#"):
                schluessel, wert = zeile.split(":", 1)
                kopf[schluessel.strip()] = wert.strip()
        rest = teile.group(2)
    # Kanalfassungen: Abschnitte "## Kanal: <Name>" am Ende, nicht Teil der Seite
    stuecke = re.split(r"^## Kanal: *(.+?) *$", rest, flags=re.M)
    kanaele = {stuecke[i]: stuecke[i + 1].strip() for i in range(1, len(stuecke) - 1, 2)}
    text = re.sub(r"<!--.*?-->", "", stuecke[0], flags=re.S).strip()
    return Beitrag(pfad, kopf, text, kanaele, entwurf)


def beitraege(quelle: pathlib.Path, entwuerfe: bool = False) -> list[Beitrag]:
    gefunden = [lies_beitrag(p) for p in sorted(quelle.glob("*.md")) if p.name not in NICHT_BEITRAEGE]
    if entwuerfe:
        gefunden += [lies_beitrag(p, entwurf=True) for p in sorted((quelle / "entwuerfe").glob("*.md"))]
    return gefunden


# --- Prüfen --------------------------------------------------------------------------------


def _bild_pruefen(beitrag: Beitrag, ziel: str, wo: str) -> list[str]:
    if re.match(r"[a-z][a-z0-9+.-]*:|//", ziel, re.I):
        return [f"{wo}: Bild {ziel} ist extern; Bilder nach blog/bilder/ legen (keine externen Requests)"]
    if ".." in pathlib.PurePosixPath(ziel).parts:
        return [f"{wo}: Bildpfad {ziel} verlässt blog/"]
    if "_kandidaten" in pathlib.PurePosixPath(ziel).parts:
        return [f"{wo}: Bild {ziel} liegt noch in bilder/_kandidaten/; nach bilder/<version>/ verschieben"]
    if not (_blog_wurzel(beitrag) / ziel).is_file():
        return [f"{wo}: Bild {ziel} fehlt unter blog/"]
    return []


def _blog_wurzel(beitrag: Beitrag) -> pathlib.Path:
    ordner = beitrag.pfad.parent
    return ordner.parent if ordner.name == "entwuerfe" else ordner


def woerter(text: str) -> int:
    ohne_bilder = BILD.sub("", text)
    return len(re.findall(r"[\wÄÖÜäöüß0-9][\w\-’'.,]*", LINK.sub(r"\1", ohne_bilder)))


def pruefen(beitrag: Beitrag) -> list[str]:
    """Befunde gegen blog/_vorlage.md; leer heißt gültig."""
    befunde = []
    name = re.fullmatch(r"(\d{4}-\d{2}-\d{2})-(v\d+-\d+-\d+)", beitrag.slug)
    if not name:
        befunde.append("Dateiname nicht im Format JJJJ-MM-TT-vX-Y-Z.md")
    elif (name.group(1), name.group(2)) != (
        beitrag.kopf.get("datum"),
        beitrag.kopf.get("version", "").replace(".", "-"),
    ):
        befunde.append("Dateiname passt nicht zu datum und version im Frontmatter")
    for feld in PFLICHT:
        if not beitrag.kopf.get(feld):
            befunde.append(f"Frontmatter: {feld} fehlt")
    if beitrag.kopf.get("datum"):
        try:
            date.fromisoformat(beitrag.kopf["datum"])
        except ValueError:
            befunde.append("Frontmatter: datum nicht im Format JJJJ-MM-TT")
    if beitrag.kopf.get("version") and not re.fullmatch(r"v\d+\.\d+\.\d+", beitrag.kopf["version"]):
        befunde.append("Frontmatter: version nicht im Format v1.2.3")
    if beitrag.kopf.get("bild"):
        befunde += _bild_pruefen(beitrag, beitrag.kopf["bild"], "Titelbild")

    neuigkeiten = re.split(r"^### +(.+)$", beitrag.text, flags=re.M)
    abschnitte = [(neuigkeiten[i], neuigkeiten[i + 1]) for i in range(1, len(neuigkeiten) - 1, 2)]
    if not 3 <= len(abschnitte) <= 5:
        befunde.append(f"3–5 Neuigkeiten (### Überschrift), gefunden {len(abschnitte)}")
    for titel, inhalt in abschnitte:
        bilder = BILD.findall(inhalt)
        if not bilder:
            befunde.append(f"Neuigkeit „{titel}“: Bild fehlt")
        for alt, ziel in bilder:
            if not alt.strip():
                befunde.append(f"Neuigkeit „{titel}“: Alt-Text am Bild fehlt")
            befunde += _bild_pruefen(beitrag, ziel, f"Neuigkeit „{titel}“")
        satz = BILD.sub("", inhalt.split("Als Nächstes:")[0]).strip()
        if not satz:
            befunde.append(f"Neuigkeit „{titel}“: Satz fehlt")
        elif len(satz) > 200 or "\n\n" in satz:
            befunde.append(f"Neuigkeit „{titel}“: ein Satz, höchstens 200 Zeichen")
    if not re.search(r"^Als Nächstes: +\S", beitrag.text, re.M):
        befunde.append("Zeile „Als Nächstes: …“ fehlt")
    anzahl = woerter(beitrag.text)
    if anzahl > 300:
        befunde.append(f"höchstens 300 Wörter, gezählt {anzahl}")

    for name in beitrag.kanaele:
        if name not in KANAELE:
            befunde.append(f"unbekannter Kanal {name} (erlaubt: {', '.join(KANAELE)})")
    for name in KANAELE:
        if not beitrag.kanaele.get(name):
            befunde.append(f"Kanal {name} fehlt")
    befunde += _mastodon_pruefen(beitrag)
    chat = beitrag.kanaele.get("Chatbegrünung", "")
    if chat:
        if not re.search(r"^Zeile: +\S", chat, re.M):
            befunde.append("Chatbegrünung: „Zeile: …“ fehlt")
        if not re.search(r"^Thread: +\S", chat, re.M):
            befunde.append("Chatbegrünung: „Thread: …“ fehlt")
    insta = beitrag.kanaele.get("Instagram", "")
    if insta and (len(insta) > 220 or "\n\n" in insta):
        befunde.append("Instagram: ein Satz, höchstens 220 Zeichen")
    return befunde


def _mastodon_pruefen(beitrag: Beitrag) -> list[str]:
    mastodon = beitrag.kanaele.get("Mastodon", "")
    if not mastodon:
        return []
    befunde = []
    post, _, alt_block = mastodon.partition("Alt-Texte:")
    # Strenger als Mastodon, das jede Adresse als 23 Zeichen zählt: hier zählt sie voll
    post = " ".join(post.split())
    if len(post) > 500:
        befunde.append(f"Mastodon: höchstens 500 Zeichen, gezählt {len(post)}")
    eintraege = re.findall(r"^- *([^:\n]+):(.*)$", alt_block, re.M)
    if not eintraege:
        befunde.append("Mastodon: Alt-Texte fehlen („Alt-Texte:“ mit „- bild: Text“)")
    if len(eintraege) > 4:
        befunde.append("Mastodon: höchstens 4 Bilder")
    for ziel, alt in eintraege:
        if not alt.strip():
            befunde.append(f"Mastodon: Alt-Text für {ziel.strip()} fehlt")
        befunde += _bild_pruefen(beitrag, ziel.strip(), "Mastodon")
    return befunde


# --- Tokens --------------------------------------------------------------------------------


def _block(scss: str, kopf: str) -> str:
    start = scss.index(kopf)
    offen = scss.index("{", start)
    tiefe = 0
    for i in range(offen, len(scss)):
        tiefe += {"{": 1, "}": -1}.get(scss[i], 0)
        if tiefe == 0:
            return scss[offen + 1 : i]
    raise ValueError(f"Block {kopf} nicht geschlossen")


def _werte(block: str) -> dict:
    werte = {}
    for name, wert in re.findall(r"^\s*(--[\w-]+)\s*:\s*([^;]+);", block, re.M):
        werte[name] = wert.split("//")[0].strip().lower()
    return werte


def tokens(scss: str) -> tuple[dict, dict]:
    """Farben hell (:root) und dunkel (html[data-theme='dark']) aus custom-theme.scss,
    var(--x) aufgelöst; dunkel fällt auf hell zurück."""
    hell_roh = _werte(_block(scss, ":root {"))
    dunkel_roh = {**hell_roh, **_werte(_block(scss, "html[data-theme='dark'] {"))}

    def aufloesen(werte, name, tiefe=0):
        wert = werte[name]
        verweis = re.fullmatch(r"var\((--[\w-]+)\)", wert)
        if verweis and tiefe < 10:
            return aufloesen(werte, verweis.group(1), tiefe + 1)
        return wert

    return (
        {n: aufloesen(hell_roh, n) for n in FARBEN},
        {n: aufloesen(dunkel_roh, n) for n in FARBEN},
    )


# --- Markdown (kleine Teilmenge) -----------------------------------------------------------


def _sichere_url(url: str) -> bool:
    return bool(re.match(r"(https?://|mailto:|#|[^:]*$)", url, re.I)) and not url.startswith("//")


def _inline(text: str, praefix: str) -> str:
    text = html.escape(text, quote=True)

    def bild(m):
        alt, ziel = m.group(1), m.group(2)
        if not _sichere_url(html.unescape(ziel)):
            return alt
        return f'<img src="{_bildpfad(ziel, praefix)}" alt="{alt}"{_masse(ziel)} loading="lazy">'

    def link(m):
        wort, ziel = m.group(1), m.group(2)
        return f'<a href="{ziel}">{wort}</a>' if _sichere_url(html.unescape(ziel)) else wort

    # Fett zuerst, sonst träfe es auch Adressen in schon erzeugten Attributen
    teile = re.split(r"(!?\[[^\]]*\]\([^)\s]+\))", text)
    text = "".join(t if i % 2 else FETT.sub(r"<strong>\1</strong>", t) for i, t in enumerate(teile))
    text = BILD.sub(bild, text)
    return LINK.sub(link, text)


_MASSE_WURZEL: list = []  # blog/-Wurzel beim Bauen, für width/height der Bilder


def _bildpfad(ziel: str, praefix: str) -> str:
    return ziel if re.match(r"[a-z]+:|/", ziel, re.I) else praefix + ziel


def _masse(ziel: str) -> str:
    """width/height aus dem PNG-Kopf, damit nichts springt; sonst nichts."""
    if not _MASSE_WURZEL:
        return ""
    pfad = _MASSE_WURZEL[0] / html.unescape(ziel)
    try:
        with open(pfad, "rb") as datei:
            kopf = datei.read(24)
    except OSError:
        return ""
    if kopf[:8] != b"\x89PNG\r\n\x1a\n":
        return ""
    breite, hoehe = struct.unpack(">II", kopf[16:24])
    return f' width="{breite}" height="{hoehe}"'


def markdown_zu_html(text: str, praefix: str = "") -> str:
    """Absätze, ## und ### (als h2), Listen mit "-", Bilder, Links, **fett**; alles andere
    wird als Text escaped."""
    teile = []
    for block in re.split(r"\n\s*\n", text.strip()):
        block = block.strip()
        if not block:
            continue
        kopf = re.match(r"#{2,3} +(.+)", block)
        if kopf and "\n" not in block:
            teile.append(f"<h2>{_inline(kopf.group(1), praefix)}</h2>")
        elif all(z.startswith("- ") for z in block.splitlines()):
            punkte = "".join(f"<li>{_inline(z[2:], praefix)}</li>" for z in block.splitlines())
            teile.append(f"<ul>{punkte}</ul>")
        elif BILD.fullmatch(block):
            teile.append(f"<figure>{_inline(block, praefix)}</figure>")
        elif block.startswith("Als Nächstes:"):
            rest = _inline(block[len("Als Nächstes:") :].strip(), praefix)
            teile.append(f'<p class="naechstes"><strong>Als Nächstes:</strong> {rest}</p>')
        else:
            teile.append(f"<p>{_inline(' '.join(block.split()), praefix)}</p>")
    return "\n".join(teile)


# --- Seiten --------------------------------------------------------------------------------


def _css(hell: dict, dunkel: dict) -> str:
    def variablen(werte):
        return "\n".join(f"  {n}: {w};" for n, w in werte.items())

    return f"""/* Erzeugt von scripts/blog_bauen.py aus custom-theme.scss; nicht von Hand ändern. */
@font-face {{ font-family: GrueneType; src: url(schriften/GrueneTypeNeue-Regular.woff2) format("woff2"); font-display: swap; }}
@font-face {{ font-family: PTSans; src: url(schriften/PTS55F.ttf) format("truetype"); font-display: swap; }}
@font-face {{ font-family: PTSans; font-weight: 700; src: url(schriften/PTS75F.ttf) format("truetype"); font-display: swap; }}
:root {{
  color-scheme: light dark;
{variablen(hell)}
}}
@media (prefers-color-scheme: dark) {{
  :root {{
{variablen(dunkel)}
  }}
}}
* {{ box-sizing: border-box; }}
body {{ margin: 0; background: var(--flaeche); color: var(--text); font: 1.125rem/1.55 PTSans, Roboto, sans-serif; }}
a {{ color: var(--primaer-text); text-decoration: underline; text-underline-offset: 0.15em; }}
a:focus-visible {{ outline: 3px solid var(--akzent-tanne); outline-offset: 2px; border-radius: 2px; }}
.sprung {{ position: absolute; left: -999px; }}
.sprung:focus {{ left: 1rem; top: 1rem; background: var(--flaeche); padding: 0.5rem 1rem; z-index: 1; }}
header {{ background: var(--kopf); }}
header .innen, main, footer {{ max-width: 720px; margin: 0 auto; padding: 0 1rem; }}
header .innen {{ display: flex; align-items: center; gap: 0.75rem; min-height: 64px; }}
header a {{ display: inline-flex; align-items: center; gap: 0.5rem; color: var(--akzent-schrift); text-decoration: none; font: 1.75rem GrueneType, PTSans, sans-serif; min-height: 44px; }}
header img {{ height: 40px; width: auto; }}
h1, h2 {{ font-family: GrueneType, PTSans, sans-serif; font-weight: normal; color: var(--akzent-schrift); line-height: 1.15; }}
h1 {{ font-size: clamp(2rem, 6vw, 3rem); margin: 1.5rem 0 0.25rem; }}
h2 {{ font-size: clamp(1.5rem, 4vw, 1.9rem); margin: 2rem 0 0.5rem; }}
.meta {{ color: var(--text-leise); font-size: 1rem; margin: 0 0 1rem; }}
img {{ max-width: 100%; height: auto; display: block; border-radius: 8px; }}
figure {{ margin: 1rem 0; }}
figure img, .titelbild {{ border: 1px solid var(--linie); max-height: 70vh; width: auto; margin: 0 auto; }}
.naechstes {{ margin-top: 2rem; padding: 1rem; background: var(--mulde); border-left: 4px solid var(--primaer); border-radius: 4px; }}
.entwurf {{ display: inline-block; padding: 0.1rem 0.6rem; border: 2px solid var(--feldrand); border-radius: 999px; font-weight: 700; }}
.liste {{ list-style: none; padding: 0; display: grid; gap: 1.5rem; }}
.liste li {{ background: var(--mulde); border-radius: 16px; overflow: hidden; }}
.liste a {{ display: grid; grid-template-columns: 1fr; gap: 0.5rem; padding: 1rem; color: inherit; text-decoration: none; }}
.liste a:hover h2, .liste a:focus-visible h2 {{ text-decoration: underline; }}
.liste img {{ max-height: 220px; width: auto; border: 1px solid var(--linie); }}
.liste h2 {{ margin: 0; }}
.liste p {{ margin: 0; }}
@media (min-width: 700px) {{ .liste a {{ grid-template-columns: 200px 1fr; align-items: center; gap: 1.25rem; }} }}
footer {{ margin-top: 3rem; padding-bottom: 2rem; color: var(--text-leise); font-size: 1rem; border-top: 1px solid var(--linie); padding-top: 1rem; display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem; }}
footer a {{ display: inline-block; min-height: 24px; }}
"""


def _rahmen(titel: str, inhalt: str, wurzel: str, beschreibung: str, robots: bool = True) -> str:
    noindex = "" if robots else '\n<meta name="robots" content="noindex">'
    return f"""<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(titel)}</title>
<meta name="description" content="{html.escape(beschreibung)}">{noindex}
<meta name="referrer" content="no-referrer">
<link rel="stylesheet" href="{wurzel}blog.css">
<link rel="icon" type="image/svg+xml" href="{wurzel}favicon.svg">
<link rel="alternate" type="application/rss+xml" title="Gut gesagt: Neuigkeiten" href="{wurzel}feed.xml">
</head>
<body>
<a class="sprung" href="#inhalt">Zum Inhalt</a>
<header><div class="innen"><a href="{wurzel or './'}"><img src="{wurzel}logo.svg" alt="" width="40" height="40">Gut gesagt</a></div></header>
<main id="inhalt">
{inhalt}
</main>
<footer><a href="https://gutgesagt.net/">gutgesagt.net</a><a href="{wurzel}feed.xml">RSS</a></footer>
</body>
</html>
"""


def _datum_de(tag: date) -> str:
    return f"{tag.day}.{tag.month}.{tag.year}"


def beitragsseite(beitrag: Beitrag) -> str:
    k = beitrag.kopf
    marke = '<p><span class="entwurf">Entwurf</span></p>\n' if beitrag.entwurf else ""
    titelbild = (
        f'<img class="titelbild" src="../{html.escape(k["bild"])}" alt="{html.escape(k["bild_alt"])}"'
        f'{_masse(k["bild"])}>'
    )
    inhalt = (
        f"<article>\n{marke}<h1>{html.escape(k['titel'])}</h1>\n"
        f'<p class="meta"><time datetime="{beitrag.datum.isoformat()}">{_datum_de(beitrag.datum)}</time>'
        f" · {html.escape(k['version'])}</p>\n{titelbild}\n"
        f"{markdown_zu_html(beitrag.text, '../')}\n</article>"
    )
    return _rahmen(f"{k['titel']} · Gut gesagt", inhalt, "../", k["kurz"], robots=not beitrag.entwurf)


def indexseite(liste: list[Beitrag]) -> str:
    eintraege = []
    for b in liste:
        k = b.kopf
        marke = ' <span class="entwurf">Entwurf</span>' if b.entwurf else ""
        eintraege.append(
            f'<li><a href="{b.slug}/"><img src="{html.escape(k["bild"])}" alt=""{_masse(k["bild"])} loading="lazy">'
            f"<div><h2>{html.escape(k['titel'])}</h2>"
            f'<p class="meta"><time datetime="{b.datum.isoformat()}">{_datum_de(b.datum)}</time>{marke}</p>'
            f"<p>{html.escape(k['kurz'])}</p></div></a></li>"
        )
    liste_html = "\n".join(eintraege) or "<li>Bald gibt es hier Neuigkeiten.</li>"
    inhalt = f'<h1>Neu bei Gut gesagt</h1>\n<ul class="liste">\n{liste_html}\n</ul>'
    mit_entwurf = any(b.entwurf for b in liste)
    return _rahmen("Neu bei Gut gesagt", inhalt, "", "Neuigkeiten von Gut gesagt", robots=not mit_entwurf)


def feed(liste: list[Beitrag], basis_url: str) -> str:
    ET.register_namespace("atom", ATOM)
    rss = ET.Element("rss", version="2.0")
    kanal = ET.SubElement(rss, "channel")
    ET.SubElement(kanal, "title").text = "Gut gesagt: Neuigkeiten"
    ET.SubElement(kanal, "link").text = basis_url
    ET.SubElement(kanal, "description").text = "Was neu ist bei Gut gesagt"
    ET.SubElement(kanal, "language").text = "de"
    ET.SubElement(kanal, f"{{{ATOM}}}link", href=f"{basis_url}feed.xml", rel="self", type="application/rss+xml")
    for b in liste:
        url = f"{basis_url}{b.slug}/"
        zeit = datetime(b.datum.year, b.datum.month, b.datum.day, 12, tzinfo=timezone.utc)
        eintrag = ET.SubElement(kanal, "item")
        ET.SubElement(eintrag, "title").text = b.kopf["titel"]
        ET.SubElement(eintrag, "link").text = url
        ET.SubElement(eintrag, "guid", isPermaLink="true").text = url
        ET.SubElement(eintrag, "pubDate").text = email.utils.format_datetime(zeit)
        ET.SubElement(eintrag, "description").text = b.kopf["kurz"]
    ET.indent(rss)
    return '<?xml version="1.0" encoding="utf-8"?>\n' + ET.tostring(rss, encoding="unicode") + "\n"


def bauen(quelle: pathlib.Path, ziel: pathlib.Path, basis_url: str = BASIS_URL, entwuerfe: bool = False) -> list[Beitrag]:
    liste = beitraege(quelle, entwuerfe)
    befunde = [f"{b.pfad.name}: {f}" for b in liste for f in pruefen(b)]
    if befunde:
        raise Befund("\n".join(befunde))
    liste.sort(key=lambda b: (b.datum, b.slug), reverse=True)
    if not basis_url.endswith("/"):
        basis_url += "/"

    if ziel.exists():
        shutil.rmtree(ziel)
    ziel.mkdir(parents=True)
    _MASSE_WURZEL[:] = [quelle]
    try:
        hell, dunkel = tokens(THEME.read_text(encoding="utf-8"))
        (ziel / "blog.css").write_text(_css(hell, dunkel), encoding="utf-8")
        (ziel / "schriften").mkdir()
        for schrift in SCHRIFTEN:
            shutil.copy2(FRONTEND / "public" / "fonts" / schrift, ziel / "schriften" / schrift)
        for name, herkunft in MARKE.items():
            shutil.copy2(FRONTEND / "public" / herkunft, ziel / name)
        if (quelle / "bilder").is_dir():
            shutil.copytree(quelle / "bilder", ziel / "bilder", ignore=shutil.ignore_patterns("_kandidaten"))
        for b in liste:
            (ziel / b.slug).mkdir()
            (ziel / b.slug / "index.html").write_text(beitragsseite(b), encoding="utf-8")
        (ziel / "index.html").write_text(indexseite(liste), encoding="utf-8")
        veroeffentlicht = [b for b in liste if not b.entwurf]
        (ziel / "feed.xml").write_text(feed(veroeffentlicht, basis_url), encoding="utf-8")
    finally:
        _MASSE_WURZEL.clear()
    return liste


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--quelle", type=pathlib.Path, default=QUELLE)
    parser.add_argument("--ziel", type=pathlib.Path, default=WURZEL / "build" / "blog")
    parser.add_argument("--basis-url", default=BASIS_URL)
    parser.add_argument("--entwuerfe", action="store_true", help="Entwürfe mitbauen (Vorschau, noindex, nicht im Feed)")
    parser.add_argument("--nur-pruefen", action="store_true", help="nur gegen die Vorlage prüfen, nichts schreiben")
    args = parser.parse_args(argv)

    if args.nur_pruefen:
        befunde = [f"{b.pfad.name}: {f}" for b in beitraege(args.quelle, args.entwuerfe) for f in pruefen(b)]
        print("\n".join(befunde) or "Alle Beiträge passen zur Vorlage.", file=sys.stderr if befunde else sys.stdout)
        return 1 if befunde else 0
    try:
        liste = bauen(args.quelle, args.ziel, args.basis_url, args.entwuerfe)
    except Befund as befund:
        print(f"Beiträge passen nicht zur Vorlage:\n{befund}", file=sys.stderr)
        return 1
    print(f"{len(liste)} Beiträge nach {args.ziel}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
