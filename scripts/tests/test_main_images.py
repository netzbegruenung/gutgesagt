"""Was ein Release-Tag von main uebernimmt (scripts/main_images.py, scripts/ci-protokoll.sh).

Ein Tag auf einem Commit, dessen main-Images build.yaml schon gebaut hat, testet nicht noch
einmal und uebernimmt die Backend-Images (docs/CI.md, "Releases without a second test run").
Ohne Beleg laeuft alles wie bisher.
"""

import json
import pathlib
import re
import subprocess

import pytest
import yaml

import main_images
import programme
from main_images import dockerfile, entscheiden, pruefen, quelle

WURZEL = pathlib.Path(__file__).resolve().parents[2]
PROTOKOLL = WURZEL / "scripts" / "ci-protokoll.sh"

SHA = "a1c3e7d8cace9c1e2729d1131a83d694e4ef6ef6"
VORFAHR = "eaf87dc7f1fcd451940349fd51c0ce53957c3843"
SPAETER = "3523b55f0e1d2c3b4a5968778695a4b3c2d1e0f9"
DIGEST = "sha256:" + "4a" * 32


def nur_vorfahr(commit, ziel):
    return commit == VORFAHR and ziel == SHA


def alle(commit):
    return dict.fromkeys(main_images.IMAGES, commit)


class TestEntscheiden:
    def test_alle_images_von_diesem_commit(self):
        assert entscheiden(SHA, alle(SHA), nur_vorfahr) == "fertig"

    def test_main_baut_den_commit_noch(self):
        # build.yaml laeuft noch: :main traegt den Vorgaenger
        assert entscheiden(SHA, alle(VORFAHR), nur_vorfahr) == "warten"

    def test_teilweise_schon_gebaut(self):
        commits = {**alle(SHA), "semantic-search": VORFAHR}
        assert entscheiden(SHA, commits, nur_vorfahr) == "warten"

    def test_main_ist_schon_weiter(self):
        # Ein spaeterer Merge hat :main ueberschrieben: dieser Commit kommt dort nicht mehr
        assert entscheiden(SHA, alle(SPAETER), nur_vorfahr) == "weiter"

    def test_tag_neben_main(self):
        # Tag auf einem Commit, der nicht auf main liegt: :main ist kein Vorfahr
        assert entscheiden(SHA, alle(SPAETER), lambda c, z: False) == "weiter"

    def test_unlesbares_image_wartet_nicht(self):
        commits = {**alle(VORFAHR), "bff": None}
        assert entscheiden(SHA, commits, nur_vorfahr) == "weiter"


class Uhr:
    def __init__(self, beginn=1_000_000):
        self.zeit = beginn
        self.schlaefe = 0

    def jetzt(self):
        return self.zeit

    def schlafen(self, sekunden):
        self.schlaefe += 1
        self.zeit += sekunden


def lesen_aus(folge):
    """Liest je Durchgang den naechsten Commit fuer alle vier Images."""
    staende = iter(folge)
    aktuell = {}

    def lesen(image):
        if image == main_images.IMAGES["frontend"]:
            aktuell["commit"] = next(staende)
        commit = aktuell["commit"]
        if isinstance(commit, Exception):
            raise commit
        return DIGEST, commit

    return lesen


