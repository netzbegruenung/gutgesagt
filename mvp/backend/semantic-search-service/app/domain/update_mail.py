"""
Update-Mail (GLOSSARY.md "Update-Mail"; Jura-Akte 09.12.2026): hoechstens einmal im
Monat eine Mail mit Neuigkeiten zu Gut gesagt an Konten, die dazu eigens eingewilligt
haben.

Rechtsgrundlage ist eine eigene, ausdrueckliche Einwilligung (Art. 6 Abs. 1 lit. a,
Art. 9 Abs. 2 lit. a DSGVO): Auf der Liste einer politisch ausgerichteten Plattform zu
stehen, kann eine politische Meinung zeigen. Das Haekchen steht allein, nichts ist
vorbelegt, es haengt an keiner anderen Einwilligung. Gefragt wird nur in der App, nie
per Rundmail.

Hier steht, was ohne Datenbank, Realm und SMTP feststeht: der Wortlaut mit Kennung, die
Grenzen, das Abmelde-Token und wie aus Betreff und Markdown die Mail wird. Die Mail hat
keinen Oeffnungs- oder Klick-Zaehler und keine Kennung je Person in den Links; die
einzige Ausnahme ist der Abmeldelink, und der traegt nur ein signiertes Token ohne
Kennung im Klartext. Bilder sind eingebettet (cid), nichts wird nachgeladen.

Dienst-Infos (geaenderte Nutzungsbedingungen, Sicherheitsvorfall) sind ein eigener
Mailtyp ohne Update-Teil und laufen nie ueber diesen Weg.
"""

import base64
import hashlib
import hmac
import html
import re
from dataclasses import dataclass
from typing import Dict, FrozenSet, Iterable, List, Mapping, Optional, Tuple

from core.fehler import Validierungsfehler

# Der Wortlaut traegt eine Kennung wie die anderen Einwilligungen
# (domain/punkte_einwilligung.py): Wer ihn aendert, legt eine neue Kennung an und laesst
# die alte stehen. Es gilt eine Einwilligung nur zu einem geltenden Wortlaut.
AKTUELLER_WORTLAUT = "update-mail-2026-12-09"

# Wortlaut nach Jura (09.12.2026, F1: „alle vier Wochen“ statt „einmal im Monat“, passend zum
# Mindestabstand von 28 Tagen); die Kennung blieb, weil noch niemand eingewilligt hatte.
WORTLAUTE: Dict[str, str] = {
    "update-mail-2026-12-09": (
        "Ich möchte höchstens alle vier Wochen eine Mail mit Neuigkeiten zu Gut gesagt "
        "bekommen. Ich kann das jederzeit im Profilmenü unter „Datenschutz-Einstellungen“ "
        "oder über den Link in jeder Mail abbestellen."
    ),
}

GELTENDE_WORTLAUTE: FrozenSet[str] = frozenset({"update-mail-2026-12-09"})

# Zwischen zwei Versaenden liegen mindestens so viele Tage ("hoechstens einmal im
# Monat"); der Server erzwingt es (repositories/update_mail_repository.py).
MINDESTABSTAND_TAGE = 28
# Ein Versand, der so lange ohne Abschluss "laeuft" (Neustart mitten im Versand), gilt als
# abgebrochen: Er sperrt nur mit schon gezaehlten Mails und heisst auf der Admin-Seite so.
ABBRUCH_STUNDEN = 24
# Nach so vielen Mails schreibt der Versand den Zwischenstand, damit ein Abbruch zaehlt.
ZWISCHENSTAND_ALLE = 25

# Nach dem Widerruf bleibt der Nachweis so lange (Jura 09.12.2026: Vorschlag), dann
# loescht ihn der Fristenlauf (services/loeschfristen_service.py).
NACHWEIS_JAHRE = 3

# Wie die Antwort zustande kam; steht im Nachweis.
WEG_APP = "app"
WEG_LINK = "link"

ABSENDER_NAME = "Netzbegrünung e.V. / Gut gesagt"
# Der Betreff ist als Update erkennbar (Jura-Bedingung 6): Fehlt die Vorsilbe, setzt der
# Server sie davor.
BETREFF_VORSILBE = "Gut gesagt-Update: "
TEST_VORSILBE = "[Test] "
FUSS_GRUND = "Du bekommst diese Mail, weil du in Gut gesagt Neuigkeiten per Mail eingeschaltet hast."

