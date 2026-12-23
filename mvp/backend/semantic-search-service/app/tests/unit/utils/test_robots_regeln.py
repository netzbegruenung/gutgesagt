"""robots.txt nach RFC 9309 (utils/robots_regeln.py): Gruppen, Muster, laengste Regel, Aufwand."""

import time

import pytest

from utils import robots_regeln
from utils.robots_regeln import RobotsRegeln

pytestmark = pytest.mark.unit


def _erlaubt(regeln, pfad):
    text = regeln if "user-agent" in regeln.lower() else f"User-agent: *\n{regeln}"
    return RobotsRegeln(text.encode(), "GutGesagt-Herkunftspruefung").erlaubt(pfad)


@pytest.mark.parametrize(
    "regeln, pfad, erlaubt",
    [
        ("Disallow: /*.pdf$", "/a/b.pdf", False),
        ("Disallow: /*.pdf$", "/a/b.pdf?x=1", True),
        ("Disallow: /*.pdf$", "/a.pdf/b.pdf", False),
        ("Disallow: /*.pdf", "/a/b.pdf?x=1", False),
        ("Disallow: /*/priv", "/a/priv/x", False),
        ("Disallow: /*/priv", "/priv", True),
        ("Disallow: /a*b*c$", "/a-b-c", False),
        ("Disallow: /a*b$", "/ab", False),
        # Der letzte Teil darf den davor nicht ueberlappen
        ("Disallow: /*aba*ba$", "/aba", True),
        ("Disallow: /$", "/", False),
        ("Disallow: /$", "/a", True),
        ("Disallow: *", "/a", False),
        ("Disallow: /a$b", "/a$b", False),
        # Die laengste Regel gilt, nicht die erste; bei gleicher Laenge Allow
        ("Allow: /\nDisallow: /priv", "/priv/x", False),
        ("Allow: /\nDisallow: /priv", "/frei", True),
        ("Disallow: /\nAllow: /frei", "/frei/x", True),
        ("Disallow: /a\nAllow: /a", "/a", True),
        # Leeres Muster ist keine Regel
        ("Disallow:", "/a", True),
        ("Disallow: /a?x=1", "/a?x=1&y=2", False),
        ("Disallow: /a # Kommentar", "/a", False),
        # Eine Schreibweise fuer Prozent-Kodierung
        ("Disallow: /ä", "/%c3%a4", False),
        ("Disallow: /%7Ea", "/~a", False),
        ("Disallow: /a%2fb", "/a/b", True),
    ],
)
def test_muster(regeln, pfad, erlaubt):
    assert _erlaubt(regeln, pfad) is erlaubt


@pytest.mark.parametrize(
    "regeln, erlaubt",
    [
        ("", True),
        ("User-agent: anderer\nDisallow: /", True),
        ("Disallow: /\nUser-agent: anderer", True),
        # Die eigene Gruppe geht vor der allgemeinen, Gross und klein egal
        (
            "User-agent: *\nDisallow: /\n\nUser-agent: gutgesagt-herkunftspruefung/1.0\nAllow: /",
            True,
        ),
        # Mehrere Namen vor den Regeln, fremde Zeilen trennen nicht
        ("User-agent: *\nCrawl-delay: 5\nUser-agent: anderer\nDisallow: /", False),
        # Mehrere Gruppen fuer denselben Namen gelten zusammen
        (
            "User-agent: *\nAllow: /b\nUser-agent: x\nAllow: /\nUser-agent: *\nDisallow: /a",
            False,
        ),
        ("User-agent: *\rDisallow: /a\r", False),
    ],
)
def test_gruppen(regeln, erlaubt):
    text = regeln or "# user-agent"
    assert _erlaubt(text, "/a") is erlaubt


@pytest.mark.parametrize(
    "muster",
    [
        "/" + "*a" * 250_000 + "b",
        "\nDisallow: ".join(f"/*{'a' * 900}b{'a' * i}" for i in range(500)),
    ],
)
def test_boesartige_muster_bleiben_schnell(muster):
    regeln = RobotsRegeln(f"User-agent: *\nDisallow: {muster}".encode(), "x")
    beginn = time.monotonic()
    regeln.erlaubt("/" + "a" * 2000)
    assert time.monotonic() - beginn < 2


def test_zu_aufwendig_heisst_nicht_erlaubt(monkeypatch):
    monkeypatch.setattr(robots_regeln, "AUFWAND_HOECHSTENS", 10)
    assert _erlaubt("Disallow: /*abcdef", "/" + "x" * 100) is False