class TestPruefen:
    def test_gruen_ohne_warten(self):
        uhr = Uhr()
        assert pruefen(
            SHA, lesen_aus([SHA]), nur_vorfahr, uhr.jetzt, uhr.schlafen, None
        )
        assert uhr.schlaefe == 0

    def test_wartet_bis_main_den_commit_gebaut_hat(self):
        uhr = Uhr()
        lesen = lesen_aus([VORFAHR, VORFAHR, SHA])
        assert pruefen(SHA, lesen, nur_vorfahr, uhr.jetzt, uhr.schlafen, uhr.zeit)
        assert uhr.schlaefe == 2

    def test_main_rot_gibt_nach_der_frist_auf(self):
        # main baut den Commit nie (ci rot): hoechstens bis zur Frist, dann voller Testlauf
        uhr = Uhr()
        lesen = lesen_aus([VORFAHR] * 1000)
        assert not pruefen(SHA, lesen, nur_vorfahr, uhr.jetzt, uhr.schlafen, None)
        assert uhr.zeit - 1_000_000 <= main_images.WARTEN_HOECHSTENS + main_images.TAKT

    def test_frist_ab_dem_commit(self):
        # Ein Tag lange nach dem Merge: main haette laengst gebaut, kein Warten
        uhr = Uhr()
        alter_commit = uhr.zeit - main_images.WARTEN_NACH_COMMIT - 1
        lesen = lesen_aus([VORFAHR] * 10)
        assert not pruefen(
            SHA, lesen, nur_vorfahr, uhr.jetzt, uhr.schlafen, alter_commit
        )
        assert uhr.schlaefe == 0

    def test_main_weiter_aber_commit_gebaut(self):
        # Teilweise ueberschrieben: ein Image von diesem Commit belegt das gruene ci
        uhr = Uhr()
        commits = iter([{**alle(SHA), "bff": SPAETER}])

        def lesen(image):
            if image == main_images.IMAGES["frontend"]:
                lesen.stand = next(commits)
            name = {i: n for n, i in main_images.IMAGES.items()}[image]
            return DIGEST, lesen.stand[name]

        assert pruefen(SHA, lesen, nur_vorfahr, uhr.jetzt, uhr.schlafen, None)
        assert uhr.schlaefe == 0

    def test_registry_nicht_erreichbar_heisst_testen(self):
        uhr = Uhr()
        lesen = lesen_aus([OSError("Netz weg")])
        assert not pruefen(SHA, lesen, nur_vorfahr, uhr.jetzt, uhr.schlafen, None)


def lesen_je_image(folge):
    """Liest je Durchgang den naechsten Stand {name: commit}; ein Durchgang beginnt bei bff."""
    staende = iter(folge)
    namen = {i: n for n, i in main_images.IMAGES.items()}

    def lesen(image):
        if image == main_images.IMAGES["bff"]:
            lesen.stand = next(staende)
        return DIGEST, lesen.stand[namen[image]]

    return lesen


class TestQuelle:
    def test_wartet_auf_das_langsamste_backend_image(self):
        # pruefen hat aufgegeben (Frist), weil Semantic Search auf main noch baute: das
        # Release wartet, statt es voll daneben zu bauen (v0.9.14, Pipeline 2066)
        uhr = Uhr()
        halb = {**alle(SHA), "semantic-search": VORFAHR}
        lesen = lesen_je_image([halb, halb, alle(SHA)])
        staende = quelle(SHA, lesen, nur_vorfahr, uhr.jetzt, uhr.schlafen, uhr.zeit)
        assert staende == dict.fromkeys(main_images.DOCKERFILES, (DIGEST, SHA))
        assert uhr.schlaefe == 2

    def test_frontend_zaehlt_nicht(self):
        # Das Frontend baut das Release immer neu; ein spaeterer :main dort haelt nichts auf
        uhr = Uhr()
        lesen = lesen_je_image([{**alle(SHA), "frontend": VORFAHR}])
        quelle(SHA, lesen, nur_vorfahr, uhr.jetzt, uhr.schlafen, None)
        assert uhr.schlaefe == 0

    def test_eigene_laengere_frist(self):
        uhr = Uhr()
        lesen = lesen_je_image([alle(VORFAHR)] * 1000)
        staende = quelle(SHA, lesen, nur_vorfahr, uhr.jetzt, uhr.schlafen, None)
        assert all(c == VORFAHR for _, c in staende.values())
        gewartet = uhr.zeit - 1_000_000
        assert main_images.WARTEN_HOECHSTENS < gewartet
        assert gewartet <= main_images.QUELLE_WARTEN_HOECHSTENS + main_images.TAKT

    def test_warten_und_voller_build_bleiben_unter_dem_zeitlimit(self):
        # Nach der Frist folgt der volle Build im selben Workflow (Woodpecker, 60 min)
        assert (
            main_images.QUELLE_WARTEN_HOECHSTENS
            + main_images.TAKT
            + main_images.VOLLER_BUILD_MIT_CACHE
            < main_images.RELEASE_ZEITLIMIT
        )

    def test_frist_ab_dem_commit(self):
        uhr = Uhr()
        alter_commit = uhr.zeit - main_images.QUELLE_WARTEN_NACH_COMMIT - 1
        lesen = lesen_je_image([alle(VORFAHR)] * 10)
        quelle(SHA, lesen, nur_vorfahr, uhr.jetzt, uhr.schlafen, alter_commit)
        assert uhr.schlaefe == 0

    def test_main_schon_weiter_wartet_nicht(self):
        uhr = Uhr()
        lesen = lesen_je_image([{**alle(SHA), "semantic-search": SPAETER}])
        staende = quelle(SHA, lesen, nur_vorfahr, uhr.jetzt, uhr.schlafen, None)
        assert staende["semantic-search"] == (DIGEST, SPAETER)
        assert uhr.schlaefe == 0