BETREFF_MAX = 120
TEXT_MAX = 20_000
BILDER_MAX = 3
# Drei Bilder samt base64 bleiben unter 1 MB je Anfrage (Standardgrenze von nginx).
BILD_BYTES_MAX = 200_000
ALT_MAX = 200

# Abmelde-Token: Version, Punkt, HMAC-SHA256 ueber die Kennung (base64url ohne "=").
# Die Kennung steht nicht im Token; der Server findet sie, indem er das Token fuer jede
# Kennung mit Einwilligung nachrechnet (kennung_zum_token). Ein Token laesst sich ohne
# das Geheimnis weder falschen noch einer Kennung zuordnen.
TOKEN_VERSION = "v1"
_TOKEN_ZWECK = b"gutgesagt-update-mail-abbestellen\x00"
_TOKEN_MUSTER = re.compile(r"^v1\.[A-Za-z0-9_-]{43}$")
GEHEIMNIS_MIN = 32

# Pfade unter der App-Adresse (settings.app_url).
ABBESTELLEN_SEITE = "update-mail/abbestellen"
ABBESTELLEN_API = "api/v1/update-mail/abbestellen"


class UngueltigerInhalt(Validierungsfehler):
    """Betreff, Text oder Bilder passen nicht; der Text sagt dem Admin, was."""


class UnbekannterWortlaut(ValueError):
    """Die Kennung gehoert zu keinem bekannten Wortlaut."""


@dataclass(frozen=True)
class Bild:
    """Ein Bild, im Text als ``![Beschreibung](bild1)`` eingebunden."""

    name: str
    mime: str
    daten: bytes


@dataclass(frozen=True)
class Inhalt:
    betreff: str
    text: str
    bilder: Tuple[Bild, ...] = ()


@dataclass(frozen=True)
class Fuss:
    """Was im Fuss jeder Update-Mail steht; Anschrift aus der Konfiguration."""

    anschrift: Tuple[str, ...]
    app_url: str


@dataclass(frozen=True)
class Gerendert:
    betreff: str
    text: str
    html: str
    # Nur die Bilder, die der Text einbindet, in seiner Reihenfolge
    bilder: Tuple[Bild, ...]


# ---------------------------------------------------------------------------
# Abmelde-Token


def abmelde_token(kennung: str, geheimnis: str) -> str:
    roh = hmac.new(
        geheimnis.encode("utf-8"), _TOKEN_ZWECK + kennung.encode("utf-8"), "sha256"
    ).digest()
    return f"{TOKEN_VERSION}." + base64.urlsafe_b64encode(roh).decode().rstrip("=")


def token_form_gueltig(token: Optional[str]) -> bool:
    return bool(token) and _TOKEN_MUSTER.match(token or "") is not None


def kennung_zum_token(
    token: str, kennungen: Iterable[str], geheimnis: str
) -> Optional[str]:
    """Die Kennung, zu der das Token passt, oder None."""
    if not token_form_gueltig(token):
        return None
    for kennung in kennungen:
        if hmac.compare_digest(abmelde_token(kennung, geheimnis), token):
            return kennung
    return None


def abbestellen_link(app_url: str, token: Optional[str]) -> str:
    """Der Link im Text: Das Token steht hinter "#" und geht so in kein Zugriffsprotokoll."""
    basis = f"{app_url.rstrip('/')}/{ABBESTELLEN_SEITE}"
    return f"{basis}#t={token}" if token else basis


def abbestellen_kopf(app_url: str, token: str) -> List[Tuple[str, str]]:
    """List-Unsubscribe mit One-Click (RFC 8058): der Mailanbieter schickt ein POST."""
    return [
        ("List-Unsubscribe", f"<{app_url.rstrip('/')}/{ABBESTELLEN_API}?t={token}>"),
        ("List-Unsubscribe-Post", "List-Unsubscribe=One-Click"),
    ]


