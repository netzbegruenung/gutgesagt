"""Legt aus der Änderungsliste eines Releases (scripts/changelog.sh) einen Beitragsentwurf
nach blog/_vorlage.md an: blog/entwuerfe/<heute>-vX-Y-Z.md. Aufruf über
scripts/beitrag-entwurf.sh <version> (docs/BLOG.md).

Liest je PR die Beschreibung über die Forgejo-API und sammelt die Bilder daraus. Mit
FORGEJO_TOKEN lädt es Anhänge von git.verdigado.com nach
blog/bilder/_kandidaten/vX-Y-Z/prNNN-i.png (nicht im Repo, .gitignore); Bilder mit Alt-Text
„vorher …“ lässt es weg. Wer schreibt, verschiebt die gewählten nach blog/bilder/vX-Y-Z/.
Der Token geht nur an git.verdigado.com. Die Sätze schreibt danach ein Mensch oder Wichtel;
die Kandidaten stehen als Kommentar im Entwurf. Nur Standardbibliothek.

Fehler melden nur den HTTP-Status, nie den Antworttext (Forgejo spiegelt ungültige Tokens).
"""

import json
import os
import pathlib
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from typing import Callable

WURZEL = pathlib.Path(__file__).resolve().parent.parent
API = "https://git.verdigado.com/api/v1/repos/Netzbegruenung/gutgesagt"
ZEITLIMIT_S = 30
KANDIDATEN = "_kandidaten"  # blog/bilder/_kandidaten/: geladen, aber nicht im Repo

PR_ZEILE = re.compile(r"^- (.+) \(\[#(\d+)\]\([^)]*/pulls/\d+\)\)$", re.M)
MD_BILD = re.compile(r"!\[([^\]]*)\]\((\S+?)\)")
IMG_TAG = re.compile(r"<img\b[^>]*>", re.I)
ATTR = re.compile(r"\b(src|alt)=\"([^\"]*)\"", re.I)


def prs_aus_changelog(text: str) -> list[tuple[int, str]]:
    """(Nummer, Titel) je Forgejo-PR, ohne den Release-PR selbst."""
    return [
        (int(nr), titel)
        for titel, nr in PR_ZEILE.findall(text)
        if not re.match(r"(chore(\(release\))?: )?Release v\d", titel)
    ]


def bilder_aus_text(text: str) -> list[tuple[str, str]]:
    """(Alt-Text, Adresse) in Reihenfolge, jede Adresse einmal."""
    treffer = [(m.start(), m.group(1), m.group(2)) for m in MD_BILD.finditer(text)]
    for m in IMG_TAG.finditer(text):
        attribute = {k.lower(): v for k, v in ATTR.findall(m.group(0))}
        if attribute.get("src"):
            treffer.append((m.start(), attribute.get("alt", ""), attribute["src"]))
    gesehen, bilder = set(), []
    for _, alt, url in sorted(treffer):
        if url not in gesehen:
            gesehen.add(url)
            bilder.append((alt, url))
    return bilder


def forgejo_anhang(url: str) -> bool:
    """Nur an diese Adressen geht der Token mit."""
    teile = urllib.parse.urlsplit(url)
    return (
        teile.scheme == "https"
        and teile.hostname == "git.verdigado.com"
        and "/attachments/" in teile.path
    )


def endung(daten: bytes) -> str:
    """Dateiendung aus den ersten Bytes; Forgejo-Anhänge haben keine."""
    if daten.startswith(b"\x89PNG"):
        return ".png"
    if daten.startswith(b"\xff\xd8"):
        return ".jpg"
    if daten.startswith(b"GIF8"):
        return ".gif"
    if daten[:4] == b"RIFF" and daten[8:12] == b"WEBP":
        return ".webp"
    return ".bin"


