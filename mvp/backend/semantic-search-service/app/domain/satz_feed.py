"""
Satz-Feed: Saetze aus dem Fangkorb ohne Namen auf der Startseite (GLOSSARY.md "Satz-Feed").

Rechtlicher Rahmen (Jura-Akte 08.12.2026 "Satz-Feed ohne Haekchen"): Kein Satz erscheint,
ohne dass seine Autorin ihn selbst mit dem Knopf "Ja, ohne Namen auf die Startseite"
freigegeben hat. Die Freigabe ist eine Einwilligung je Satz (Art. 9 Abs. 2 lit. a DSGVO);
ueber dem Knopf steht der Erklaerungstext (``STARTSEITE_ERKLAERUNGEN``), am Satz stehen
Nutzerkennung, Zeitpunkt und die Kennung dieses Texts. Aendert die Autorin den Satz,
erlischt die Freigabe (``EinwurfRepository._satz_upsert``). Bestand erscheint nie von
selbst.

Weiter gilt (Bedingungen der Akte vom 07.12.2026):
- oeffentlich nur Satz, Themen, Netzwerk als Wort und grobes Alter; keine Namen, Kennungen
  von Personen, Links, Bild-Links und kein Text aus dem Einwurf;
- hoechstens ein Satz je Einwurf (der zuerst freigegebene);
- eine Wartezeit vor dem Erscheinen (Admin-Einstellung ``satz_feed_wartezeit_stunden``),
  in der Admins alle freigegebenen Saetze sehen und herausnehmen koennen, und ein Filter, der Saetze mit @, Links, Mail-Adressen
  oder langen Ziffernfolgen nie zeigt (``satz_zeigbar``); Namen erkennt kein Filter
  sicher, dafuer sind Wartezeit, "Melden" und Admins da;
- gemeldete Saetze verschwinden, bis eine Meldung abgewiesen ist; ein Admin nimmt einen
  Satz mit "Aus dem Feed nehmen" dauerhaft heraus;
- ein Satz steht hoechstens ``ANZEIGE_TAGE`` Tage auf der Startseite.

Die Auswahl hier ist rein (ohne Datenbank), damit die Tests jede Regel einzeln pruefen.
"""

import re
from dataclasses import dataclass
from enum import Enum
from datetime import datetime, timedelta, timezone
from typing import Annotated, Dict, Iterable, List, Optional, Sequence, Set
from urllib.parse import urlsplit

from pydantic import AfterValidator

# Kennungen des Erklaerungstexts ueber dem Knopf. Ein geaenderter Text bekommt eine neue
# Kennung; alte bleiben stehen, damit gespeicherte Kennungen lesbar bleiben. Der Wortlaut
# steht hier als Beleg und gleich im Frontend (shared/satz-feed-texte.ts); ein Test
# vergleicht beide nicht, der Review tut es.
STARTSEITE_ERKLAERUNGEN: Dict[str, str] = {
    "startseite-satz-2026-12-08": (
        "Ich willige ein, dass dieser Satz ohne meinen Namen für alle sichtbar auf der "
        "Startseite steht, auch für Suchmaschinen. Angemeldete sehen ihn im Fangkorb weiter "
        "mit meinem Namen. Ich kann ihn jederzeit mit ‚Von der Startseite nehmen‘ "
        "herunternehmen; was bis dahin kopiert oder gefunden wurde, holt das nicht zurück."
    ),
}

# Laenge der Spalte in PostgreSQL (raw_input_drafts.startseite_wortlaut)
STARTSEITE_WORTLAUT_MAX = 64

# Content-Typ einer Meldung zu einem Satz im Feed (content_reports.content_type); die
# content_id ist dann die ID des Satzes.
MELDE_TYP = "feed_satz"

# So viele Saetze zeigt die Startseite hoechstens.
FEED_MAX = 6

# So viele Tage steht ein Satz hoechstens auf der Startseite (DSE "Einwuerfe in den
# Fangkorb": "Die Startseite zeigt einen Satz hoechstens sieben Tage"), gezaehlt ab dem
# Erscheinen nach der Wartezeit.
ANZEIGE_TAGE = 7

# Standard der Wartezeit vor dem Erscheinen, in Stunden (Admin-Einstellung). Kuerzer als
# WARTEZEIT_MIN_STUNDEN lehnt der Server ab: Moderation vor dem Erscheinen ist Bedingung
# (Jura, Diff-Pruefung 08.12.2026).
WARTEZEIT_STANDARD_STUNDEN = 24
WARTEZEIT_MIN_STUNDEN = 24
WARTEZEIT_MAX_STUNDEN = 720

