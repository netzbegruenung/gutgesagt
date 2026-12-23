#!/usr/bin/env python3
"""
Einwuerfe aus einer Liste in den Fangkorb legen (#341).

Liest eine CSV- oder Markdown-Liste (Link, optional Hinweis) und wirft je Zeile
einen Einwurf ein, ueber dieselbe API wie das Einwurf-Formular; Einwerfer ist das
angemeldete Konto. Liegt schon ein Einwurf mit gleichem Link im
Fangkorb, wird die Zeile gemeldet und uebersprungen. Als Weg traegt der Einwurf
"import", als Art gilt der Standard des Dienstes (Goldnugget).

Anmeldung wie in ``beitraege_importieren.py`` (dort steht, wie man das Cookie holt):

- Test und Produktion: das Sitzungs-Cookie des Browsers in der Umgebungsvariable
  ``GUTGESAGT_SITZUNG`` oder in einer Datei mit ``--sitzung-datei``. Nie als Argument
  auf der Kommandozeile: Das stuende in Shell-Historie und Prozessliste. Das Skript
  gibt es nirgends aus. ``--adresse`` ist der BFF-Host, nicht das Frontend.
- Lokaler Dev-Stack: ``--email`` mit Passwort (Direktanmeldung, nur dort an).

Aufruf, Dateiformat und Exit-Codes: ``mvp/SCRIPTS.md``.

Nur Standardbibliothek und eine einzelne Datei, damit das Skript ohne Repo-Checkout und
ohne venv laeuft. Die Anmeldung steht deshalb auch in ``beitraege_importieren.py``: Eine
Aenderung daran gehoert in beide.
"""

import argparse
import csv
import getpass
import http.cookiejar
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, List, Optional, Protocol, Tuple
from urllib.parse import urlsplit


class ListeUnlesbar(ValueError):
    """Die Liste hat ein Format, aus dem sich keine Zeilen lesen lassen."""


@dataclass(frozen=True)
class Zeile:
    """Eine Zeile der Liste, aus der ein Einwurf werden soll."""

    nummer: int
    link: str
    hinweis: Optional[str] = None


@dataclass(frozen=True)
class Fehler:
    """Eine Zeile, aus der kein Einwurf werden kann, und warum."""

    nummer: int
    grund: str


def _ist_link(text: str) -> bool:
    teile = urlsplit(text)
    return teile.scheme.lower() in ("http", "https") and bool(teile.netloc)


def _zeile(nummer: int, link: str, hinweis: Optional[str]) -> "Zeile | Fehler":
    link = (link or "").strip()
    hinweis = (hinweis or "").strip() or None
    if not link:
        return Fehler(nummer, "kein Link")
    if not _ist_link(link):
        return Fehler(nummer, "kein http(s)-Link")
    return Zeile(nummer, link, hinweis)


def _csv_lesen(text: str) -> List["Zeile | Fehler"]:
    try:
        dialekt = csv.Sniffer().sniff(text.splitlines()[0], delimiters=",;\t")
    except (csv.Error, IndexError):
        dialekt = csv.excel
    leser = csv.reader(io.StringIO(text), dialekt)
    kopf = [spalte.strip().lower() for spalte in next(leser, [])]
    if "link" not in kopf:
        raise ListeUnlesbar("Die CSV-Datei braucht eine Kopfzeile mit der Spalte link.")
    link_spalte = kopf.index("link")
    hinweis_spalte = kopf.index("hinweis") if "hinweis" in kopf else None

    ergebnis = []
    while True:
        # Die erste Zeile des Datensatzes; ein Hinweis darf ueber mehrere gehen.
        nummer = leser.line_num + 1
        felder = next(leser, None)
        if felder is None:
            break
        if not any(feld.strip() for feld in felder):
            continue
        link = felder[link_spalte] if link_spalte < len(felder) else ""
        hinweis = (
            felder[hinweis_spalte]
            if hinweis_spalte is not None and hinweis_spalte < len(felder)
            else None
        )
        ergebnis.append(_zeile(nummer, link, hinweis))
    return ergebnis


