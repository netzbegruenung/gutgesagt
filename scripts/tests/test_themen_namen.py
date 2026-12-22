"""Themenseite: Namen und Motive im Frontend gleichen der Themenliste des Suchdienstes."""

import json
import re
from pathlib import Path

WURZEL = Path(__file__).resolve().parents[2]
LISTE = WURZEL / "mvp/backend/semantic-search-service/app/domain/themen.json"
FRONTEND = WURZEL / "mvp/frontend/gutgesagt-frontend/src/app/thema/themen-namen.ts"


def test_namen_und_motive_wie_im_suchdienst():
    erwartet = [
        (t["schluessel"], t["name"], t["motiv"])
        for t in json.loads(LISTE.read_text(encoding="utf-8"))
    ]
    zeilen = re.findall(
        r"'([^']+)': \{ name: '([^']+)', motiv: '([^']+)' \}",
        FRONTEND.read_text(encoding="utf-8"),
    )
    assert zeilen == erwartet