class TestDockerfile:
    def test_main_image_dieses_commits_wird_uebernommen(self):
        inhalt, zeile = dockerfile("bff", SHA, lambda image: (DIGEST, SHA))
        assert inhalt.splitlines()[-1] == (
            f"FROM git.verdigado.com/netzbegruenung-images/gutgesagt-bff@{DIGEST}"
        )
        assert "uebernommen" in zeile

    @pytest.mark.parametrize("commit", [VORFAHR, None])
    def test_sonst_das_echte_dockerfile(self, commit, monkeypatch):
        monkeypatch.chdir(WURZEL)
        inhalt, zeile = dockerfile("postgres-app", SHA, lambda image: (DIGEST, commit))
        assert inhalt == (WURZEL / main_images.DOCKERFILES["postgres-app"]).read_text()
        assert "voller Build" in zeile

    def test_registry_fehler_baut_voll(self, monkeypatch):
        monkeypatch.chdir(WURZEL)

        def kaputt(image):
            raise OSError("Netz weg")

        inhalt, _ = dockerfile("semantic-search", SHA, kaputt)
        assert (
            inhalt == (WURZEL / main_images.DOCKERFILES["semantic-search"]).read_text()
        )

    def test_ohne_digest_kein_from(self, monkeypatch):
        monkeypatch.chdir(WURZEL)
        inhalt, _ = dockerfile("bff", SHA, lambda image: ("", SHA))
        assert inhalt == (WURZEL / main_images.DOCKERFILES["bff"]).read_text()