# Ein Listenpunkt: "- ", "* ", "+ " oder "1. " am Zeilenanfang (eingerueckt auch).
_LISTENPUNKT = re.compile(r"^\s*(?:[-*+]|\d+[.)])\s+(?P<rest>.*)$")
# Klammern im Link nur paarweise, eine Ebene tief (".../Foo_(Bar)").
_MD_LINK = re.compile(r"\[(?P<text>[^\]]*)\]\((?P<link>(?:[^()\s]|\([^()\s]*\))+)\)")
_SPITZ_LINK = re.compile(r"<(?P<link>https?://[^>\s]+)>")
_NACKTER_LINK = re.compile(r"https?://\S+")
# Was zwischen Link und Hinweis stehen darf und nicht zum Hinweis gehoert.
_TRENNER = " \t-–—:|"


# Satzzeichen am Ende eines nackten Links gehoeren zum Satz, nicht zum Link.
_SATZZEICHEN = ".,;:!?'\""


def _nackter_link(rest: str, treffer: "re.Match") -> Tuple[str, int, int]:
    """
    Der nackte Link ohne Satzzeichen und ohne schliessende Klammer, die nicht
    zu ihm gehoert, und die Spanne, die aus dem Hinweis faellt: der Link samt
    diesem Rest, und steht er in Klammern, auch die oeffnende.
    """
    link = treffer.group(0)
    while link and (
        link[-1] in _SATZZEICHEN
        or (link[-1] == ")" and link.count(")") > link.count("("))
    ):
        link = link[:-1]
    anfang = treffer.start()
    abgeschnitten = treffer.group(0)[len(link) :]
    if ")" in abgeschnitten and rest[anfang - 1 : anfang] == "(":
        anfang -= 1
    return link, anfang, treffer.end()


def _markdown_zeile(nummer: int, rest: str) -> "Zeile | Fehler":
    """Link und Hinweis aus einem Listenpunkt; der erste Link zaehlt."""
    for muster in (_MD_LINK, _SPITZ_LINK):
        treffer = muster.search(rest)
        if treffer:
            hinweis = (
                rest[: treffer.start()]
                + (treffer.groupdict().get("text") or "")
                + rest[treffer.end() :]
            )
            return _zeile(nummer, treffer.group("link"), hinweis.strip(_TRENNER))
    treffer = _NACKTER_LINK.search(rest)
    if treffer:
        link, anfang, ende = _nackter_link(rest, treffer)
        hinweis = rest[:anfang] + rest[ende:]
        return _zeile(nummer, link, hinweis.strip(_TRENNER))
    return _zeile(nummer, "", None)


def _markdown_lesen(text: str) -> List["Zeile | Fehler"]:
    """Jeder Listenpunkt ist eine Zeile; Ueberschriften und Fliesstext zaehlen nicht."""
    ergebnis = []
    for nummer, zeile in enumerate(text.splitlines(), start=1):
        punkt = _LISTENPUNKT.match(zeile)
        if punkt and punkt.group("rest").strip():
            ergebnis.append(_markdown_zeile(nummer, punkt.group("rest")))
    return ergebnis


def liste_lesen(pfad: Path) -> Tuple[List[Zeile], List[Fehler]]:
    """
    Die Zeilen der Liste und die Zeilen, aus denen kein Einwurf werden kann.

    ``.md``/``.markdown``: Markdown-Liste, sonst CSV mit Kopfzeile.
    """
    text = Path(pfad).read_text(encoding="utf-8-sig")
    if Path(pfad).suffix.lower() in (".md", ".markdown"):
        gelesen = _markdown_lesen(text)
    else:
        gelesen = _csv_lesen(text)
    return (
        [z for z in gelesen if isinstance(z, Zeile)],
        [z for z in gelesen if isinstance(z, Fehler)],
    )


# Stufen eines Einwurfs, wie GLOSSARY.md sie nennt.
STUFEN = {
    "open": "offen",
    "in_progress": "destilliert",
    "processed": "ausformuliert",
    "discarded": "verworfen",
}


