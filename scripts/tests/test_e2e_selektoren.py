"""
Was die Browser-Specs in e2e/ ansprechen, gibt es im Frontend noch: Klassen, ids, data-Attribute,
eigene Elemente (app-…) und Routen. Die Specs laufen nicht in der CI (sie brauchen den Stack); eine
entfernte Klasse fiel deshalb erst beim naechsten Lauf von Hand auf (22.12.2026).

Gelesen werden die Zeichenketten der Specs, die wie ein CSS-Selektor aussehen, auch in Listen und
Konstanten, nicht nur in ``locator()``. Im Frontend zaehlen Templates (auch inline) und die Stellen
im TypeScript, die Klassen setzen, nie die Stylesheets: Dort bleibt eine Klasse oft stehen, wenn
das Template sie verliert. Zusammengesetzte Namen (``'typ-' + wert``) stehen in ``ZUSAMMENGESETZT``.

Auch eine Pruefung auf Abwesenheit braucht einen Namen, den es gibt: ``toHaveCount(0)`` auf eine
entfernte Klasse kann nie scheitern. Nicht geprueft: ob das Element auf genau dieser Seite steht,
Texte und Rollen (``getByRole``) sowie Klassen von Angular Material (mat-, mdc-, cdk-).
"""

import pathlib
import re

import pytest

WURZEL = pathlib.Path(__file__).resolve().parents[2]
FRONTEND = WURZEL / "mvp/frontend/gutgesagt-frontend"
SPECS = FRONTEND / "e2e/tests"
APP = FRONTEND / "src/app"
ROUTEN = APP / "app.routes.ts"

FREMD = ("mat-", "mdc-", "cdk-")
# Namen, die im Frontend nur zusammengesetzt stehen ('typ-' + wert). Der Anfang allein beweist
# nichts, deshalb hier einzeln; steht einer nicht mehr im Frontend, gehoert er heraus.
ZUSAMMENGESETZT = {
    ".hauptnavigation--leiste",
    ".karte--einwurf",
    ".tiefe-1",
    ".typ-commentary",
    ".typ-generictext",
    ".typ-post",
    'data-testid="fund-commentary"',
    'data-testid="fund-post"',
}
# Pfade, die das BFF beantwortet, nicht der Router
KEINE_SEITE = ("/api", "/marke/", "/_log")
TAGS = (
    "a article aside body button circle details dialog div fieldset footer form g h1 h2 h3 h4 header html "
    "img input label li main mark nav ol p path section select span summary svg table td textarea time tr ul video"
).split()

# Kommentar, Zeichenkette oder Regex-Literal. Das Regex-Literal nur, wo ein Ausdruck beginnt.
_TOKEN = re.compile(
    r"""//[^\n]*|/\*.*?\*/
    |'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`
    |(?<=[(,=:\[!&|?])\s*/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n\[])+/[a-z]*""",
    re.S | re.X,
)
_TAG = rf"(?:(?:app|mat)-[\w-]+|(?:{'|'.join(TAGS)})(?![\w-]))"
_EINFACH = rf"(?:{_TAG}|:scope|\*)?(?:[.\#][a-zA-Z][\w-]*|\[[\w-]+[^\]]*\]|:[a-z-]+(?:\([^)]*\))?)*"
# Ein Selektor besteht ganz aus einfachen Selektoren und Kombinatoren
_SELEKTOR = re.compile(rf"\s*{_EINFACH}(?:\s*[,>+~\s]\s*{_EINFACH})*\s*")
_DATEI = re.compile(
    r"\.(?:css|html|ico|jpg|js|json|otf|png|sql|svg|ttf|webmanifest|woff2?)$"
)


# Vor bzw. nach einem Literal: Es vergleicht oder mockt eine Anfrage, keine Seite der App
_ANFRAGE_DAVOR = re.compile(r"(?:\broute|\.(?:includes|startsWith|endsWith))\($")
_ANFRAGE_DANACH = ".test("


def literale(quelle: str):
    """
    (Zeile, Text, ob eine Anfrage) jeder Zeichenkette und jedes Regex-Literals, ohne Kommentare;
    ``getByTestId('x')`` kommt als der Selektor ``[data-testid="x"]``.
    """
    for treffer in _TOKEN.finditer(quelle):
        text = treffer.group(0).strip()
        if not text.startswith(("//", "/*")):
            davor, danach = quelle[: treffer.start()][-40:], quelle[treffer.end() :]
            anfrage = _ANFRAGE_DAVOR.search(davor) or danach.startswith(_ANFRAGE_DANACH)
            if davor.endswith("getByTestId(") and not text.startswith("/"):
                text = f"'[data-testid=\"{text[1:-1]}\"]'"
            yield quelle.count("\n", 0, treffer.start()) + 1, text, bool(anfrage)