class TestBefehle:
    def test_ohne_tag_keine_marke(self, tmp_path, monkeypatch):
        monkeypatch.chdir(tmp_path)
        monkeypatch.setenv("CI_PIPELINE_EVENT", "push")
        monkeypatch.setenv("CI_COMMIT_SHA", SHA)
        assert main_images.main(["pruefen"]) == 0
        assert not (tmp_path / ".ci").exists()

    def test_tag_mit_beleg_legt_die_marke_an(self, tmp_path, monkeypatch):
        monkeypatch.chdir(tmp_path)
        monkeypatch.setenv("CI_PIPELINE_EVENT", "tag")
        monkeypatch.setenv("CI_COMMIT_SHA", SHA)
        monkeypatch.setattr(main_images, "main_image", lambda image: (DIGEST, SHA))
        monkeypatch.setattr(main_images, "commit_zeit", lambda sha: None)
        assert main_images.main(["pruefen"]) == 0
        assert (tmp_path / ".ci" / "main-schon-gruen").read_text() == f"{SHA}\n"

    @pytest.mark.parametrize("lief", [True, False])
    def test_marke_fuer_integration_nur_wenn_sie_auf_main_lief(
        self, tmp_path, monkeypatch, lief
    ):
        monkeypatch.chdir(tmp_path)
        monkeypatch.setenv("CI_PIPELINE_EVENT", "tag")
        monkeypatch.setenv("CI_COMMIT_SHA", SHA)
        monkeypatch.setattr(main_images, "main_image", lambda image: (DIGEST, SHA))
        monkeypatch.setattr(main_images, "commit_zeit", lambda sha: None)
        monkeypatch.setattr(main_images, "integration_lief_auf_main", lambda sha: lief)
        assert main_images.main(["pruefen"]) == 0
        assert (tmp_path / ".ci" / "main-schon-gruen").read_text() == f"{SHA}\n"
        marke = tmp_path / ".ci" / "main-mit-integration"
        assert marke.exists() is lief
        if lief:
            assert marke.read_text() == f"{SHA}\n"

    def test_fehler_beim_lesen_der_dateien_heisst_integration(
        self, tmp_path, monkeypatch
    ):
        monkeypatch.chdir(tmp_path)
        monkeypatch.setenv("CI_PIPELINE_EVENT", "tag")
        monkeypatch.setenv("CI_COMMIT_SHA", SHA)
        monkeypatch.setattr(main_images, "main_image", lambda image: (DIGEST, SHA))
        monkeypatch.setattr(main_images, "commit_zeit", lambda sha: None)

        def kaputt(sha):
            raise OSError("kein git")

        monkeypatch.setattr(main_images, "integration_lief_auf_main", kaputt)
        assert main_images.main(["pruefen"]) == 0
        assert (tmp_path / ".ci" / "main-schon-gruen").exists()
        assert not (tmp_path / ".ci" / "main-mit-integration").exists()

    def test_marke_fuer_integration_aus_dem_checkout_zaehlt_nicht(
        self, tmp_path, monkeypatch
    ):
        (tmp_path / ".ci").mkdir()
        (tmp_path / ".ci" / "main-mit-integration").write_text(f"{SHA}\n")
        monkeypatch.chdir(tmp_path)
        monkeypatch.setenv("CI_PIPELINE_EVENT", "tag")
        monkeypatch.setenv("CI_COMMIT_SHA", SHA)
        monkeypatch.setattr(main_images, "main_image", lambda image: (DIGEST, SHA))
        monkeypatch.setattr(main_images, "commit_zeit", lambda sha: None)
        monkeypatch.setattr(main_images, "integration_lief_auf_main", lambda sha: False)
        assert main_images.main(["pruefen"]) == 0
        assert not (tmp_path / ".ci" / "main-mit-integration").exists()

    def test_marke_aus_dem_checkout_zaehlt_nicht(self, tmp_path, monkeypatch):
        (tmp_path / ".ci").mkdir()
        (tmp_path / ".ci" / "main-schon-gruen").write_text(f"{SHA}\n")
        monkeypatch.chdir(tmp_path)
        monkeypatch.setenv("CI_PIPELINE_EVENT", "tag")
        monkeypatch.setenv("CI_COMMIT_SHA", SHA)
        monkeypatch.setattr(main_images, "main_image", lambda image: (DIGEST, VORFAHR))
        monkeypatch.setattr(main_images, "commit_zeit", lambda sha: None)
        monkeypatch.setattr(main_images, "ist_vorfahr", lambda c, z: False)
        assert main_images.main(["pruefen"]) == 0
        assert not (tmp_path / ".ci" / "main-schon-gruen").exists()

    def test_fehler_in_der_pruefung_heisst_testen(self, tmp_path, monkeypatch):
        monkeypatch.chdir(tmp_path)
        monkeypatch.setenv("CI_PIPELINE_EVENT", "tag")
        monkeypatch.setenv("CI_COMMIT_SHA", SHA)

        def kaputt(*argumente):
            raise RuntimeError("unerwartet")

        monkeypatch.setattr(main_images, "pruefen", kaputt)
        monkeypatch.setattr(main_images, "commit_zeit", lambda sha: None)
        assert main_images.main(["pruefen"]) == 0
        assert not (tmp_path / ".ci").exists()

    def test_quelle_schreibt_drei_dockerfiles(self, tmp_path, monkeypatch):
        for pfad in main_images.DOCKERFILES.values():
            ziel = tmp_path / pfad
            ziel.parent.mkdir(parents=True, exist_ok=True)
            ziel.write_text(f"# echt {pfad}\n")
        monkeypatch.chdir(tmp_path)
        monkeypatch.setenv("CI_COMMIT_SHA", SHA)
        bff = main_images.IMAGES["bff"]
        monkeypatch.setattr(
            main_images,
            "main_image",
            lambda image: (DIGEST, SHA if image == bff else VORFAHR),
        )
        # main ist nicht Vorfahr: kein Warten, die anderen bauen voll
        monkeypatch.setattr(main_images, "ist_vorfahr", lambda c, z: False)
        monkeypatch.setattr(main_images, "commit_zeit", lambda sha: None)
        assert main_images.main(["quelle"]) == 0
        geschrieben = sorted(p.name for p in (tmp_path / ".release").iterdir())
        assert geschrieben == [
            "bff.Dockerfile",
            "postgres-app.Dockerfile",
            "semantic-search.Dockerfile",
        ]
        assert f"@{DIGEST}" in (tmp_path / ".release" / "bff.Dockerfile").read_text()
        assert (tmp_path / ".release" / "postgres-app.Dockerfile").read_text() == (
            "# echt mvp/backend/postgres-app/Dockerfile\n"
        )

    def test_quelle_wartet_auf_main(self, tmp_path, monkeypatch):
        for pfad in main_images.DOCKERFILES.values():
            ziel = tmp_path / pfad
            ziel.parent.mkdir(parents=True, exist_ok=True)
            ziel.write_text(f"# echt {pfad}\n")
        monkeypatch.chdir(tmp_path)
        monkeypatch.setenv("CI_COMMIT_SHA", SHA)
        uhr = Uhr()
        halb = {**alle(SHA), "semantic-search": VORFAHR}
        monkeypatch.setattr(
            main_images, "main_image", lesen_je_image([halb, alle(SHA)])
        )
        monkeypatch.setattr(main_images, "ist_vorfahr", nur_vorfahr)
        monkeypatch.setattr(main_images, "commit_zeit", lambda sha: None)
        monkeypatch.setattr(main_images.time, "time", uhr.jetzt)
        monkeypatch.setattr(main_images.time, "sleep", uhr.schlafen)
        assert main_images.main(["quelle"]) == 0
        assert uhr.schlaefe == 1
        for name in main_images.DOCKERFILES:
            text = (tmp_path / ".release" / f"{name}.Dockerfile").read_text()
            assert f"@{DIGEST}" in text, name

    def test_quelle_fehler_beim_warten_liest_einmal(self, tmp_path, monkeypatch):
        for pfad in main_images.DOCKERFILES.values():
            ziel = tmp_path / pfad
            ziel.parent.mkdir(parents=True, exist_ok=True)
            ziel.write_text(f"# echt {pfad}\n")
        monkeypatch.chdir(tmp_path)
        monkeypatch.setenv("CI_COMMIT_SHA", SHA)

        def kaputt(*argumente):
            raise RuntimeError("unerwartet")

        monkeypatch.setattr(main_images, "quelle", kaputt)
        monkeypatch.setattr(main_images, "commit_zeit", lambda sha: None)
        monkeypatch.setattr(main_images, "main_image", lambda image: (DIGEST, SHA))
        assert main_images.main(["quelle"]) == 0
        assert f"@{DIGEST}" in (tmp_path / ".release" / "bff.Dockerfile").read_text()

    def test_unbekannter_befehl(self):
        assert main_images.main(["bauen"]) == 2


