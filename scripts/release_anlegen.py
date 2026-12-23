"""Legt Tag und Forgejo-Release zur hoechsten Datei releases/vX.Y.Z.md an, wenn sie fehlen.

Laeuft in .woodpecker/release-anlegen.yaml nach gruenem ci bei jedem Push auf main, damit
auch ein abgebrochener Lauf nachgeholt wird (releases/README.md). Der Tag zeigt auf den Commit
des Laufs, der Text der Datei wird der Release-Text. Nichts passiert, wenn das Release schon
da ist oder ein hoeheres existiert; Entwuerfe zaehlen nicht. Steht der Tag schon ohne Release,
bricht der Lauf ab: Der Tag zeigt vielleicht auf einen anderen Commit. Vorher dieselbe Platzhalter-Pruefung wie im Tag-Lauf, sonst entstuende
ein Release ohne Images. Nur Standardbibliothek.

Mit --pruefen (.woodpecker/release-nachsehen.yaml, ohne Token): nur nachsehen, ob zur hoechsten
Datei ein Tag fehlt. Die Releases selbst liest die API ohne Token nicht (Repo intern), die Tags
bringt der Klon mit.

Umgebung: FORGEJO_TOKEN (Secret forgejo_release_token), CI_COMMIT_SHA, CI_REPO, CI_FORGE_URL.
"""

import json
import os
import pathlib
import re
import subprocess
import sys
import urllib.error
import urllib.request

import release_platzhalter

WURZEL = pathlib.Path(__file__).resolve().parents[1]
VERSION = re.compile(r"v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)")


def nummer(tag):
    """(major, minor, patch) eines Tags vX.Y.Z, sonst None (auch bei Vorabversionen)."""
    treffer = VERSION.fullmatch(tag)
    return tuple(int(teil) for teil in treffer.groups()) if treffer else None


def neueste_datei(wurzel=WURZEL):
    dateien = [d for d in (wurzel / "releases").glob("v*.md") if nummer(d.stem)]
    return max(dateien, key=lambda d: nummer(d.stem), default=None)


class Forgejo:
    def __init__(self, basis, repo, token):
        self.url = f"{basis.rstrip('/')}/api/v1/repos/{repo}"
        self.token = token

    def anfrage(self, methode, pfad, daten=None):
        """(Status, JSON). Fehlertexte werden nie ausgegeben, sie koennen den Token nennen."""
        anfrage = urllib.request.Request(
            self.url + pfad,
            data=None if daten is None else json.dumps(daten).encode(),
            headers={"Authorization": f"token {self.token}", "Content-Type": "application/json"},
            method=methode,
        )
        try:
            with urllib.request.urlopen(anfrage, timeout=60) as antwort:
                return antwort.status, json.load(antwort)
        except urllib.error.HTTPError as fehler:
            return fehler.code, None


def anlegen(forgejo, commit, wurzel=WURZEL):
    """Exit-Code; schreibt nur, wenn das Release der neuesten Datei fehlt."""
    datei = neueste_datei(wurzel)
    if datei is None:
        print("Keine Datei releases/vX.Y.Z.md, nichts zu tun.")
        return 0
    tag = datei.stem
    status, releases = forgejo.anfrage("GET", "/releases?limit=50")
    if status != 200:
        print(f"Releases nicht lesbar: HTTP {status}", file=sys.stderr)
        return 1
    vorhanden = [r["tag_name"] for r in releases if not r["draft"] and nummer(r["tag_name"])]
    if any(nummer(v) >= nummer(tag) for v in vorhanden):
        print(f"Zu {tag} gibt es schon ein gleiches oder hoeheres Release, nichts zu tun.")
        return 0
    text = datei.read_text(encoding="utf-8").strip()
    if not text:
        print(f"{datei.name} ist leer.", file=sys.stderr)
        return 1
    if release_platzhalter.main(["--tag", tag]) != 0:
        print(f"{tag} wird nicht angelegt, der Tag-Lauf waere rot.", file=sys.stderr)
        return 1
    status, _ = forgejo.anfrage("GET", f"/tags/{tag}")
    if status == 200:
        print(
            f"Den Tag {tag} gibt es schon ohne Release. Release von Hand anlegen oder den Tag "
            "loeschen.",
            file=sys.stderr,
        )
        return 1
    if status != 404:
        print(f"Tag {tag} nicht lesbar: HTTP {status}", file=sys.stderr)
        return 1
    status, _ = forgejo.anfrage(
        "POST",
        "/releases",
        {"tag_name": tag, "target_commitish": commit, "name": tag, "body": text},
    )
    if status == 409:
        status, release = forgejo.anfrage("GET", f"/releases/tags/{tag}")
        if status == 200 and not release["draft"]:
            print(f"{tag} gibt es inzwischen, nichts zu tun.")
            return 0
        print(
            f"Zu {tag} steht etwas im Weg (Entwurf oder Tag), in Forgejo nachsehen.",
            file=sys.stderr,
        )
        return 1
    if status != 201:
        print(f"{tag} nicht angelegt: HTTP {status}", file=sys.stderr)
        return 1
    print(f"Release {tag} auf {commit[:8]} angelegt.")
    return 0


def git_tags(wurzel=WURZEL):
    lauf = subprocess.run(
        ["git", "tag", "--list", "v*"], cwd=wurzel, capture_output=True, text=True, check=True
    )
    return lauf.stdout.split()


def pruefen(tags, wurzel=WURZEL):
    """Exit-Code 1, wenn die hoechste Release-Datei hoeher ist als jeder Tag."""
    datei = neueste_datei(wurzel)
    if datei is None:
        print("Keine Datei releases/vX.Y.Z.md, kein Release steht aus.")
        return 0
    tag = datei.stem
    if any(nummer(t) and nummer(t) >= nummer(tag) for t in tags):
        print(f"Kein Release steht aus ({tag} oder ein hoeheres ist getaggt).")
        return 0
    print(
        f"Release {tag} steht aus. Secret forgejo_release_token in Woodpecker anlegen, falls es "
        "fehlt (docs/CI.md, Setup by a person), dann die Pipeline des Merges neu starten, der "
        f"releases/{tag}.md gebracht hat.",
        file=sys.stderr,
    )
    return 1


def main(argumente):
    if argumente == ["--pruefen"]:
        return pruefen(git_tags())
    fehlt = [
        name
        for name in ("FORGEJO_TOKEN", "CI_COMMIT_SHA", "CI_REPO", "CI_FORGE_URL")
        if not os.environ.get(name)
    ]
    if fehlt:
        print("Umgebung fehlt: " + ", ".join(fehlt), file=sys.stderr)
        return 2
    forgejo = Forgejo(
        os.environ["CI_FORGE_URL"], os.environ["CI_REPO"], os.environ["FORGEJO_TOKEN"]
    )
    return anlegen(forgejo, os.environ["CI_COMMIT_SHA"])


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