def entwurf(vorlage: str, version: str, datum: str, prs: list) -> str:
    """Vorlage mit Version und Datum, dazu ein Kommentar mit den PRs und ihren Bildern."""
    kurz = version[1:]
    text = (
        vorlage.replace("vX.Y.Z", version)
        .replace("vX-Y-Z", version.replace(".", "-"))
        .replace("X.Y.Z", kurz)
        .replace("JJJJ-MM-TT", datum)
    )
    zeilen = [
        "<!--",
        f"Kandidaten aus den PRs seit dem letzten Release ({version}). Nur nehmen, was ohne",
        "Schalter wirkt; Bilder ohne Personendaten. Gewählte Bilder aus bilder/_kandidaten/",
        f"nach bilder/{version.replace('.', '-')}/ verschieben. Diesen Kommentar am Ende löschen.",
    ]
    for nr, titel, bilder in prs:
        zeilen.append(f"- #{nr} {titel}")
        zeilen += [f"  - {pfad} ({alt})" if alt else f"  - {pfad}" for alt, pfad in bilder]
    zeilen.append("-->")
    kopf_ende = text.index("\n---\n", 4) + len("\n---\n")
    return text[:kopf_ende] + "\n" + "\n".join(zeilen) + "\n" + text[kopf_ende:]


def ausfuehren(
    version: str,
    changelog: str,
    blog: pathlib.Path,
    holen: Callable[[str], bytes],
    heute: str | None = None,
) -> pathlib.Path:
    if not re.fullmatch(r"v\d+\.\d+\.\d+", version):
        raise SystemExit(f"Version im Format v1.2.3 angeben, nicht {version}")
    heute = heute or date.today().isoformat()
    ordner = version.replace(".", "-")
    ziel = blog / "entwuerfe" / f"{heute}-{ordner}.md"
    if ziel.exists():
        raise SystemExit(f"{ziel} gibt es schon; nicht überschrieben")

    prs = []
    for nr, titel in prs_aus_changelog(changelog):
        try:
            body = json.loads(holen(f"{API}/pulls/{nr}")).get("body") or ""
        except (urllib.error.HTTPError, OSError) as fehler:
            print(f"PR #{nr}: {_status(fehler)}, ohne Bilder", file=sys.stderr)
            body = ""
        bilder = []
        kandidaten = [b for b in bilder_aus_text(body) if not b[0].lower().startswith("vorher")]
        for i, (alt, url) in enumerate(kandidaten, start=1):
            if forgejo_anhang(url):
                try:
                    daten = holen(url)
                    pfad = f"bilder/{KANDIDATEN}/{ordner}/pr{nr}-{i}{endung(daten)}"
                    (blog / pfad).parent.mkdir(parents=True, exist_ok=True)
                    (blog / pfad).write_bytes(daten)
                    url = pfad
                except (urllib.error.HTTPError, OSError) as fehler:
                    print(f"Bild aus #{nr}: {_status(fehler)}, nur die Adresse", file=sys.stderr)
            bilder.append((alt, url))
        prs.append((nr, titel, bilder))

    vorlage = (blog / "_vorlage.md").read_text(encoding="utf-8")
    ziel.write_text(entwurf(vorlage, version, heute, prs), encoding="utf-8")
    return ziel


def _status(fehler: Exception) -> str:
    if isinstance(fehler, urllib.error.HTTPError):
        return f"HTTP {fehler.code}"
    return f"fehlgeschlagen ({type(getattr(fehler, 'reason', fehler)).__name__})"


def holen_mit_token(token: str | None) -> Callable[[str], bytes]:
    def holen(url: str) -> bytes:
        anfrage = urllib.request.Request(url, headers={"Accept": "application/json"})
        # Token nur an die API und an Anhänge von git.verdigado.com, und nie mit einer
        # Weiterleitung weiter: urllib übernähme normale Header auch zu einem fremden Host
        if token and (url.startswith(API + "/") or forgejo_anhang(url)):
            anfrage.add_unredirected_header("Authorization", f"token {token}")
        with urllib.request.urlopen(anfrage, timeout=ZEITLIMIT_S) as antwort:
            return antwort.read()

    return holen


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print("Aufruf: scripts/beitrag-entwurf.sh <version>  (Änderungsliste auf stdin)", file=sys.stderr)
        return 2
    token = os.environ.get("FORGEJO_TOKEN")
    if not token:
        print("FORGEJO_TOKEN fehlt: PR-Beschreibungen und Bilder brauchen ihn (docs/BLOG.md)", file=sys.stderr)
    pfad = ausfuehren(argv[0], sys.stdin.read(), WURZEL / "blog", holen_mit_token(token))
    print(pfad.relative_to(WURZEL))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