def protokoll(tmp_path, schritt, ereignis, marke, inhalt=SHA, integration=None):
    if marke:
        (tmp_path / ".ci").mkdir(exist_ok=True)
        (tmp_path / ".ci" / "main-schon-gruen").write_text(f"{inhalt}\n")
    if integration is not None:
        (tmp_path / ".ci").mkdir(exist_ok=True)
        (tmp_path / ".ci" / "main-mit-integration").write_text(f"{integration}\n")
    return subprocess.run(
        ["sh", str(PROTOKOLL), schritt, "sh", "-c", "echo gelaufen; exit 3"],
        cwd=tmp_path,
        env={
            "CI_PIPELINE_EVENT": ereignis,
            "CI_COMMIT_SHA": SHA,
            "PATH": "/usr/bin:/bin",
        },
        capture_output=True,
        text=True,
    )


class TestProtokoll:
    def test_tag_mit_marke_ueberspringt_den_schritt(self, tmp_path):
        lauf = protokoll(tmp_path, "unit", "tag", marke=True)
        assert lauf.returncode == 0
        assert "gelaufen" not in lauf.stdout
        assert "Uebersprungen" in lauf.stdout
        assert (tmp_path / ".ci" / "unit.status").read_text().strip() == "0"

    @pytest.mark.parametrize("schritt", ["release-platzhalter", "tag-vorpruefung"])
    def test_platzhalter_und_vorpruefung_laufen_immer(self, tmp_path, schritt):
        lauf = protokoll(tmp_path, schritt, "tag", marke=True)
        assert lauf.returncode == 3
        assert "gelaufen" in lauf.stdout

    def test_tag_ohne_marke_laeuft(self, tmp_path):
        assert protokoll(tmp_path, "unit", "tag", marke=False).returncode == 3

    @pytest.mark.parametrize("ereignis", ["push", "pull_request", "manual"])
    def test_marke_zaehlt_nur_bei_tags(self, tmp_path, ereignis):
        # Eine Datei aus dem Checkout darf in keinem anderen Lauf Tests abschalten
        assert protokoll(tmp_path, "unit", ereignis, marke=True).returncode == 3

    @pytest.mark.parametrize("inhalt", [VORFAHR, "", "ja"])
    def test_marke_mit_anderem_inhalt_zaehlt_nicht(self, tmp_path, inhalt):
        # Eine Marke aus dem Checkout kann den Hash ihres eigenen Commits nicht enthalten
        assert protokoll(tmp_path, "unit", "tag", True, inhalt).returncode == 3

    @pytest.mark.parametrize("schritt", ["integration", "python-installieren"])
    def test_integration_laeuft_ohne_ihre_marke(self, tmp_path, schritt):
        # main hat integration fuer diesen Commit ausgelassen: Der Tag-Lauf holt sie nach
        lauf = protokoll(tmp_path, schritt, "tag", marke=True)
        assert lauf.returncode == 3
        assert "gelaufen" in lauf.stdout

    @pytest.mark.parametrize("schritt", ["integration", "python-installieren"])
    def test_integration_entfaellt_mit_ihrer_marke(self, tmp_path, schritt):
        lauf = protokoll(tmp_path, schritt, "tag", marke=True, integration=SHA)
        assert lauf.returncode == 0
        assert "Uebersprungen" in lauf.stdout

    @pytest.mark.parametrize("inhalt", [VORFAHR, "", "ja"])
    def test_marke_fuer_integration_mit_anderem_inhalt_zaehlt_nicht(
        self, tmp_path, inhalt
    ):
        lauf = protokoll(tmp_path, "integration", "tag", True, integration=inhalt)
        assert lauf.returncode == 3

    def test_marke_fuer_integration_allein_ueberspringt_nichts(self, tmp_path):
        lauf = protokoll(tmp_path, "integration", "tag", False, integration=SHA)
        assert lauf.returncode == 3

    def test_andere_schritte_entfallen_auch_ohne_integration(self, tmp_path):
        assert protokoll(tmp_path, "unit", "tag", marke=True).returncode == 0

    def test_ausnahmen_sind_die_schritte_nur_fuer_tags(self):
        ci = yaml.safe_load((WURZEL / ".woodpecker" / "ci.yaml").read_text())
        nur_tag = {
            s["name"] for s in ci["steps"] if s.get("when") == [{"event": "tag"}]
        }
        ausnahmen = re.search(
            r"^\s+([\w-]+(?: \| [\w-]+)*)\) ;;$", PROTOKOLL.read_text(), re.M
        )
        assert set(ausnahmen.group(1).split(" | ")) == nur_tag


