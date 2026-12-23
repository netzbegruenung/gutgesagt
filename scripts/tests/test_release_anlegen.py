"""scripts/release_anlegen.py und .woodpecker/release-anlegen.yaml: Merge eines Release-PRs."""

import pathlib
import subprocess
import sys

import pytest
import yaml

WURZEL = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(WURZEL / "scripts"))

import release_anlegen
from programme import noetig

PIPELINE = yaml.safe_load((WURZEL / ".woodpecker" / "release-anlegen.yaml").read_text())


class Forgejo:
    def __init__(self, releases=(), anlegen=201, lesen=200, tag=404, entwuerfe=(), danach=404):
        self.releases = [{"tag_name": t, "draft": False} for t in releases]
        self.releases += [{"tag_name": t, "draft": True} for t in entwuerfe]
        self.anlegen, self.lesen, self.tag, self.danach = anlegen, lesen, tag, danach
        self.angelegt = []

    def anfrage(self, methode, pfad, daten=None):
        if pfad.startswith("/releases/tags/"):
            return self.danach, {"draft": False}
        if pfad.startswith("/tags/"):
            return self.tag, {}
        if methode == "GET":
            return self.lesen, self.releases
        self.angelegt.append(daten)
        return self.anlegen, {}


@pytest.fixture
def wurzel(tmp_path, monkeypatch):
    (tmp_path / "releases").mkdir()
    monkeypatch.setattr(release_anlegen.release_platzhalter, "main", lambda argv: 0)
    return tmp_path


def datei(wurzel, name, text="**Was:**\nNeues.\n"):
    (wurzel / "releases" / name).write_text(text, encoding="utf-8")


def test_legt_das_release_der_hoechsten_datei_an(wurzel):
    for name in ("v1.9.0.md", "v1.10.0.md", "README.md", "v2.0.0-rc.1.md"):
        datei(wurzel, name)
    forgejo = Forgejo(["v1.9.4"])
    assert release_anlegen.anlegen(forgejo, "a" * 40, wurzel) == 0
    assert forgejo.angelegt == [
        {"tag_name": "v1.10.0", "target_commitish": "a" * 40, "name": "v1.10.0",
         "body": "**Was:**\nNeues."}
    ]


@pytest.mark.parametrize("vorhanden", [["v1.10.0"], ["v1.9.0", "v1.11.0"]])
def test_nichts_wenn_gleiches_oder_hoeheres_release_da_ist(wurzel, vorhanden):
    datei(wurzel, "v1.10.0.md")
    forgejo = Forgejo(vorhanden)
    assert release_anlegen.anlegen(forgejo, "a" * 40, wurzel) == 0
    assert forgejo.angelegt == []


def test_ohne_datei_kein_zugriff(wurzel):
    assert release_anlegen.anlegen(None, "a" * 40, wurzel) == 0


@pytest.mark.parametrize(
    "forgejo, text",
    [(Forgejo(lesen=403), "x"), (Forgejo(anlegen=403), "x"), (Forgejo(), "  \n")],
)
def test_rot_bei_fehlern(wurzel, forgejo, text):
    datei(wurzel, "v1.10.0.md", text)
    assert release_anlegen.anlegen(forgejo, "a" * 40, wurzel) == 1


def test_offene_platzhalter_verhindern_das_release(wurzel, monkeypatch):
    datei(wurzel, "v1.10.0.md")
    monkeypatch.setattr(release_anlegen.release_platzhalter, "main", lambda argv: 1)
    forgejo = Forgejo()
    assert release_anlegen.anlegen(forgejo, "a" * 40, wurzel) == 1
    assert forgejo.angelegt == []


def test_entwurf_zaehlt_nicht_als_release(wurzel):
    datei(wurzel, "v1.10.0.md")
    forgejo = Forgejo(entwuerfe=["v1.11.0"])
    assert release_anlegen.anlegen(forgejo, "a" * 40, wurzel) == 0
    assert len(forgejo.angelegt) == 1


def test_tag_ohne_release_bricht_ab(wurzel):
    datei(wurzel, "v1.10.0.md")
    forgejo = Forgejo(tag=200)
    assert release_anlegen.anlegen(forgejo, "a" * 40, wurzel) == 1
    assert forgejo.angelegt == []


@pytest.mark.parametrize("danach, ergebnis", [(200, 0), (404, 1)])
def test_konflikt_nur_mit_fertigem_release_gruen(wurzel, danach, ergebnis):
    datei(wurzel, "v1.10.0.md")
    forgejo = Forgejo(anlegen=409, danach=danach)
    assert release_anlegen.anlegen(forgejo, "a" * 40, wurzel) == ergebnis


def test_release_dateien_werden_nicht_ignoriert():
    # .gitignore hat "[Rr]eleases/" fuer Build-Ausgaben; ohne Ausnahme kaeme nie ein Release an
    noetig("git")
    lauf = subprocess.run(
        ["git", "check-ignore", "-q", "--no-index", "releases/v9.9.9.md"],
        cwd=WURZEL,
        check=False,
    )
    assert lauf.returncode == 1


@pytest.mark.parametrize(
    "dateien, tags, ergebnis",
    [
        ((), ["v1.9.4"], 0),
        (("v1.10.0.md",), ["v1.9.4"], 1),
        (("v1.10.0.md",), ["v1.9.4", "v1.10.0"], 0),
        (("v1.10.0.md",), ["v1.11.0", "v2.0.0-rc.1"], 0),
    ],
)
def test_nachsehen_rot_nur_bei_ausstehendem_release(wurzel, capsys, dateien, tags, ergebnis):
    for name in dateien:
        datei(wurzel, name)
    assert release_anlegen.pruefen(tags, wurzel) == ergebnis
    ausgabe = capsys.readouterr()
    assert "forgejo_release_token" in ausgabe.err if ergebnis else "steht aus" in ausgabe.out


def test_secret_nur_bei_einer_release_datei():
    # Ein fehlendes Secret verwirft den ganzen Lauf: kein anderer Push darf es verlangen
    assert PIPELINE["when"] == [
        {
            "event": "push",
            "branch": "main",
            "path": {"include": ["releases/v*.md"], "on_empty": False},
        }
    ]
    assert PIPELINE["depends_on"] == ["ci"]
    (schritt,) = PIPELINE["steps"]
    assert schritt["environment"]["FORGEJO_TOKEN"] == {"from_secret": "forgejo_release_token"}
    assert schritt["commands"] == ["python3 scripts/release_anlegen.py"]


def test_nachsehen_bei_jedem_push_auf_main_ohne_secret():
    pfad = WURZEL / ".woodpecker" / "release-nachsehen.yaml"
    nachsehen = yaml.safe_load(pfad.read_text())
    assert nachsehen["when"] == [{"event": "push", "branch": "main"}]
    assert "from_secret" not in pfad.read_text()
    assert nachsehen["clone"][0]["settings"]["tags"] is True