def geheimnis_gueltig(geheimnis: Optional[str]) -> bool:
    return bool(geheimnis) and len(geheimnis or "") >= GEHEIMNIS_MIN


# ---------------------------------------------------------------------------
# Inhalt pruefen


_PNG = b"\x89PNG\r\n\x1a\n"
_JPEG = b"\xff\xd8\xff"
_BILDNAME = re.compile(r"^bild[1-9]$")


def bild_art(daten: bytes) -> Optional[str]:
    """Der MIME-Typ nach den ersten Bytes, nur PNG und JPEG; sonst None."""
    if daten.startswith(_PNG):
        return "image/png"
    if daten.startswith(_JPEG):
        return "image/jpeg"
    return None


def betreff_mit_vorsilbe(betreff: str) -> str:
    betreff = " ".join(betreff.split())
    if betreff.lower().startswith(BETREFF_VORSILBE.strip().lower()):
        return betreff
    return BETREFF_VORSILBE + betreff


def pruefen(inhalt: Inhalt) -> None:
    """Wirft UngueltigerInhalt mit einem Satz fuer den Admin."""
    betreff = " ".join(inhalt.betreff.split())
    if not betreff:
        raise UngueltigerInhalt("Bitte gib einen Betreff an.")
    if len(betreff_mit_vorsilbe(betreff)) > BETREFF_MAX:
        raise UngueltigerInhalt(f"Der Betreff ist zu lang (höchstens {BETREFF_MAX}).")
    if not inhalt.text.strip():
        raise UngueltigerInhalt("Bitte schreib einen Text.")
    if len(inhalt.text) > TEXT_MAX:
        raise UngueltigerInhalt(f"Der Text ist zu lang (höchstens {TEXT_MAX} Zeichen).")
    if len(inhalt.bilder) > BILDER_MAX:
        raise UngueltigerInhalt(f"Höchstens {BILDER_MAX} Bilder.")
    namen = set()
    for bild in inhalt.bilder:
        if not _BILDNAME.match(bild.name) or bild.name in namen:
            raise UngueltigerInhalt("Bilder heißen bild1, bild2, bild3.")
        namen.add(bild.name)
        if len(bild.daten) > BILD_BYTES_MAX:
            raise UngueltigerInhalt(f"{bild.name} ist größer als 200 KB.")
        if bild_art(bild.daten) is None or bild.mime != bild_art(bild.daten):
            raise UngueltigerInhalt(f"{bild.name} ist kein PNG oder JPEG.")
    # Der Text bindet nur Bilder ein, die es gibt, und jedes mit Beschreibung.
    for alt, name in _BILD_IM_TEXT.findall(inhalt.text):
        if name not in namen:
            raise UngueltigerInhalt(f"{name} ist nicht angehängt.")
        if not alt.strip():
            raise UngueltigerInhalt(
                f"{name} braucht eine Beschreibung: ![Was zu sehen ist]({name})."
            )
        if len(alt) > ALT_MAX:
            raise UngueltigerInhalt(f"Die Beschreibung von {name} ist zu lang.")
    for ziel in _LINK_ZIEL.findall(inhalt.text):
        if not ziel.startswith("https://"):
            raise UngueltigerInhalt(f"Links nur mit https://, nicht: {ziel[:60]}")


# ---------------------------------------------------------------------------
# Markdown, eine kleine Teilmenge: Absaetze, ## Ueberschriften, Listen mit "- ",
# **fett**, *kursiv*, [Text](https://…) und ![Beschreibung](bildN). Alles andere bleibt
# Text. Erst wird alles escaped, dann ersetzt: Aus dem Text wird nie HTML.

_BILD_IM_TEXT = re.compile(r"!\[([^\]]*)\]\((bild[1-9])\)")
_LINK = re.compile(r"(?<!!)\[([^\]]+)\]\((https://[^\s)]+)\)")
_LINK_ZIEL = re.compile(r"(?<!!)\[[^\]]+\]\(([^\s)]+)\)")
_FETT = re.compile(r"\*\*(.+?)\*\*")
_KURSIV = re.compile(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])")

FARBE_TEXT = "#1d1d1b"
FARBE_LEISE = "#4a4a48"
FARBE_LINK = "#005538"