# Was ein Satz nicht enthalten darf, um zu erscheinen: @ (Handles, Adressen, auch "(at)"), Links und
# Domains, lange Ziffernfolgen (Telefon). Grob mit Absicht: Ein Satz,
# der hier haengen bleibt, steht weiter im Fangkorb, nur nicht oeffentlich.
_NICHT_ZEIGBAR = re.compile(
    r"[@＠﹫]|\((?:at|ät)\)|\[(?:at|ät)\]"
    r"|https?://|www\."
    r"|\b[\w-]+\.(?:de|com|org|net|eu|info|io|app|social|at|ch)\b"
    # Jede andere Domain mit kleingeschriebener Endung (bit.ly, t.me, linktr.ee,
    # spiegel.co.uk); "z.B." bleibt zeigbar, "Ende.Danach" auch
    r"|\b[\w-]+\.(?-i:[a-z]{2,})\b"
    # Ab acht Ziffern in Folge (Telefonnummern); "100 000" bleibt zeigbar
    r"|\d(?:[ /-]?\d){7,}",
    re.IGNORECASE,
)


def _bekannte_erklaerung(kennung: Optional[str]) -> Optional[str]:
    if kennung is not None and kennung not in STARTSEITE_ERKLAERUNGEN:
        raise ValueError(f"Unbekannter Erklaerungstext: {kennung}")
    return kennung


StartseiteWortlaut = Annotated[str, AfterValidator(_bekannte_erklaerung)]


_LINK = re.compile(r"https?://\S+", re.IGNORECASE)


def _normalisiert(text: Optional[str]) -> str:
    """Ohne Links, Satzzeichen und Gross-/Kleinschreibung, Leerraum zusammengefasst.
    Gleich im Frontend (shared/satz-feed-texte.ts, ``uebernimmtHinweis``)."""
    ohne_links = _LINK.sub(" ", text or "")
    return " ".join(re.sub(r"[\W_]+", " ", ohne_links).lower().split())


# Ab so vielen Woertern im Satz zaehlt auch ein Stueck aus dem Hinweis (oder er ihn enthaelt)
STUECK_MIN_WOERTER = 4


def uebernimmt_hinweis(satz: str, hinweis: Optional[str]) -> bool:
    """
    Ob der Satz den Hinweis des Einwurfs uebernimmt (Jura, Diff-Pruefung 08.12.2026, MUSS):
    normalisiert gleich, ihn enthaltend oder ein Stueck aus ihm, etwa der unveraenderte
    Vorschlag aus dem ersten Satz des Hinweises. Den Hinweis schreibt oft eine andere Person,
    und er gibt oft die Aussage Dritter wieder; die Einwilligung der Satz-Autorin deckt
    beides nicht. Solche Saetze erscheinen nie und lassen sich nicht freigeben.

    Enthalten und Stueck zaehlen erst ab STUECK_MIN_WOERTER Woertern im Satz (Jura,
    Freigabe zu ffebe2b2): Kuerzere eigene Saetze wie "Nein." stehen oft zufaellig im
    Hinweis, bei ihnen zaehlt nur "gleich dem Hinweis".
    """
    s, h = _normalisiert(satz), _normalisiert(hinweis)
    if not s or not h:
        return False
    if s == h:
        return True
    if len(s.split()) < STUECK_MIN_WOERTER:
        return False
    return f" {s} " in f" {h} " or f" {h} " in f" {s} "


def satz_zeigbar(satz: str) -> bool:
    """Ob der Satz den Filter fuer @, Links, Adressen und Ziffernfolgen besteht."""
    return not _NICHT_ZEIGBAR.search(satz or "")


# Netzwerk als Wort (wie shared/plattform.ts im Frontend, ohne Mastodon-Pfadregel:
# lieber "Web" als ein falsches Netzwerk). Der Link selbst verlaesst den Server nie.
_NETZWERKE = (
    ("Instagram", ("instagram.com",)),
    ("YouTube", ("youtube.com", "youtu.be")),
    ("TikTok", ("tiktok.com",)),
    ("Threads", ("threads.net", "threads.com")),
    ("X", ("x.com", "twitter.com")),
    ("Bluesky", ("bsky.app",)),
    (
        "Mastodon",
        (
            "mastodon.social",
            "mastodon.online",
            "mstdn.social",
            "chaos.social",
            "social.tchncs.de",
            "troet.cafe",
            "mastodon.green",
            "gruene.social",
        ),
    ),
    ("Facebook", ("facebook.com", "fb.com")),
)