def namen_im_selektor(text: str) -> set[str]:
    """``.klasse``, ``#id``, ``data-attribut``, ``data-testid=wert`` und ``app-element``; leer, wenn kein Selektor."""
    text = re.sub(r"\$\{[^}]*\}", "", text)
    if re.fullmatch(r"data-[\w-]+", text):
        return {text}
    if _DATEI.search(text) or not _SELEKTOR.fullmatch(text.rstrip(".#")):
        return set()
    namen = set(re.findall(r'\[(data-testid="[^"]+")\]', text))
    ohne_werte = re.sub(r'"[^"]*"', "", text)
    namen |= set(re.findall(r"[.#][a-zA-Z][\w-]*", ohne_werte))
    namen |= set(re.findall(r"\bdata-[\w-]+", ohne_werte))
    namen |= set(re.findall(r"(?<![\w.#-])app-[\w-]+", ohne_werte))
    return {n for n in namen if not n.lstrip(".#").startswith(FREMD)}


class Vorhanden:
    """Namen im Frontend; ``anfaenge`` sind die festen Teile zusammengesetzter Namen."""

    def __init__(self, app: pathlib.Path, zusammengesetzt: set[str]):
        self.zusammengesetzt = zusammengesetzt
        self.namen: set[str] = set()
        self.anfaenge: set[str] = set()
        for datei in app.rglob("*"):
            if datei.suffix == ".html":
                self._template(datei.read_text(encoding="utf-8"))
            elif datei.suffix == ".ts" and not datei.name.endswith(
                (".spec.ts", ".testing.ts")
            ):
                self._typescript(datei.read_text(encoding="utf-8"))

    def _klassen(self, text: str) -> None:
        # Vor ${…}, {{…}} oder dem Ende des Literals nach "-" steht nur der Anfang eines Namens
        for wort in re.sub(r"\$?\{+[^}]*\}+", "\0 ", text).split():
            offen = wort.endswith(("\0", "-"))
            wort = wort.rstrip("\0")
            if wort:
                (self.anfaenge if offen else self.namen).add("." + wort)

    def _template(self, text: str) -> None:
        text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
        for wert in re.findall(r'(?<![\w.\]-])(?:class|panelClass)="([^"]*)"', text):
            self._klassen(wert)
        self.namen |= {"." + n for n in re.findall(r"\[class\.([\w-]+)\]", text)}
        for wert in re.findall(r'\[(?:ngClass|class|attr\.class)\]="([^"]*)"', text):
            for literal in re.findall(r"'([^']*)'", wert):
                self._klassen(literal)
        self.namen |= {"#" + n for n in re.findall(r'(?<![\w.-])id="([\w-]+)"', text)}
        for wert in re.findall(r'\[(?:attr\.)?id\]="([^"]*)"', text):
            for literal in re.findall(r"'([\w-]+)'", wert):
                (self.anfaenge if literal.endswith("-") else self.namen).add(
                    "#" + literal
                )
        self.namen |= set(re.findall(r'\bdata-[\w-]+(?:="[^"]*")?', text))
        self.namen |= set(re.findall(r"\b(data-[\w-]+)", text))
        for wert in re.findall(r'\[attr\.data-testid\]="([^"]*)"', text):
            self.anfaenge |= {
                f'data-testid="{n}' for n in re.findall(r"'([\w-]+)'", wert)
            }

    def _typescript(self, text: str) -> None:
        text = re.sub(r"/\*.*?\*/|(?m:^[ \t]*//[^\n]*)", "", text, flags=re.S)
        self._template(text)
        self.namen |= {
            n
            for s in re.findall(r"selector:\s*'([^']*)'", text)
            for n in re.findall(r"app-[\w-]+", s)
        }
        self.namen |= {
            "." + n for n in re.findall(r"HostBinding\('class\.([\w-]+)'\)", text)
        }
        # class/panelClass in host und Dialogen, Klassen am Element, Listen und Werte namens "…klasse(n)"
        for ausdruck in re.findall(
            r"(?:\b(?:class|panelClass|className)\s*[:=]|classList\.\w+\(|"
            r"HostBinding\('class'\)|[kK]lassen?\b[^;=\n]*(?:=|\.push\())([^;]*)",
            text,
        ):
            for literal in re.findall(r"'([^'\n]*)'|`([^`]*)`", ausdruck):
                self._klassen("".join(literal))

    def hat(self, name: str) -> bool:
        if name in self.namen:
            return True
        # In der Spec selbst zusammengesetzt (`fund-${typ}`): Es bleibt nur der Anfang
        offen = name.rstrip('"').endswith("-")
        return (offen or name in self.zusammengesetzt) and any(
            name.startswith(a) for a in self.anfaenge
        )