# Antworttext des Suchdienstes ohne Art.-9-Einwilligung (#489, dependencies.py).
ART9_EINWILLIGUNG_FEHLT = "art9_einwilligung_fehlt"
# Dasselbe ohne Zustimmung zu den Nutzungsbedingungen in der App (dependencies.py).
NUTZUNGSBEDINGUNGEN_FEHLEN = "nutzungsbedingungen_fehlen"
# Name des Sitzungs-Cookies des BFF (BFF/Program.cs, AddCookie).
SITZUNGS_COOKIE = "GutGesagtAuthCookie"
# Kennung im 429 des Tagesdeckels (middleware/tagesdeckel.py); ohne sie ist ein 429 das
# Rate-Limit (middleware/rate_limit.py). Startkonten sind von beiden ausgenommen.
TAGESDECKEL_KENNUNG = "TAGESDECKEL"
# Rate-Limit beim Einwerfen, standardmaessig 10 je Minute und 100 je Stunde: nach einer
# Ablehnung eine Minute warten.
WARTEN_NACH_LIMIT = 61
VERSUCHE_BEI_LIMIT = 3
# Kennung des CC0-Hinweises, den das Einwurf-Formular zeigt (frontend
# shared/consent-hinweis.ts, docs/CC0_HINWEIS_WORTLAUTE.md): Der Hinweis ist ein eigener
# Text, wer importiert, stellt ihn damit unter CC0 wie beim Absenden im Formular.
CC0_WORTLAUT = "2026-11-20-formular"


class ApiFehler(RuntimeError):
    """Das BFF hat eine Anfrage abgelehnt oder ist nicht erreichbar."""

    def __init__(
        self, status: Optional[int], meldung: str, kennung: Optional[str] = None
    ):
        super().__init__(f"HTTP {status}: {meldung}" if status else meldung)
        self.status = status
        # Das Feld "error" der Antwort, etwa TAGESDECKEL.
        self.kennung = kennung


class Fangkorb(Protocol):
    """Was der Import vom Fangkorb braucht; das BFF oder im Test ein Speicher."""

    def gleiche_einwuerfe(self, link: str) -> List[Dict]: ...

    def einwerfen(self, link: str, hinweis: Optional[str]) -> str: ...


@dataclass
class Bericht:
    """
    Was mit jeder Zeile geschah. ``angelegt`` traegt die ID des neuen Einwurfs,
    im Trockenlauf None. ``abbruch`` nennt die Zeile, ab der nichts mehr versucht
    wurde, und warum.
    """

    angelegt: List[Tuple[Zeile, Optional[str]]] = field(default_factory=list)
    uebersprungen: List[Tuple[Zeile, str]] = field(default_factory=list)
    fehlgeschlagen: List[Tuple[Zeile, str]] = field(default_factory=list)
    abbruch: Optional[Tuple[Zeile, str]] = None


def _anmelden_noetig(fehler: ApiFehler) -> bool:
    return fehler.status in (401, 403)


def _mit_wartezeit(aufruf: Callable[[], str], warten: Callable[[float], None]) -> str:
    """
    Beim Rate-Limit eine Minute warten und neu versuchen, hoechstens
    VERSUCHE_BEI_LIMIT-mal. Beim Tagesdeckel nicht: Der gilt bis morgen.
    """
    for versuch in range(VERSUCHE_BEI_LIMIT):
        try:
            return aufruf()
        except ApiFehler as fehler:
            if (
                fehler.status != 429
                or fehler.kennung == TAGESDECKEL_KENNUNG
                or versuch == VERSUCHE_BEI_LIMIT - 1
            ):
                raise
            print(
                f"Rate-Limit erreicht, warte {WARTEN_NACH_LIMIT} s …", file=sys.stderr
            )
            warten(WARTEN_NACH_LIMIT)
    raise AssertionError("nicht erreichbar")


def _limit_grund(fehler: ApiFehler) -> str:
    """Warum nach einem 429 der Rest liegen bleibt, und wann es weitergeht."""
    if fehler.kennung == TAGESDECKEL_KENNUNG:
        return (
            "nicht eingeworfen: Tagesdeckel des Kontos erreicht, morgen (UTC) mit "
            "derselben Liste weitermachen oder ein Startkonto nehmen"
        )
    return (
        "nicht eingeworfen: Rate-Limit (Stundenlimit), in einer Stunde mit "
        "derselben Liste weitermachen oder ein Startkonto nehmen"
    )


