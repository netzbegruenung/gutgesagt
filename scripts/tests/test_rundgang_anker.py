"""
Jedes Ziel eines Rundgangs steht in einem Template, und jeder Anker im Template wird
genutzt (07.12.2026). Die Ziele der Rundgänge sind Anker `data-rundgang="name"`, in
rundgang-daten.ts als anker('name') geschrieben. Ein umbenannter oder entfernter Anker
fiele sonst erst auf, wenn der Schritt in der echten Oberfläche ins Leere zeigt; ein
übrig gebliebener Anker verleitet dazu, ihn für ein Ziel zu halten.

Gezählt werden im Template `data-rundgang="name"` und bei einer Bindung
`[attr.data-rundgang]="…"` jeder Text in einfachen Anführungszeichen darin (etwa
`tab.wert === 'destillieren' ? 'tab-destillieren' : 'tab-ausformulieren'`; der
Vergleichswert davor zählt nur, wenn er auch ein Anker ist).
"""

import pathlib
import re

WURZEL = pathlib.Path(__file__).resolve().parents[2]
APP = WURZEL / "mvp/frontend/gutgesagt-frontend/src/app"
DATEN = APP / "rundgang/rundgang-daten.ts"

GENUTZT = re.compile(r"anker\('([a-z0-9-]+)'\)")
STATISCH = re.compile(r'\bdata-rundgang="([a-z0-9-]+)"')
GEBUNDEN = re.compile(r'\[attr\.data-rundgang\]="([^"]*)"')
TEXT = re.compile(r"'([a-z0-9-]+)'")


def genutzte_anker(daten: pathlib.Path = DATEN) -> set[str]:
    return set(GENUTZT.findall(daten.read_text(encoding="utf-8")))


def anker_in_templates(app: pathlib.Path = APP) -> dict[str, set[str]]:
    """Anker je Template: statische sicher, gebundene als Kandidaten."""
    gefunden: dict[str, set[str]] = {}
    # Auch Komponenten mit Inline-Template (template: `...` in *.component.ts)
    dateien = [*app.rglob("*.html"), *app.rglob("*.component.ts")]
    for datei in dateien:
        text = datei.read_text(encoding="utf-8")
        namen = set(STATISCH.findall(text))
        for ausdruck in GEBUNDEN.findall(text):
            namen |= set(TEXT.findall(ausdruck))
        if namen:
            gefunden[str(datei.relative_to(app))] = namen
    return gefunden


def test_jedes_ziel_steht_in_einem_template():
    in_templates = set().union(*anker_in_templates().values())
    fehlend = sorted(genutzte_anker() - in_templates)
    assert not fehlend, f"Ziele ohne Anker in einem Template: {fehlend}"


def test_jeder_anker_wird_genutzt():
    genutzt = genutzte_anker()
    ungenutzt = []
    for datei in anker_in_templates():
        statisch = set(STATISCH.findall((APP / datei).read_text(encoding="utf-8")))
        for name in sorted(statisch - genutzt):
            ungenutzt.append(f"{datei}: {name}")
    assert not ungenutzt, f"Anker, die kein Rundgang nutzt: {ungenutzt}"


def test_gebundene_anker_ergeben_nur_genutzte_namen():
    # Bei einer Bindung muss jeder Ergebniswert (nach '?' oder ':') ein genutzter Anker sein
    genutzt = genutzte_anker()
    falsch = []
    for datei in APP.rglob("*.html"):
        for ausdruck in GEBUNDEN.findall(datei.read_text(encoding="utf-8")):
            for teil in re.findall(r"[?:]\s*'([a-z0-9-]+)'", ausdruck):
                if teil not in genutzt:
                    falsch.append(f"{datei.relative_to(APP)}: {teil}")
    assert not falsch, f"Gebundene Anker, die kein Rundgang nutzt: {falsch}"


def test_der_test_findet_beides(tmp_path):
    app = tmp_path / "app"
    (app / "a").mkdir(parents=True)
    (app / "a/x.component.html").write_text(
        '<div data-rundgang="eins"></div>'
        "<b [attr.data-rundgang]=\"w === 'a' ? 'zwei' : null\"></b>",
        encoding="utf-8",
    )
    daten = tmp_path / "daten.ts"
    daten.write_text("ziel: anker('eins'), anker('zwei')", encoding="utf-8")
    assert genutzte_anker(daten) == {"eins", "zwei"}
    assert anker_in_templates(app)["a/x.component.html"] >= {"eins", "zwei"}