def routen(datei: pathlib.Path = ROUTEN) -> dict[str, bool]:
    """Pfad der Route -> ob sie nur weiterleitet; Kinder mit dem Pfad ihrer Eltern."""
    text = re.sub(
        r"/\*.*?\*/|(?<!:)//[^\n]*", "", datei.read_text(encoding="utf-8"), flags=re.S
    )
    gefunden: dict[str, bool] = {}
    eltern: list[tuple[int, str]] = []
    tiefe, letzter = 0, ""
    for zeichen, pfad, leitet in re.findall(
        r"([{}])|\bpath:\s*'([^']*)'|\b(redirectTo):", text
    ):
        if zeichen == "{":
            tiefe += 1
        elif zeichen == "}":
            tiefe -= 1
        elif leitet:
            gefunden[letzter] = True
        else:
            eltern = [(t, p) for t, p in eltern if t < tiefe]
            letzter = "/".join(p for p in [*(p for _, p in eltern), pfad] if p)
            eltern.append((tiefe, pfad))
            gefunden.setdefault(letzter, False)
    gefunden.pop("**", None)
    return gefunden


def _passt(pfad: str, route: str, muster: bool) -> bool:
    """
    Ob ``pfad`` die Adresse von ``route`` ist; :id passt auf alles. Ein Muster (Regex) darf auch
    mitten in der Adresse stehen und kuerzer sein (/\\/gespeichert\\//).
    """
    teile, ziel = pfad.split("/"), route.split("/")
    anfaenge = (
        range(len(ziel) - len(teile) + 1) if muster else [0] * (len(teile) == len(ziel))
    )
    return any(
        ziel[i] == teile[0]
        and all(z.startswith(":") or t == z for t, z in zip(teile, ziel[i:]))
        for i in anfaenge
    )


def pfade_im_literal(text: str) -> tuple[list[str], bool]:
    """Seitenpfade eines Literals und ob es ein Muster fuer die Adresse ist (Regex)."""
    muster = text.startswith("/")
    inhalt = re.sub(r"\$\{[^}]*\}", "{}", text.strip("/") if muster else text[1:-1])
    if muster or "\\\\?" in inhalt:
        muster = True
        inhalt = inhalt.replace("\\/", "/").replace("\\\\?", "?")
        if not inhalt.startswith("/"):
            return [], True
        # /(a|b)/ sind zwei Pfade; nach dem ersten anderen Regex-Zeichen steht kein Pfad mehr
        auswahl = re.match(r"/\(([\w/|-]+)\)", inhalt)
        inhalte = (
            [f"/{a}" for a in auswahl.group(1).split("|")] if auswahl else [inhalt]
        )
    else:
        inhalte = [inhalt]
    pfade = []
    for inhalt in inhalte:
        if re.match(r"/(?![/*])", inhalt) and not inhalt.startswith(KEINE_SEITE):
            pfade.append(re.match(r"/((?:[\w/:-]|\{\})*)", inhalt).group(1).strip("/"))
    return [p for p in pfade if p], muster


def brueche(
    specs: pathlib.Path,
    app: pathlib.Path,
    routen_datei: pathlib.Path,
    zusammengesetzt: set[str],
) -> list[str]:
    vorhanden = Vorhanden(app, zusammengesetzt)
    alle_routen = routen(routen_datei)
    gefunden = []
    for datei in sorted(specs.glob("*.ts")):
        for zeile, text, anfrage in literale(datei.read_text(encoding="utf-8")):
            ort = f"{datei.name}:{zeile}"
            if not text.startswith("/"):
                for name in sorted(namen_im_selektor(text[1:-1])):
                    if not vorhanden.hat(name):
                        gefunden.append(f"{ort}: {name}")
            pfade, muster = ([], False) if anfrage else pfade_im_literal(text)
            for pfad in pfade:
                passend = [r for r in alle_routen if _passt(pfad, r, muster)]
                if not passend:
                    gefunden.append(f"{ort}: Route /{pfad}")
                elif muster and passend and all(alle_routen[r] for r in passend):
                    # goto() folgt der Weiterleitung, als erwartete Adresse kommt sie nie vor
                    gefunden.append(
                        f"{ort}: /{pfad} leitet weiter, steht nie in der Adresse"
                    )
    return gefunden