def importieren(
    zeilen: List[Zeile],
    fangkorb: Fangkorb,
    trockenlauf: bool = False,
    warten: Callable[[float], None] = time.sleep,
) -> Bericht:
    """
    Je Zeile einen Einwurf einwerfen, ausser es liegt schon einer mit gleichem
    Link im Fangkorb.

    Eine abgelehnte Zeile haelt den Rest nicht auf; ohne gueltige Anmeldung
    (401/403) endet der Lauf mit ``abbruch``, weil dann jede Zeile scheitert; was bis
    dahin eingeworfen ist, steht im Bericht.
    Beim Rate-Limit wartet er; bleibt es dabei oder ist der Tagesdeckel erreicht, endet
    er, und die uebrigen Zeilen stehen als nicht eingeworfen im Bericht.
    Gleiche Links innerhalb der Liste findet im echten Lauf der Fangkorb selbst,
    weil die erste Zeile dann schon eingeworfen ist. Im Trockenlauf vergleicht das
    Skript sie wortgleich; die Bereinigung um Tracking-Parameter und Co. kennt nur
    der Server.
    """
    bericht = Bericht()
    vorgemerkt: Dict[str, int] = {}
    for index, zeile in enumerate(zeilen):
        if trockenlauf and zeile.link in vorgemerkt:
            bericht.uebersprungen.append(
                (zeile, f"gleicher Link wie Zeile {vorgemerkt[zeile.link]}")
            )
            continue
        try:
            gleiche = fangkorb.gleiche_einwuerfe(zeile.link)
            if gleiche:
                vorhanden = gleiche[0]
                stufe = STUFEN.get(vorhanden.get("status"), vorhanden.get("status"))
                bericht.uebersprungen.append(
                    (
                        zeile,
                        f"gleicher Link wie Einwurf {vorhanden.get('id')} ({stufe})",
                    )
                )
                continue
            if trockenlauf:
                vorgemerkt[zeile.link] = zeile.nummer
                bericht.angelegt.append((zeile, None))
                continue
            einwurf_id = _mit_wartezeit(
                lambda: fangkorb.einwerfen(zeile.link, zeile.hinweis), warten
            )
            bericht.angelegt.append((zeile, einwurf_id))
        except ApiFehler as fehler:
            if _anmelden_noetig(fehler):
                bericht.abbruch = (zeile, str(fehler))
                break
            if fehler.status == 429:
                grund = _limit_grund(fehler)
                bericht.fehlgeschlagen.extend((rest, grund) for rest in zeilen[index:])
                break
            bericht.fehlgeschlagen.append((zeile, str(fehler)))
    return bericht


NICHT_ANGEMELDET = (
    "nicht angemeldet: Sitzung abgelaufen, unvollstaendig kopiert oder von einer anderen "
    "Adresse. Cookie neu holen und mit derselben Liste noch einmal starten; schon "
    "Eingeworfenes wird uebersprungen"
)


class _KeineWeiterleitung(urllib.request.HTTPRedirectHandler):
    """
    Folgt keiner Weiterleitung. urllib kopierte sonst die Kopfzeilen, auch das
    Cookie, auf die neue Adresse, selbst zu einem anderen Host oder ueber http.
    """

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(
            req.full_url,
            code,
            f"Weiterleitung nach {urlsplit(newurl).netloc or newurl}, nicht gefolgt: "
            "--adresse auf die Adresse setzen, die direkt antwortet",
            headers,
            None,
        )


def _frontend_statt_bff(adresse: str, pfad: str) -> str:
    """Meldung, wenn --adresse HTML statt JSON liefert, meist die Frontend-Adresse."""
    host = urlsplit(adresse).hostname or ""
    if host.startswith("bff."):
        return f"Antwort von {pfad} ist HTML statt JSON: stimmt --adresse (BFF)?"
    meldung = (
        f"Antwort von {pfad} ist HTML statt JSON: --adresse zeigt offenbar aufs "
        "Frontend, das Skript braucht das BFF"
    )
    if host in ("localhost", "127.0.0.1"):
        meldung += " (im Dev-Stack http://localhost:5054)"
    elif host:
        meldung += f" (vermutlich https://bff.{host})"
    return meldung


