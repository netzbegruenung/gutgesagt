"""scripts/release_anlegen.py und .woodpecker/release-anlegen.yaml: Merge eines Release-PRs."""

import pathlib
import sys

import pytest
import yaml

WURZEL = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(WURZEL / "scripts"))

import release_anlegen  # noqa: E402

PIPELINE = yaml.safe_load((WURZEL / ".woodpecker" / "release-anlegen.yaml").read_text())


class Forgejo:
    def __init__(self, releases=(), anlegen=201, lesen=200):
        self.releases = [{"tag_name": t} for t in releases]
        self.anlegen, self.lesen, self.angelegt = anlegen, lesen, []

    def anfrage(self, methode, pfad, daten=None):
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


def test_pipeline_nur_bei_release_datei_auf_main_und_nach_ci():
    # Der Pfadfilter haelt auch das Secret aus allen anderen Laeufen heraus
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