class Antwort:
    """Antworten der Registry je URL-Ende, wie _abruf sie liefert."""

    def __init__(self, antworten):
        self.antworten = antworten

    def __call__(self, url, token=None, accept=None):
        if "/v2/token?" in url:
            return json.dumps({"token": "anonym"}).encode(), {}
        for ende, (inhalt, kopf) in self.antworten.items():
            if url.endswith(ende):
                return json.dumps(inhalt).encode(), kopf
        raise AssertionError(url)


AMD64 = "sha256:" + "a6" * 32
KONFIG = "sha256:" + "c0" * 32
KONFIG_INHALT = {"config": {"Labels": {main_images.LABEL: SHA}}}


class TestMainImage:
    def test_index_mit_attestation(self, monkeypatch):
        index = {
            "mediaType": "application/vnd.oci.image.index.v1+json",
            "manifests": [
                {
                    "digest": "sha256:" + "ff" * 32,
                    "platform": {"os": "unknown", "architecture": "unknown"},
                },
                {"digest": AMD64, "platform": {"os": "linux", "architecture": "amd64"}},
            ],
        }
        monkeypatch.setattr(
            main_images,
            "_abruf",
            Antwort(
                {
                    "/manifests/main": (index, {"Docker-Content-Digest": DIGEST}),
                    f"/manifests/{AMD64}": ({"config": {"digest": KONFIG}}, {}),
                    f"/blobs/{KONFIG}": (KONFIG_INHALT, {}),
                }
            ),
        )
        assert main_images.main_image("gutgesagt-bff") == (DIGEST, SHA)

    def test_einfaches_manifest(self, monkeypatch):
        monkeypatch.setattr(
            main_images,
            "_abruf",
            Antwort(
                {
                    "/manifests/main": (
                        {"config": {"digest": KONFIG}},
                        {"Docker-Content-Digest": DIGEST},
                    ),
                    f"/blobs/{KONFIG}": (KONFIG_INHALT, {}),
                }
            ),
        )
        assert main_images.main_image("gutgesagt-bff") == (DIGEST, SHA)

    def test_ohne_digest_bricht_ab(self, monkeypatch):
        monkeypatch.setattr(
            main_images,
            "_abruf",
            Antwort({"/manifests/main": ({"config": {"digest": KONFIG}}, {})}),
        )
        with pytest.raises(ValueError, match="Digest"):
            main_images.main_image("gutgesagt-bff")

    def test_ohne_amd64_bricht_ab(self, monkeypatch):
        index = {
            "manifests": [
                {"digest": AMD64, "platform": {"os": "linux", "architecture": "arm64"}}
            ]
        }
        monkeypatch.setattr(
            main_images,
            "_abruf",
            Antwort({"/manifests/main": (index, {"Docker-Content-Digest": DIGEST})}),
        )
        with pytest.raises(ValueError, match="amd64"):
            main_images.main_image("gutgesagt-bff")