class BffFangkorb:
    """
    Der Fangkorb ueber das BFF, angemeldet mit der Sitzung eines Browsers oder, im
    Dev-Stack, wie im Login-Formular. Das Cookie bleibt im Speicher dieses Prozesses
    und wird nie ausgegeben.
    """

    def __init__(self, adresse: str, timeout: float = 30):
        self.adresse = adresse.rstrip("/")
        self.timeout = timeout
        self._cookie: Optional[str] = None
        self._oeffner = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
            _KeineWeiterleitung(),
        )

    def _kopfzeilen(self) -> Dict[str, str]:
        kopf = {"Content-Type": "application/json", "Accept": "application/json"}
        if self._cookie:
            kopf["Cookie"] = self._cookie
        return kopf

    def _anfrage(self, methode: str, pfad: str, daten: Optional[Dict] = None) -> Dict:
        anfrage = urllib.request.Request(
            f"{self.adresse}{pfad}",
            data=json.dumps(daten).encode("utf-8") if daten is not None else None,
            headers=self._kopfzeilen(),
            method=methode,
        )
        try:
            with self._oeffner.open(anfrage, timeout=self.timeout) as antwort:
                art = antwort.headers.get_content_type()
                text = antwort.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as fehler:
            if fehler.code == 401:
                raise ApiFehler(401, NICHT_ANGEMELDET) from None
            text, kennung = _fehlertext(fehler)
            raise ApiFehler(fehler.code, text, kennung) from None
        except (urllib.error.URLError, OSError) as fehler:
            raise ApiFehler(
                None, f"{self.adresse} nicht erreichbar: {fehler}"
            ) from None
        # Das Frontend liefert fuer jeden unbekannten Pfad seine Seite mit 200 aus,
        # auch fuer /api/...; den Inhalt nie ausgeben.
        if text.strip() and (art == "text/html" or text.lstrip().startswith("<")):
            raise ApiFehler(None, _frontend_statt_bff(self.adresse, pfad))
        try:
            antwort = json.loads(text) if text else {}
        except ValueError:
            raise ApiFehler(
                None, f"Antwort von {pfad} ist kein JSON (stimmt --adresse?)"
            ) from None
        if not isinstance(antwort, dict):
            raise ApiFehler(None, f"Antwort von {pfad} unerwartet (stimmt --adresse?)")
        return antwort

    def _feld(self, antwort: Dict, name: str, pfad: str):
        if name not in antwort:
            raise ApiFehler(None, f"Antwort von {pfad} ohne {name} (stimmt --adresse?)")
        return antwort[name]

    def sitzung_nutzen(self, cookie: str) -> None:
        """
        Die Sitzung eines Browsers: der Wert von ``GutGesagtAuthCookie`` oder eine
        ganze Cookie-Zeile (``name=wert; …``, auch mit ``Cookie:`` davor). Das BFF
        prueft weder Antiforgery-Token noch Origin (CORS gilt nur im Browser); das
        Cookie allein reicht.
        """
        cookie = cookie.strip()
        if cookie.lower().startswith("cookie:"):
            cookie = cookie[len("cookie:") :].strip()
        if not cookie:
            raise ApiFehler(None, "Die Sitzung ist leer")
        if any(ord(z) < 32 for z in cookie):
            raise ApiFehler(
                None, "Die Sitzung enthaelt Zeilenumbrueche oder Steuerzeichen"
            )
        if not cookie.isascii():
            raise ApiFehler(
                None,
                "Die Sitzung enthaelt Zeichen ausserhalb von ASCII (etwa „…“): "
                "Wert vollstaendig kopiert?",
            )
        if "=" not in cookie.split(";")[0]:
            cookie = f"{SITZUNGS_COOKIE}={cookie}"
        self._cookie = cookie

    def anmelden(self, email: str, passwort: str) -> None:
        """Direktanmeldung mit Mail und Passwort; nur im Dev-Stack eingeschaltet."""
        try:
            self._anfrage(
                "POST",
                "/api/auth/login/managed",
                {"email": email, "password": passwort},
            )
        except ApiFehler as fehler:
            if fehler.status == 401:
                raise ApiFehler(401, "E-Mail oder Passwort falsch") from None
            if fehler.status == 404:
                raise ApiFehler(
                    404,
                    "Direktanmeldung ist auf dieser Instanz aus (Test und Produktion: "
                    "Sitzungs-Cookie in GUTGESAGT_SITZUNG oder --sitzung-datei) oder "
                    "--adresse zeigt nicht auf Gut gesagt",
                ) from None
            raise

    def wer(self) -> Dict:
        """
        Wer angemeldet ist (``/api/user-info`` des BFF). Das BFF antwortet auch ohne
        gueltige Sitzung mit 200 und ``isAuthenticated: false`` (docs/ARCHITECTURE.md).
        """
        antwort = self._anfrage("GET", "/api/user-info")
        if antwort.get("isAuthenticated") is not True:
            raise ApiFehler(401, NICHT_ANGEMELDET)
        return antwort

    def gleiche_einwuerfe(self, link: str) -> List[Dict]:
        pfad = "/api/v1/rawinput/gleicherLink"
        return self._feld(self._anfrage("POST", pfad, {"url": link}), "results", pfad)

    def einwerfen(self, link: str, hinweis: Optional[str]) -> str:
        daten = {
            "url": link,
            "source_channel": "import",
            "cc0_wortlaut": CC0_WORTLAUT,
        }
        if hinweis:
            daten["content"] = hinweis
        pfad = "/api/v1/rawinput/addRawInput"
        try:
            antwort = self._anfrage("POST", pfad, daten)
        except ApiFehler as fehler:
            if fehler.status == 403 and (
                ART9_EINWILLIGUNG_FEHLT in str(fehler)
                or NUTZUNGSBEDINGUNGEN_FEHLEN in str(fehler)
            ):
                raise ApiFehler(
                    403,
                    "Das Konto hat den Nutzungsbedingungen noch nicht zugestimmt oder "
                    "noch nicht in die Art.-9-Einwilligung eingewilligt: "
                    "einmal in der App anmelden und unter /einwilligung einwilligen "
                    "(docs/ART9_EINWILLIGUNG.md)",
                ) from None
            raise
        return self._feld(antwort, "id", pfad)


