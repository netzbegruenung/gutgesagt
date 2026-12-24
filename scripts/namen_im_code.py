"""Report first names of people involved in the project in added lines.

The repository is mirrored publicly (CODING_STANDARDS.md, "No personal data"): a comment names the role
("Entscheidung Maintainer 22.12.2026"), not the person.

Usage: namen_im_code.py --base <git ref> | --staged   (like retired_words.py)
Exit code 1 if an added line contains such a name, else 0.

The names are not listed here: they are read at run time from the git authors ("First Last") and from
the portraits on the page "Über Gut gesagt", where people appear with their consent. Someone who is in
neither is not found. A pattern "<word> <date>" does not help there: in this repository it mostly
matches ordinary nouns ("Jura 19.12.", "Stand 22.12.").
A first name directly followed by its surname passes (copyright, imprint, credits in the footer),
unless a date follows. A line that must keep a name carries the marker "name-ok".
"""

import argparse
import re
import subprocess
import sys

from retired_words import ROOT, added_lines

ABOUT = "mvp/frontend/gutgesagt-frontend/src/app/about/"
# About page: people introduce themselves there. The rest is historical or generated.
SKIP = (ABOUT, "docs/archiv/", "COPYRIGHT", "package-lock.json")
FULL_NAME = re.compile(
    r"([A-ZÄÖÜ][a-zäöüß]{2,})(?:[ -][A-ZÄÖÜ][\w.-]*)* ([A-ZÄÖÜ][\w-]+)"
)
DATE = r"\s*,?\s*(?:vom |am )?\d{1,2}\.(?:/\d{1,2}\.)?\d{1,2}\."


def portraits(about_html):
    """Names on the page: an <h3> with the same text as the alt of a picture."""
    pictures = set(re.findall(r'alt="([^"]+)"', about_html))
    return pictures & set(re.findall(r"<h3>([^<]+)</h3>", about_html))


def people(authors, about_html):
    """(first name, surname) of everybody named "First Last"; bots are not people."""
    names = {*authors, *portraits(about_html)}
    found = (FULL_NAME.fullmatch(name.strip()) for name in names)
    return {m.groups() for m in found if m and m.group(2).lower() != "bot"}


def build_pattern(persons):
    """Matches a first name without its surname, or the full name with a date; None without names."""
    surnames = {}
    for first, last in sorted(persons):
        surnames.setdefault(first, []).append(re.escape(last))
    parts = [
        rf"{re.escape(first)}s?\b(?!\s+(?:{'|'.join(lasts)})\b(?!{DATE}))"
        for first, lasts in surnames.items()
    ]
    return re.compile(rf"\b(?:{'|'.join(parts)})") if parts else None


def removed_lines(args):
    """Path -> the text the change removed there."""
    target = ["--cached"] if args.staged else [f"{args.base}...HEAD"]
    out = subprocess.run(
        ["git", "diff", "-U0", "--no-color", "--no-renames", *target],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    path, removed = None, {}
    for line in out.splitlines():
        if line.startswith("--- "):
            path = line[6:] if line.startswith("--- a/") else None
        elif line.startswith("-") and path:
            removed[path] = removed.get(path, "") + line[1:] + "\n"
    return removed


def hits(lines, pattern, removed=None):
    """
    Lines with a name. Not new are a name the change removes in the same file (edited line)
    and a line it removes unchanged in any file, indentation aside (moved block).
    """
    moved = {
        line.strip() for text in (removed or {}).values() for line in text.splitlines()
    }
    for path, lineno, text in lines:
        if not pattern or path.startswith(SKIP) or "name-ok" in text:
            continue
        if text.strip() in moved:
            continue
        before = set(pattern.findall((removed or {}).get(path, "")))
        if set(pattern.findall(text)) - before:
            yield path, lineno


def main():
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--base")
    group.add_argument("--staged", action="store_true")
    args = parser.parse_args()
    authors = subprocess.run(
        ["git", "log", "--format=%an"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.splitlines()
    about = (ROOT / ABOUT / "about.component.html").read_text(encoding="utf-8")
    if not portraits(about):
        # Without them the check would pass silently
        sys.exit("namen_im_code.py: no portraits found on the page, adapt portraits()")
    pattern = build_pattern(people(set(authors), about))
    found = list(hits(added_lines(args), pattern, removed_lines(args)))
    for path, lineno in found:
        # Without the name: the CI log and its report are public too
        sys.stdout.write(
            f"{path}:{lineno}: first name of a person -> name the role, e.g. Maintainer\n"
        )
    if found:
        sys.stdout.write(
            f"{len(found)} name(s) in added lines (see scripts/namen_im_code.py)\n"
        )
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
