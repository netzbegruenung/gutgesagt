"""
Schutz-Header des Frontend-nginx (nginx.conf, Test und Produktion): Jede Antwort traegt
X-Frame-Options, Content-Security-Policy (frame-ancestors), X-Content-Type-Options und
Referrer-Policy. Am 26.12.2026 kam ausser HSTS vom vorgelagerten nginx keiner davon an; die App
liess sich in fremde Seiten einrahmen.

Die Falle: nginx vererbt add_header nur an Bloecke ohne eigenes add_header. Eine location, die
selbst Cache-Control setzt, verliert die Header der server-Ebene still. Deshalb wiederholt jede
solche location die vier Zeilen, und dieser Test liest die Datei wie test_nginx_cache.py ohne
nginx: Er wird rot, wenn ein neuer Block mit add_header sie vergisst.

Dazu: replace-env.sh liegt im Webroot (der Containerstart ruft es dort auf) und wird nicht
ausgeliefert, in beiden Konfigurationen.
"""

import pathlib
import re

import pytest

WURZEL = pathlib.Path(__file__).resolve().parents[2]
FRONTEND = WURZEL / "mvp/frontend/gutgesagt-frontend"

SCHUTZKOPF = {
    "X-Frame-Options": '"DENY"',
    "Content-Security-Policy": "\"frame-ancestors 'none'\"",
    "X-Content-Type-Options": '"nosniff"',
    "Referrer-Policy": '"strict-origin"',
}

LOCATION = re.compile(
    r"^    location\s+(?:(?:=|~\*|~)\s*)?(\"[^\"]*\"|\S+)\s*\{\n(.*?)^    \}", re.M | re.S
)
ADD_HEADER = re.compile(r"^\s*add_header\s+(\S+)\s+(.*?)\s*;\s*$", re.M)


def _text(konfiguration: str = "nginx.conf") -> str:
    return (FRONTEND / konfiguration).read_text(encoding="utf-8")


def _ohne_kommentare(text: str) -> str:
    return "\n".join(zeile for zeile in text.split("\n") if not zeile.lstrip().startswith("#"))


def _bloecke() -> list[tuple[str, str]]:
    return [(name.strip('"'), rumpf) for name, rumpf in LOCATION.findall(_ohne_kommentare(_text()))]


def _kopfzeilen(rumpf: str) -> dict[str, list[str]]:
    kopf: dict[str, list[str]] = {}
    for name, wert in ADD_HEADER.findall(rumpf):
        kopf.setdefault(name, []).append(wert)
    return kopf


def _server_ebene() -> str:
    """Die Datei ohne die location-Bloecke: was dort an add_header steht, gilt fuer alle
    Bloecke ohne eigenes add_header."""
    return LOCATION.sub("", _ohne_kommentare(_text()))


def test_die_datei_hat_die_erwarteten_bloecke():
    """Sichert den Leser ab: Liest das Muster keine Bloecke mehr, prueft der Rest nichts."""
    namen = [name for name, _ in _bloecke()]
    assert "/" in namen
    assert "/index.html" in namen
    assert "/sw.js" in namen
    assert len(namen) >= 11


@pytest.mark.parametrize("name,wert", SCHUTZKOPF.items())
def test_server_ebene_setzt_jeden_schutzkopf_mit_always(name, wert):
    kopf = _kopfzeilen(_server_ebene())
    assert kopf.get(name) == [f"{wert} always"]


def test_jede_location_mit_eigenem_add_header_wiederholt_alle_vier():
    geprueft = 0
    for location, rumpf in _bloecke():
        kopf = _kopfzeilen(rumpf)
        if not kopf:
            continue
        geprueft += 1
        for name, wert in SCHUTZKOPF.items():
            assert kopf.get(name) == [f"{wert} always"], (
                f"location {location}: {name} fehlt oder weicht ab. nginx vererbt add_header "
                "nur an Bloecke ohne eigenes add_header."
            )
    assert geprueft >= 8


def test_die_startseite_erbt_von_der_server_ebene():
    """location / hat kein eigenes add_header und bekommt die vier damit von oben."""
    rumpf = dict(_bloecke())["/"]
    assert _kopfzeilen(rumpf) == {}


def test_referrer_policy_entspricht_dem_meta_tag():
    index = (FRONTEND / "src/index.html").read_text(encoding="utf-8")
    assert re.search(r'<meta\s+name="referrer"\s+content="strict-origin"', index)


@pytest.mark.parametrize("konfiguration", ["nginx.conf", "nginx.docker.conf"])
def test_replace_env_wird_nicht_ausgeliefert(konfiguration):
    text = _ohne_kommentare(_text(konfiguration))
    block = re.search(r"location\s+=\s+/replace-env\.sh\s*\{\s*return 404;\s*\}", text)
    assert block, "replace-env.sh liegt im Webroot und braucht die Sperre"