def _fehlertext(fehler: "urllib.error.HTTPError") -> Tuple[str, Optional[str]]:
    """
    Die ``detail``-Meldung der API, sonst der HTTP-Grund, und die Kennung aus
    ``error``. Nie den ganzen Body.
    """
    try:
        antwort = json.loads(fehler.read().decode("utf-8"))
    except (ValueError, OSError):
        antwort = None
    if not isinstance(antwort, dict):
        antwort = {}
    detail = antwort.get("detail")
    if isinstance(detail, list):  # Validierungsfehler von FastAPI
        detail = "; ".join(
            str(d.get("msg", d) if isinstance(d, dict) else d) for d in detail
        )
    return str(detail or fehler.reason), antwort.get("error")


def _ausgeben(bericht: Bericht, fehler: List[Fehler], trockenlauf: bool) -> None:
    ausgabe = (
        [(f.nummer, f"Fehler: {f.grund}") for f in fehler]
        + [
            (
                z.nummer,
                (
                    f"wuerde eingeworfen: {z.link}"
                    if trockenlauf
                    else f"eingeworfen als {einwurf_id}: {z.link}"
                ),
            )
            for z, einwurf_id in bericht.angelegt
        ]
        + [
            (z.nummer, f"uebersprungen, {grund}: {z.link}")
            for z, grund in bericht.uebersprungen
        ]
        + [
            (z.nummer, f"Fehler: {grund}: {z.link}")
            for z, grund in bericht.fehlgeschlagen
        ]
    )
    for nummer, text in sorted(ausgabe):
        print(f"Zeile {nummer}: {text}")
    print(
        f"{'Trockenlauf, ' if trockenlauf else ''}"
        f"{'wuerden eingeworfen' if trockenlauf else 'eingeworfen'}: {len(bericht.angelegt)}, "
        f"uebersprungen: {len(bericht.uebersprungen)}, "
        f"Fehler: {len(fehler) + len(bericht.fehlgeschlagen)}"
    )