def _inline_html(zeile: str, cids: Mapping[str, str]) -> str:
    text = html.escape(zeile, quote=True)

    def bild(treffer: "re.Match[str]") -> str:
        alt, name = treffer.group(1), treffer.group(2)
        quelle = cids.get(name)
        if quelle is None:
            return alt
        return (
            f'<img src="{quelle}" alt="{alt}" width="568" '
            'style="display:block;max-width:100%;height:auto;border:0;margin:8px 0;">'
        )

    text = _BILD_IM_TEXT.sub(bild, text)
    text = _LINK.sub(
        lambda t: (
            f'<a href="{t.group(2)}" style="color:{FARBE_LINK};'
            f'text-decoration:underline;">{t.group(1)}</a>'
        ),
        text,
    )
    text = _FETT.sub(r"<strong>\1</strong>", text)
    text = _KURSIV.sub(r"<em>\1</em>", text)
    return text


def _inline_text(zeile: str) -> str:
    text = _BILD_IM_TEXT.sub(lambda t: f"[Bild: {t.group(1)}]", zeile)
    text = _LINK.sub(lambda t: f"{t.group(1)} ({t.group(2)})", text)
    text = _FETT.sub(r"\1", text)
    return _KURSIV.sub(r"\1", text)


def _bloecke(text: str) -> List[List[str]]:
    bloecke: List[List[str]] = []
    aktuell: List[str] = []
    for zeile in text.replace("\r\n", "\n").split("\n"):
        if zeile.strip():
            aktuell.append(zeile.rstrip())
        elif aktuell:
            bloecke.append(aktuell)
            aktuell = []
    if aktuell:
        bloecke.append(aktuell)
    return bloecke


_UEBERSCHRIFT = re.compile(r"^(#{1,3})\s+(.*)$")
_PUNKT = re.compile(r"^\s*[-*]\s+(.*)$")


def markdown_html(text: str, cids: Mapping[str, str]) -> str:
    teile: List[str] = []
    for block in _bloecke(text):
        kopf = _UEBERSCHRIFT.match(block[0])
        if len(block) == 1 and kopf:
            # "#" und "##" werden h2: h1 ist der Betreff ueber dem Text.
            ebene = 3 if len(kopf.group(1)) == 3 else 2
            groesse = "17px" if ebene == 3 else "19px"
            teile.append(
                f'<h{ebene} style="font-size:{groesse};margin:24px 0 8px;">'
                f"{_inline_html(kopf.group(2), cids)}</h{ebene}>"
            )
        elif all(_PUNKT.match(z) for z in block):
            punkte = "".join(
                f'<li style="margin:0 0 4px;">'
                f"{_inline_html(_PUNKT.match(z).group(1), cids)}</li>"  # type: ignore[union-attr]
                for z in block
            )
            teile.append(
                f'<ul style="margin:0 0 16px;padding-left:20px;">{punkte}</ul>'
            )
        else:
            zeilen = "<br>".join(_inline_html(z, cids) for z in block)
            teile.append(f'<p style="margin:0 0 16px;">{zeilen}</p>')
    return "\n".join(teile)


def markdown_text(text: str) -> str:
    teile: List[str] = []
    for block in _bloecke(text):
        kopf = _UEBERSCHRIFT.match(block[0])
        if len(block) == 1 and kopf:
            teile.append(_inline_text(kopf.group(2)))
        elif all(_PUNKT.match(z) for z in block):
            teile.append(
                "\n".join(f"- {_inline_text(_PUNKT.match(z).group(1))}" for z in block)  # type: ignore[union-attr]
            )
        else:
            teile.append("\n".join(_inline_text(z) for z in block))
    return "\n\n".join(teile)


def eingebundene_bilder(inhalt: Inhalt) -> Tuple[Bild, ...]:
    """Die Bilder, die der Text einbindet, ohne Doppelte, in seiner Reihenfolge."""
    nach_name = {b.name: b for b in inhalt.bilder}
    gesehen: List[str] = []
    for _, name in _BILD_IM_TEXT.findall(inhalt.text):
        if name in nach_name and name not in gesehen:
            gesehen.append(name)
    return tuple(nach_name[n] for n in gesehen)