@pytest.fixture
def git_baum(tmp_path, monkeypatch):
    programme.noetig("git")
    monkeypatch.chdir(tmp_path)
    umgebung = {
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@example.org",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@example.org",
    }
    for name, wert in umgebung.items():
        monkeypatch.setenv(name, wert)
    subprocess.run(["git", "init", "-q"], check=True)
    commits = []
    for zeit in (1_700_000_000, 1_700_000_100):
        monkeypatch.setenv("GIT_COMMITTER_DATE", f"{zeit} +0000")
        subprocess.run(["git", "commit", "-q", "--allow-empty", "-m", "x"], check=True)
        commits.append(
            subprocess.run(
                ["git", "rev-parse", "HEAD"], capture_output=True, text=True, check=True
            ).stdout.strip()
        )
    return commits


class TestGit:
    def test_vorfahr(self, git_baum):
        alt, neu = git_baum
        assert main_images.ist_vorfahr(alt, neu)
        assert not main_images.ist_vorfahr(neu, alt)
        assert not main_images.ist_vorfahr(neu, neu)

    def test_unbekannter_oder_kaputter_commit(self, git_baum):
        _, neu = git_baum
        assert not main_images.ist_vorfahr(SPAETER, neu)
        assert not main_images.ist_vorfahr("--help", neu)
        assert not main_images.ist_vorfahr(None, neu)

    def test_commit_zeit(self, git_baum):
        assert main_images.commit_zeit(git_baum[1]) == 1_700_000_100
        assert main_images.commit_zeit(SPAETER) is None