# Hosts, zu denen das Passwort auch ohne TLS gehen darf: nur dieser Rechner.
_LOKALE_HOSTS = ("localhost", "127.0.0.1", "::1")


def _adresse_pruefen(adresse: str) -> Optional[str]:
    """Warum die Adresse nicht taugt, oder None. Passwort und Sitzung gehen nie im Klartext ins Netz."""
    teile = urlsplit(adresse)
    if teile.scheme not in ("http", "https") or not teile.hostname:
        return f"--adresse {adresse} ist keine http(s)-Adresse"
    if teile.scheme == "http" and teile.hostname not in _LOKALE_HOSTS:
        return f"--adresse {adresse}: ausser fuer localhost nur https, sonst gingen Passwort oder Sitzung unverschluesselt"
    return None


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Einwuerfe aus einer CSV- oder Markdown-Liste in den Fangkorb legen. "
        "Nur eigene Hinweise eintragen, keine kopierten Texte aus Chats und keine Namen: "
        "Sie stehen wie im Formular unter CC0.",
    )
    parser.add_argument("liste", type=Path, help="CSV (Spalten link, hinweis) oder .md")
    parser.add_argument(
        "--email",
        help="nur lokaler Dev-Stack: Direktanmeldung mit Mail und Passwort",
    )
    parser.add_argument(
        "--sitzung-datei",
        type=Path,
        help="Datei mit dem Sitzungs-Cookie des Browsers (sonst GUTGESAGT_SITZUNG)",
    )
    parser.add_argument(
        "--adresse",
        default="http://localhost:5054",
        help="Adresse des BFF, nicht des Frontends, etwa "
        "https://bff.gutgesagt.netzbegruenung.de (Standard: %(default)s)",
    )
    parser.add_argument(
        "--trockenlauf",
        action="store_true",
        help="nur zeigen, was eingeworfen wuerde; legt nichts an",
    )
    args = parser.parse_args(argv)

    sitzung = os.environ.get("GUTGESAGT_SITZUNG")
    if args.sitzung_datei:
        try:
            sitzung = args.sitzung_datei.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as e:
            # Ohne den Pfad: Steht dort versehentlich das Cookie selbst, kaeme es heraus.
            grund = getattr(e, "strerror", None) or "kein UTF-8"
            print(f"--sitzung-datei nicht lesbar: {grund}", file=sys.stderr)
            return 2
    if args.email and sitzung:
        parser.error("entweder --email oder eine Sitzung, nicht beides")
    if not (args.email or sitzung):
        parser.error(
            "auch der Trockenlauf braucht eine Anmeldung: GUTGESAGT_SITZUNG oder "
            "--sitzung-datei, lokal --email"
        )
    unpassend = _adresse_pruefen(args.adresse)
    if unpassend:
        print(f"Abgebrochen: {unpassend}", file=sys.stderr)
        return 2

    try:
        zeilen, fehler = liste_lesen(args.liste)
    except (OSError, UnicodeDecodeError, ListeUnlesbar) as e:
        print(f"Liste nicht lesbar: {e}", file=sys.stderr)
        return 2

    fangkorb = BffFangkorb(args.adresse)
    try:
        if sitzung:
            fangkorb.sitzung_nutzen(sitzung)
        else:
            passwort = os.environ.get("GUTGESAGT_PASSWORT") or getpass.getpass(
                f"Passwort fuer {args.email}: "
            )
            fangkorb.anmelden(args.email, passwort)
        wer = fangkorb.wer()
        print(f"Angemeldet als {wer.get('userName') or wer.get('userId')}")
        bericht = importieren(zeilen, fangkorb, trockenlauf=args.trockenlauf)
    except ApiFehler as e:
        print(f"Abgebrochen: {e}", file=sys.stderr)
        return 2

    _ausgeben(bericht, fehler, args.trockenlauf)
    if bericht.abbruch:
        zeile, grund = bericht.abbruch
        print(f"Abgebrochen bei Zeile {zeile.nummer}: {grund}", file=sys.stderr)
        return 2
    return 1 if fehler or bericht.fehlgeschlagen else 0


if __name__ == "__main__":
    sys.exit(main())
