"""check.sh, Schritt unit: womit scripts/tests/ laeuft, wenn das Python der venv kein git sieht."""

import os
import shutil
import subprocess
from pathlib import Path

import pytest

CHECK = Path(__file__).resolve().parents[1] / "check.sh"
VENV = "mvp/backend/semantic-search-service/venv/bin/python"


def _attrappe(pfad: Path, name: str, probe: int) -> None:
    """Ein Python, das ``-c`` (die Frage nach git) mit ``probe`` beantwortet und sonst seinen Namen nennt."""
    pfad.parent.mkdir(parents=True, exist_ok=True)
    pfad.write_text(f'#!/bin/bash\n[ "$1" = -c ] && exit {probe}\necho "{name}: $*"\n')
    pfad.chmod(0o755)


@pytest.mark.parametrize(
    "venv_probe, rechner_probe, ci, erwartet",
    [
        (0, 0, "", "venv"),
        (1, 0, "", "rechner"),
        # Der Rechner kann es auch nicht: scheitern statt still ueberspringen
        (1, 1, "", None),
        (1, 0, "1", "venv"),
    ],
)
def test_scripts_tests_laufen_mit_git(
    tmp_path, venv_probe, rechner_probe, ci, erwartet
):
    (tmp_path / "scripts").mkdir()
    shutil.copy(CHECK, tmp_path / "scripts")
    _attrappe(tmp_path / VENV, "venv", venv_probe)
    _attrappe(tmp_path / "bin/python3", "rechner", rechner_probe)

    lauf = subprocess.run(
        ["bash", str(tmp_path / "scripts/check.sh"), "--schritt", "unit"],
        env={**os.environ, "PATH": f"{tmp_path}/bin:{os.environ['PATH']}", "CI": ci},
        capture_output=True,
        text=True,
    )

    aufrufe = [z for z in lauf.stdout.splitlines() if "-m pytest" in z]
    if erwartet is None:
        assert lauf.returncode != 0 and len(aufrufe) == 1
        assert "need git" in lauf.stderr
        return
    assert lauf.returncode == 0, lauf.stderr
    assert [z.split(":")[0] for z in aufrufe] == ["venv", erwartet]
    assert ("python3 of this machine" in lauf.stdout) == (erwartet == "rechner")