def rendern(
    inhalt: Inhalt,
    fuss: Fuss,
    token: Optional[str],
    *,
    bildquellen: Optional[Mapping[str, str]] = None,
    test: bool = False,
) -> Gerendert:
    """
    Betreff, Text und HTML einer Update-Mail. ``bildquellen``: name -> src (Vorschau:
    data-URL); ohne Angabe ``cid:<name>`` fuer eingebettete Bilder. ``token`` None:
    Vorschau, der Abmeldelink zeigt nur auf die Seite.
    """
    pruefen(inhalt)
    betreff = betreff_mit_vorsilbe(inhalt.betreff)
    if test:
        betreff = TEST_VORSILBE + betreff
    bilder = eingebundene_bilder(inhalt)
    quellen = (
        dict(bildquellen)
        if bildquellen is not None
        else {b.name: f"cid:{b.name}" for b in bilder}
    )
    app = fuss.app_url.rstrip("/")
    abbestellen = abbestellen_link(app, token)
    titel = html.escape(betreff_ohne_vorsilbe(betreff))
    anschrift_html = "<br>".join(html.escape(z) for z in fuss.anschrift)
    rumpf = markdown_html(inhalt.text, quellen)
    html_mail = (
        "<!DOCTYPE html>\n"
        '<html lang="de"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f"<title>{html.escape(betreff)}</title></head>\n"
        '<body style="margin:0;padding:0;background:#f3f2ee;">\n'
        '<div role="article" aria-roledescription="E-Mail" lang="de" '
        f'style="max-width:600px;margin:0 auto;padding:24px 16px;background:#ffffff;'
        f"font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;"
        f'color:{FARBE_TEXT};">\n'
        f'<h1 style="font-size:22px;line-height:1.3;margin:0 0 16px;">{titel}</h1>\n'
        f"{rumpf}\n"
        '<hr style="border:0;border-top:1px solid #d6d4cc;margin:24px 0 16px;">\n'
        f'<div style="font-size:14px;color:{FARBE_LEISE};">\n'
        f'<p style="margin:0 0 12px;">{html.escape(FUSS_GRUND)} '
        f'<a href="{html.escape(abbestellen)}" style="color:{FARBE_LINK};'
        'text-decoration:underline;">Abbestellen</a> geht mit einem Klick, ohne Anmeldung.</p>\n'
        f'<p style="margin:0 0 12px;">{anschrift_html}</p>\n'
        f'<p style="margin:0;"><a href="{app}/impressum" style="color:{FARBE_LINK};'
        'text-decoration:underline;">Impressum</a> · '
        f'<a href="{app}/datenschutz" style="color:{FARBE_LINK};'
        'text-decoration:underline;">Datenschutzerklärung</a></p>\n'
        "</div>\n</div>\n</body></html>\n"
    )
    text_mail = (
        f"{betreff_ohne_vorsilbe(betreff)}\n\n"
        f"{markdown_text(inhalt.text)}\n\n"
        "-- \n"
        f"{FUSS_GRUND}\n"
        f"Abbestellen mit einem Klick, ohne Anmeldung: {abbestellen}\n\n"
        + "\n".join(fuss.anschrift)
        + f"\n\nImpressum: {app}/impressum\n"
        f"Datenschutzerklärung: {app}/datenschutz\n"
    )
    return Gerendert(betreff=betreff, text=text_mail, html=html_mail, bilder=bilder)


def betreff_ohne_vorsilbe(betreff: str) -> str:
    rest = betreff
    if rest.startswith(TEST_VORSILBE):
        rest = rest[len(TEST_VORSILBE) :]
    if rest.lower().startswith(BETREFF_VORSILBE.lower()):
        rest = rest[len(BETREFF_VORSILBE) :]
    return rest


def anschrift_zeilen(wert: Optional[str]) -> Tuple[str, ...]:
    """``SEMANTIC_SEARCH_UPDATE_MAIL_ANSCHRIFT``: Zeilen durch "|" getrennt."""
    if not wert:
        return ()
    return tuple(z.strip() for z in wert.split("|") if z.strip())
