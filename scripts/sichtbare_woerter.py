"""Report old words in the visible texts of the app (Wörterbuch, 13.12.2026).

Usage: sichtbare_woerter.py [--alle]   (--alle: also list the hits in the exempt files)
Scans every template of the frontend (*.html, inline templates in *.ts) and the user-facing
string literals of its *.ts files; only what a person sees counts: text, visible attributes
(aria-label, title, placeholder, ...) and string literals in bindings. Code, CSS classes,
routes, comments and specs are not looked at.
The words and their replacements are in scripts/sichtbare-woerter.txt; files that may keep
a word (legal texts, admin pages, the type choice of the form) are listed there too.
A line that must keep a word carries the marker "woerter-ok" (in an HTML comment or a // comment).
Exit code 1 if an old word is visible outside the exemptions, else 0.
"""

import argparse
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
LIST = ROOT / "scripts" / "sichtbare-woerter.txt"
APP = ROOT / "mvp" / "frontend" / "gutgesagt-frontend" / "src"

# Attributes whose value a person never reads.
STUMM = {
    "class",
    "id",
    "style",
    "type",
    "name",
    "for",
    "role",
    "href",
    "src",
    "srcset",
    "rel",
    "target",
    "lang",
    "routerlink",
    "routerlinkactive",
    "fragment",
    "queryparams",
    "formcontrolname",
    "formgroupname",
    "formarrayname",
    "formgroup",
    "formcontrol",
    "ngclass",
    "ngstyle",
    "ngmodel",
    "autocomplete",
    "inputmode",
    "enterkeyhint",
    "pattern",
    "accept",
    "method",
    "action",
    "width",
    "height",
    "viewbox",
    "d",
    "fill",
    "stroke",
    "xmlns",
    "loading",
    "decoding",
    "tabindex",
    "aria-controls",
    "aria-labelledby",
    "aria-describedby",
    "aria-owns",
    "aria-hidden",
    "aria-live",
    "aria-current",
    "aria-expanded",
    "aria-selected",
    "aria-pressed",
    "aria-invalid",
    "aria-modal",
    "mat-dialog-close",
    "i18n",
}
SICHTBAR_KENNER = re.compile(r"\s|^[A-ZÄÖÜ]")


def load():
    rules, frei = [], []
    for line in LIST.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("frei "):
            pfad, _, woerter = line[5:].partition(":")
            frei.append((pfad.strip(), {w.strip().lower() for w in woerter.split(",") if w.strip()}))
            continue
        name, _, rest = line.partition(": ")
        pattern, _, instead = rest.partition(" -> ")
        rules.append((re.compile(pattern.strip(), re.IGNORECASE), instead.strip(), name.strip().lower()))
    return rules, frei


def literale(ausdruck):
    """String literals of a binding expression that look like text for people."""
    for m in re.finditer(r"'((?:[^'\\]|\\.)*)'|\"((?:[^\"\\]|\\.)*)\"|`([^`$]*)`", ausdruck):
        wert = next(g for g in m.groups() if g is not None)
        if SICHTBAR_KENNER.search(wert):
            yield wert


TAG = re.compile(r"<(/?)([a-zA-Z][\w:-]*)((?:[^>\"']|\"[^\"]*\"|'[^']*')*)>")
ATTR = re.compile(r"([^\s=\"'/>]+)(?:\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+))?")
INTERPOLATION = re.compile(r"\{\{(.*?)\}\}", re.S)


def steuerung_entfernen(text):
    """Remove Angular control flow (@if (...) {, @for (...), @let x = ...;) from a text node."""
    aus, i = [], 0
    while i < len(text):
        m = re.compile(r"@(?:else\s+if|if|for|switch|case|default|defer|placeholder|loading|empty|else|let)\b").search(text, i)
        if not m:
            aus.append(text[i:])
            break
        aus.append(text[i : m.start()])
        j = m.end()
        if m.group(0) == "@let":
            k = text.find(";", j)
            i = len(text) if k < 0 else k + 1
            continue
        while j < len(text) and text[j] in " \t\n":
            j += 1
        if j < len(text) and text[j] == "(":
            tiefe = 0
            while j < len(text):
                if text[j] == "(":
                    tiefe += 1
                elif text[j] == ")":
                    tiefe -= 1
                    if tiefe == 0:
                        j += 1
                        break
                j += 1
        i = j
    return re.sub(r"[{}]", " ", "".join(aus))