def netzwerk(url: Optional[str]) -> Optional[str]:
    """Das Netzwerk eines Links als Wort; "Web" fuer andere Links, None ohne Link."""
    adresse = (url or "").strip()
    if not adresse:
        return None
    try:
        host = (urlsplit(adresse).hostname or "").lower()
    except ValueError:
        return "Web"
    for name, domains in _NETZWERKE:
        if any(host == d or host.endswith("." + d) for d in domains):
            return name
    return "Web"


class Freigabe(str, Enum):
    """Ergebnis von "Ja, ohne Namen auf die Startseite" (EinwurfRepository.startseite_freigeben)."""

    FREIGEGEBEN = "freigegeben"
    # Die Person hat zu diesem Einwurf keinen Satz
    KEIN_SATZ = "kein_satz"
    # Der gespeicherte Satz ist nicht der, den die Person ueber dem Knopf gesehen hat
    ANDERER_TEXT = "anderer_text"
    # Ein Admin hat den Satz dieser Person zu diesem Einwurf aus dem Feed genommen
    GESPERRT = "gesperrt"
    # Der Satz ist (normalisiert) der Hinweis des Einwurfs, enthaelt ihn oder steht in ihm
    AUS_DEM_HINWEIS = "aus_dem_hinweis"
    # Der Einwurf ist ein Braunbrocken: nie auf der Startseite (Fundstueck-Feature)
    BRAUNBROCKEN = "braunbrocken"


@dataclass(frozen=True)
class FreigegebenerSatz:
    """Ein freigegebener Satz fuer die Admin-Liste, ohne Kennung der Autorin."""

    satz_id: str
    satz: str
    freigegeben_am: datetime


@dataclass(frozen=True)
class Kandidat:
    """Ein freigegebener Satz aus der Datenbank, noch ungefiltert."""

    satz_id: str
    einwurf_id: str
    satz: str
    user_id: str
    freigegeben_am: datetime
    url: Optional[str]
    themen: Sequence[str] = ()
    # Der Hinweis des Einwurfs, nur fuer ``uebernimmt_hinweis``; verlaesst den Server nie
    hinweis: Optional[str] = None


@dataclass(frozen=True)
class FeedSatz:
    """Was die Startseite zeigt; ``id`` ist die des Satzes (fuer "Melden")."""

    id: str
    satz: str
    themen: Sequence[str]
    netzwerk: Optional[str]
    alter_tage: int


def _utc(zeit: datetime) -> datetime:
    return zeit if zeit.tzinfo else zeit.replace(tzinfo=timezone.utc)


def zeitfenster(jetzt: datetime, wartezeit: timedelta) -> tuple[datetime, datetime]:
    """Freigaben aus diesem Fenster (von, bis) erscheinen: nach der Wartezeit, hoechstens
    ``ANZEIGE_TAGE`` Tage lang."""
    bis = _utc(jetzt) - wartezeit
    return bis - timedelta(days=ANZEIGE_TAGE), bis


def feed_auswahl(
    kandidaten: Iterable[Kandidat],
    zaehlende: Set[str],
    jetzt: datetime,
    wartezeit: timedelta,
    hoechstens: int = FEED_MAX,
) -> List[FeedSatz]:
    """
    Die Saetze fuer die Startseite aus den Kandidaten (Repository: freigegeben, nicht
    gemeldet, Einwurf nicht verworfen).

    ``zaehlende``: Kennungen, deren Art.-9-Einwilligung zaehlt; ohne sie faellt der Satz
    heraus (Widerruf, Jura-Akte v2 h). Je Einwurf der zuerst freigegebene Satz, der alle
    Regeln besteht; neueste zuerst.
    """
    von, bis = zeitfenster(jetzt, wartezeit)
    je_einwurf: Dict[str, Kandidat] = {}
    for k in sorted(kandidaten, key=lambda k: _utc(k.freigegeben_am)):
        freigabe = _utc(k.freigegeben_am)
        if not (von <= freigabe <= bis):
            continue
        if (
            k.user_id not in zaehlende
            or not satz_zeigbar(k.satz)
            or uebernimmt_hinweis(k.satz, k.hinweis)
        ):
            continue
        je_einwurf.setdefault(k.einwurf_id, k)
    neueste = sorted(
        je_einwurf.values(), key=lambda k: _utc(k.freigegeben_am), reverse=True
    )[:hoechstens]
    return [
        FeedSatz(
            id=k.satz_id,
            satz=k.satz,
            themen=list(k.themen),
            netzwerk=netzwerk(k.url),
            # Ab dem Erscheinen (Freigabe + Wartezeit), in ganzen Tagen
            alter_tage=max(0, (bis - _utc(k.freigegeben_am)).days),
        )
        for k in neueste
    ]