@pytest.fixture
def merge_baum(git_baum):
    """main mit einem Merge: erster Elternteil main, zweiter ein Zweig mit zwei Commits."""

    def git(*argumente):
        return subprocess.run(
            ["git", *argumente], capture_output=True, text=True, check=True
        ).stdout.strip()

    git("checkout", "-q", "-b", "zweig")
    for pfad in ("mvp/frontend/gutgesagt-frontend/src/app/a.ts", "docs/a.md"):
        datei = pathlib.Path(pfad)
        datei.parent.mkdir(parents=True, exist_ok=True)
        datei.write_text("x\n")
        git("add", pfad)
        git("commit", "-q", "-m", pfad)
    git("checkout", "-q", "-")
    git("merge", "-q", "--no-ff", "-m", "Merge", "zweig")
    return git("rev-parse", "HEAD")


class TestIntegrationAufMain:
    def test_dateien_des_merges_gegen_den_ersten_elternteil(self, merge_baum):
        assert sorted(main_images.dateien_des_commits(merge_baum)) == [
            "docs/a.md",
            "mvp/frontend/gutgesagt-frontend/src/app/a.ts",
        ]

    def test_merge_nur_mit_frontend_und_doku_ohne_integration(self, merge_baum):
        assert not main_images.integration_lief_auf_main(merge_baum)

    def test_unbekannter_commit_ist_kein_beleg(self, git_baum):
        assert main_images.dateien_des_commits(SPAETER) is None
        assert not main_images.integration_lief_auf_main(SPAETER)

    def test_erster_commit_ohne_elternteil_ist_kein_beleg(self, git_baum):
        assert not main_images.integration_lief_auf_main(git_baum[0])

    @pytest.mark.parametrize(
        "dateien, lief",
        [
            (["mvp/backend/semantic-search-service/app/main.py"], True),
            (["docs/CI.md", "mvp/backend/postgres-app/migrations/x.sql"], True),
            (["mvp/frontend/gutgesagt-frontend/src/app/x.ts"], False),
            # Leer: Woodpecker liefe (on_empty), aber die anderen Commits des Pushs
            # koennten nur Frontend sein; ohne Beleg laeuft integration im Tag-Lauf
            ([], False),
            (None, False),
        ],
    )
    def test_entscheidung_nach_den_dateien(self, dateien, lief):
        assert main_images.integration_lief_auf_main(SHA, lambda sha: dateien) is lief

    def test_kaputter_commit(self):
        assert not main_images.integration_lief_auf_main("--help", lambda sha: ["x"])