def test_specs_sprechen_nur_an_was_es_gibt():
    gefunden = brueche(SPECS, APP, ROUTEN, ZUSAMMENGESETZT)
    assert (
        not gefunden
    ), "Browser-Specs suchen, was das Frontend nicht mehr hat:\n" + "\n".join(gefunden)


@pytest.fixture
def frontend(tmp_path):
    specs, app = tmp_path / "specs", tmp_path / "app"
    specs.mkdir()
    app.mkdir()
    (app / "app.routes.ts").write_text(
        """export const routes = [
          { path: 'suche' }, // path: 'auskommentiert'
          { path: 'alt', redirectTo: '/suche' },
          { path: 'beitrag/:id', data: { x: 1 } },
          { path: 'admin', children: [{ path: 'links' }] },
          { path: '**', redirectTo: '/suche' },
        ];""",
        encoding="utf-8",
    )
    (app / "x.component.html").write_text(
        """<!-- <i class="auskommentiert"></i> -->
        <div id="kopf" class="karte gross" [class.offen]="o" [ngClass]="'typ-' + t" data-testid="ansage">
        <p [id]="'zeile-' + n" [attr.data-knoten]="k"></p></div>""",
        encoding="utf-8",
    )
    (app / "x.component.css").write_text(".nur-css { color: red; }", encoding="utf-8")
    (app / "x.component.ts").write_text(
        """@Component({ selector: 'app-x', host: { class: 'am-host' }, template: `<b class="inline"></b>` })
        class X { get k() { const klassen = [`karte--${this.v}`]; return klassen; } }""",
        encoding="utf-8",
    )
    return specs, app


def _brueche_von(frontend, spec: str) -> list[str]:
    specs, app = frontend
    (specs / "a.spec.ts").write_text(spec, encoding="utf-8")
    namen = {".typ-post", "#zeile-3", ".karte--voll", ".weg-1"}
    gefunden = brueche(specs, app, app / "app.routes.ts", namen)
    return [b.split(": ", 1)[1] for b in gefunden]


@pytest.mark.parametrize(
    "spec",
    [
        "page.locator('app-x .karte.gross > #kopf:visible')",
        "page.locator('.offen, .typ-post, #zeile-3, .karte--voll, .inline, .am-host')",
        "page.locator('[data-testid=\"ansage\"]'); el.getAttribute('data-knoten')",
        "page.getByTestId('ansage')",
        "page.locator('.mat-mdc-menu-panel')",
        "page.goto('/alt'); page.goto(`/beitrag/${id}?q=1`); page.goto('/admin/links')",
        r"page.waitForURL(/\/beitrag\/[0-9a-f-]{36}/); expect(page).toHaveURL(/\/suche$/)",
        r"page.waitForURL(new RegExp(`/beitrag/${id}\\?.*=1`)); page.waitForURL(/\/links$/)",
        r"page.route(/\/weg\/x$/, f); url.includes('/weg'); /\/weg$/.test(url)",
        "// page.locator('.weg')\nroute('/api/v1/weg'); const t = 'Ein Satz. Noch .einer'; const d = 'index.html'",
    ],
)
def test_vorhandenes_wird_nicht_gemeldet(frontend, spec):
    assert _brueche_von(frontend, spec) == []


@pytest.mark.parametrize(
    "spec, bruch",
    [
        ("page.locator('.karte .weg')", ".weg"),
        ("const auswahl = ['.nur-css']", ".nur-css"),
        ("page.locator('.auskommentiert')", ".auskommentiert"),
        ("page.locator('div#weg')", "#weg"),
        ("page.locator('.typ-weg')", ".typ-weg"),
        ("page.locator('.weg-1')", ".weg-1"),
        ("page.locator('app-weg')", "app-weg"),
        ("page.locator('[data-weg]')", "data-weg"),
        ("page.locator('[data-testid=\"weg\"]')", 'data-testid="weg"'),
        ("page.getByTestId('weg')", 'data-testid="weg"'),
        ("page.goto('/weg')", "Route /weg"),
        ("page.goto('/admin/weg')", "Route /admin/weg"),
        ("page.goto('/auskommentiert')", "Route /auskommentiert"),
        (r"page.waitForURL(/\/weg\?/)", "Route /weg"),
        (
            r"expect(page).toHaveURL(/\/(alt|suche)/)",
            "/alt leitet weiter, steht nie in der Adresse",
        ),
    ],
)
def test_entferntes_wird_gemeldet(frontend, spec, bruch):
    assert _brueche_von(frontend, spec) == [bruch]