def vorlage_texte(vorlage):
    """(line offset, visible text) pairs of an Angular template."""
    ohne = re.sub(r"<!--.*?-->", lambda m: "\n" * m.group(0).count("\n"), vorlage, flags=re.S)
    pos = 0
    for tag in TAG.finditer(ohne):
        yield from _text_knoten(ohne, pos, tag.start())
        if tag.group(2).lower() not in ("script", "style"):
            for attr in ATTR.finditer(tag.group(3)):
                zeile = ohne.count("\n", 0, tag.start(3) + attr.start())
                name, wert = attr.group(1), attr.group(2)
                if wert is None:
                    continue
                if wert[:1] in "\"'":
                    wert = wert[1:-1]
                schluessel = name.lower()
                if schluessel.startswith(("(", "*", "#", "data-", "@", "let-")):
                    continue
                gebunden = schluessel.startswith("[")
                schluessel = schluessel.strip("[]")
                if schluessel.startswith("attr."):
                    schluessel = schluessel[5:]
                if schluessel.startswith(("class.", "style.", "data-")) or schluessel in STUMM:
                    continue
                if gebunden:
                    for lit in literale(wert):
                        yield zeile, lit
                elif SICHTBAR_KENNER.search(wert):
                    yield zeile, INTERPOLATION.sub(lambda m: " ".join(literale(m.group(1))), wert)
        pos = tag.end()
    yield from _text_knoten(ohne, pos, len(ohne))


def _text_knoten(quelle, anfang, ende):
    text = quelle[anfang:ende]
    if not text.strip():
        return
    basis = quelle.count("\n", 0, anfang)
    text = INTERPOLATION.sub(lambda m: " ".join(literale(m.group(1))) + "\n" * m.group(1).count("\n"), text)
    text = steuerung_entfernen(text)
    for n, zeile in enumerate(text.split("\n")):
        if zeile.strip():
            yield basis + n, zeile


def ts_texte(quelle):
    """(line offset, text) pairs of a TypeScript file: inline templates and user-facing literals."""
    ohne = re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group(0).count("\n"), quelle, flags=re.S)
    ohne = re.sub(r"(^|[^:'\"`\\])//[^\n]*", r"\1", ohne)
    vorlagen = []
    for m in re.finditer(r"\bstyles?\s*:\s*\[?\s*`(?:[^`\\]|\\.)*`", ohne, re.S):
        vorlagen.append((m.start(), m.end()))
    for m in re.finditer(r"\btemplate\s*:\s*`((?:[^`\\]|\\.)*)`", ohne, re.S):
        basis = ohne.count("\n", 0, m.start(1))
        vorlagen.append((m.start(), m.end()))
        for n, text in vorlage_texte(m.group(1)):
            yield basis + n, text
    for m in re.finditer(r"'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\"|`((?:[^`\\]|\\.)*)`", ohne, re.S):
        if any(a <= m.start() < e for a, e in vorlagen):
            continue
        wert = next(g for g in m.groups() if g is not None)
        # Log messages are for developers.
        if re.search(r"(?:logger|console)\.\w+\(\s*$", ohne[max(0, m.start() - 40) : m.start()]):
            continue
        # Text inside ${...} is code, but its string literals can be visible ('1 Fundstück' : 'n Fundstücke').
        innen = " ".join(lit for ausdruck in re.findall(r"\$\{([^}]*)\}", wert) for lit in literale(ausdruck))
        wert = (re.sub(r"\$\{[^}]*\}", " ", wert) + " " + innen).strip()
        # Text for people has a space or starts with a capital; keys, routes and type names do not.
        if SICHTBAR_KENNER.search(wert.strip()) and not wert.lstrip().startswith(("/", "<", "[")):
            yield ohne.count("\n", 0, m.start()), wert


def treffer(rules, frei, alle=False):
    for datei in sorted(APP.rglob("*")):
        if datei.suffix not in (".html", ".ts") or datei.name.endswith(".spec.ts"):
            continue
        rel = datei.relative_to(ROOT).as_posix()
        if "/testing/" in rel or "/e2e/" in rel:
            continue
        quelle = datei.read_text(encoding="utf-8")
        zeilen = quelle.split("\n")
        texte = vorlage_texte(quelle) if datei.suffix == ".html" else ts_texte(quelle)
        for n, text in texte:
            if "woerter-ok" in zeilen[min(n, len(zeilen) - 1)]:
                continue
            for rx, instead, muster in rules:
                m = rx.search(text)
                if not m:
                    continue
                befreit = any(
                    rel.startswith(pfad) and (not woerter or muster in woerter) for pfad, woerter in frei
                )
                if befreit and not alle:
                    continue
                yield rel, n + 1, m.group(0), instead, befreit


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--alle", action="store_true")
    args = parser.parse_args()
    rules, frei = load()
    hits = 0
    for rel, zeile, wort, instead, befreit in treffer(rules, frei, args.alle):
        if not befreit:
            hits += 1
        sys.stdout.write(f"{rel}:{zeile}: '{wort}' -> {instead}{' (frei)' if befreit else ''}\n")
    if hits:
        sys.stdout.write(f"{hits} old word(s) in visible texts (see scripts/sichtbare-woerter.txt)\n")
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main())
