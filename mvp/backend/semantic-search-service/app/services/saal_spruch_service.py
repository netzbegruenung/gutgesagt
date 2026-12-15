"""
Saal-Spruch (Schalter ``saal_spruch``, GLOSSARY.md "Saal-Spruch").

Ein Admin legt je Tag einen oeffentlichen Spruch fest, etwa an den Tagen der BDK jeden
Morgen den, der gerade unter BDK-Beitraegen im Netz kursiert; die Startseite zeigt ihn an
diesem Tag als Karte "Heute im Netz zur BDK:" mit dem Knopf "Antworten ansehen", der die
Suche mit dem Spruch startet. Der Tag gilt in Europe/Berlin, weil die BDK in deutscher
Zeit stattfindet: Um 00:30 Uhr am Samstag gilt der Spruch fuer Samstag, nicht der des
UTC-Freitags.

Ausserhalb eines Anlasses heisst die Karte "Aussage der Woche:" (Rueckkehr-Rundgang
07.12.2026, Hebel 2) und zeigt den juengsten Spruch seit Montag (``diese_woche``): Ein
Eintrag traegt so die ganze Woche, ohne dass der Admin jeden Tag einen festlegt.

Seit v1.1.2 heisst das in der Oberflaeche "Aktion" (GLOSSARY.md "Aktion (frueher
Saal-Spruch)"); Code, Schnittstellen und Tabelle behalten den alten Namen. Eine Aktion kann
einen Anlass-Titel tragen (``anlass_titel``, etwa "❄️ Eis am Windrad"): An ihrem eigenen
Tag heisst die Karte dann "Heute im Netz: <anlass_titel>", an den Folgetagen der Woche
wieder "Aussage der Woche:". ``aus_datei_lesen`` liest Aktionen aus einer YAML-Datei fuer
den Admin-Import.

Gespeichert werden nur Datum, Text und Anlass-Titel (Tabelle ``saal_sprueche``), nichts zur
Person.
Gelesen wird der heutige Spruch mit kurzem Cache, weil die Startseite bei jedem Aufruf
fragt; ist die Datenbank nicht erreichbar, gibt es heute keinen Spruch.
"""

import re
import threading
import time
import unicodedata
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Literal, NamedTuple, Optional, Tuple
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import yaml

from core.fehler import Validierungsfehler
from core.logging import get_logger
from infrastructure.database.models import (
    ANLASS_EMOJI_MAX,
    ANLASS_TEXT_MAX,
    ANLASS_TITEL_MAX,
    SAAL_SPRUCH_MAX,
)

logger = get_logger(__name__)

CACHE_SEKUNDEN = 60.0

# ASCII-Steuerzeichen sowie Nullbreiten- und Bidi-Steuerzeichen: Der Text steht oeffentlich
# gross als Zitat, unsichtbare Zeichen koennten ihn verdrehen oder die Suche verfaelschen.
_STEUERZEICHEN = re.compile(
    r"[\x00-\x08\x0b-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]"
)
# Im Anlass-Titel wie oben, nur der Nullbreiten-Verbinder (U+200D) ist erlaubt: Er haelt
# zusammengesetzte Emoji zusammen (etwa 👩‍🔧).
_STEUERZEICHEN_ANLASS = re.compile(
    r"[\x00-\x08\x0b-\x1f\x7f\u200b\u200c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]"
)
# Ein Link im Anlass oder in einer importierten Aussage: Die Karte zeigt nur Text, und Links
# aus einer Datei werden nicht gespeichert.
_LINK = re.compile(r"(https?://|www\.)", re.IGNORECASE)


class SaalSpruchUngueltig(Validierungsfehler):
    """Leer, zu lang, mit Steuerzeichen oder fuer einen vergangenen Tag; der Text ist
    fuer den Admin formuliert (``antworttext``)."""


_TEXT_UNGUELTIG = (
    f"Bitte eine Aussage mit höchstens {SAAL_SPRUCH_MAX} Zeichen angeben, ohne "
    "Steuerzeichen."
)
_ANLASS_UNGUELTIG = (
    f"Der Anlass hat höchstens {ANLASS_TEXT_MAX} Zeichen Text (ein Emoji vorn zählt "
    "nicht mit), ohne Steuerzeichen und ohne Link."
)


def heute_im_saal(jetzt: Optional[datetime] = None) -> date:
    """Der heutige Tag in Europe/Berlin; ohne Zeitzonendaten der UTC-Tag."""
    jetzt = jetzt or datetime.now(timezone.utc)
    try:
        return jetzt.astimezone(ZoneInfo("Europe/Berlin")).date()
    except ZoneInfoNotFoundError:
        return jetzt.astimezone(timezone.utc).date()


def spruch_bereinigen(text: str) -> str:
    """Leerraum (auch Zeilenumbrueche) zu einem Leerzeichen; leer, zu lang oder mit
    Steuerzeichen: SaalSpruchUngueltig."""
    if _STEUERZEICHEN.search(text):
        raise SaalSpruchUngueltig(_TEXT_UNGUELTIG)
    text = " ".join(text.split())
    if not text:
        raise SaalSpruchUngueltig(_TEXT_UNGUELTIG)
    if len(text) > SAAL_SPRUCH_MAX:
        raise SaalSpruchUngueltig(_TEXT_UNGUELTIG)
    return text


def _ist_emoji_teil(zeichen: str) -> bool:
    """Zaehlt zum Emoji vorn: Symbole (So), Variationszeichen, Verbinder, Hautfarben."""
    if zeichen in ("\u200d", "\ufe0f", "\ufe0e", "\u20e3"):
        return True
    # Hautfarben (U+1F3FB bis U+1FFF) sind Sk, sonst zaehlen nur Symbole (So)
    if "\U0001f3fb" <= zeichen <= "\U0001f3ff":
        return True
    return unicodedata.category(zeichen) == "So"


def anlass_bereinigen(anlass: Optional[str]) -> Optional[str]:
    """
    Anlass-Titel einer Aktion, etwa "❄️ Eis am Windrad": Leerraum zu einem Leerzeichen;
    leer oder None heisst kein Anlass. Ein Emoji vorn (bis ANLASS_EMOJI_MAX Zeichen, mit
    Variationszeichen und Verbindern) zaehlt nicht mit, der Text danach hat hoechstens
    ANLASS_TEXT_MAX Zeichen. Steuerzeichen oder ein Link: SaalSpruchUngueltig.
    """
    if anlass is None:
        return None
    if _STEUERZEICHEN_ANLASS.search(anlass) or _LINK.search(anlass):
        raise SaalSpruchUngueltig(_ANLASS_UNGUELTIG)
    anlass = " ".join(anlass.split())
    if not anlass:
        return None
    vorn = 0
    while vorn < len(anlass) and _ist_emoji_teil(anlass[vorn]):
        vorn += 1
    rest = anlass[vorn:].strip()
    # Die Gesamtlaenge haelt die Spalte ein (Emoji, Leerzeichen, Text)
    if (
        vorn > ANLASS_EMOJI_MAX
        or len(rest) > ANLASS_TEXT_MAX
        or len(anlass) > ANLASS_TITEL_MAX
    ):
        raise SaalSpruchUngueltig(_ANLASS_UNGUELTIG)
    return anlass


class _AktionenLader(yaml.SafeLoader):
    """SafeLoader ohne Datumserkennung: Ein unmoegliches Datum wie 2026-02-30 kommt als Text
    an und wird eine Zeile "fehler", statt die ganze Datei zu kippen."""


_AktionenLader.yaml_implicit_resolvers = {
    erstes: [
        (tag, muster) for tag, muster in liste if tag != "tag:yaml.org,2002:timestamp"
    ]
    for erstes, liste in yaml.SafeLoader.yaml_implicit_resolvers.items()
}


class Inhalt(NamedTuple):
    """Was der Speicher je Tag haelt: die Aussage und der optionale Anlass-Titel."""

    text: str
    anlass_titel: Optional[str] = None


@dataclass(frozen=True)
class SaalSpruch:
    datum: date
    text: str
    anlass_titel: Optional[str] = None


class SaalSpruchService:
    def __init__(
        self,
        fuer_tag: Callable[[date], Optional[Inhalt]],
        ab: Callable[[date], Dict[date, Inhalt]],
        setzen: Callable[[date, str, Optional[str]], None],
        loeschen: Callable[[date], None],
        heute: Callable[[], date] = heute_im_saal,
        cache_sekunden: float = CACHE_SEKUNDEN,
        uhr: Callable[[], float] = time.monotonic,
    ):
        self._fuer_tag = fuer_tag
        self._ab = ab
        self._setzen = setzen
        self._loeschen = loeschen
        self._heute = heute
        self._cache_sekunden = cache_sekunden
        self._uhr = uhr
        # (Tag, Spruch oder None, gelesen um)
        self._cache: Optional[Tuple[date, Optional[SaalSpruch], float]] = None
        # Wie _cache, fuer diese_woche
        self._wochen_cache: Optional[Tuple[date, Optional[SaalSpruch], float]] = None
        self._sperre = threading.Lock()

    def heute(self) -> Optional[SaalSpruch]:
        """Der Spruch fuer heute oder None; Fehler beim Lesen gelten als kein Spruch."""
        tag = self._heute()
        with self._sperre:
            if (
                self._cache is not None
                and self._cache[0] == tag
                and self._uhr() - self._cache[2] < self._cache_sekunden
            ):
                return self._cache[1]
            spruch: Optional[SaalSpruch]
            try:
                inhalt = self._fuer_tag(tag)
                spruch = None if inhalt is None else SaalSpruch(tag, *inhalt)
            except Exception as e:
                logger.error(
                    f"Saal-Spruch nicht gelesen, heute keiner: {type(e).__name__}"
                )
                spruch = None
            self._cache = (tag, spruch, self._uhr())
            return spruch

    def diese_woche(self) -> Optional[SaalSpruch]:
        """
        Der juengste Spruch von Montag bis heute (Europe/Berlin), heute zuerst; None ohne
        Spruch in dieser Woche. Fehler beim Lesen gelten wie bei ``heute`` als kein Spruch.
        Das Datum im Ergebnis sagt, ob er von heute ist (nur dann gilt sein Anlass-Titel).
        """
        tag = self._heute()
        with self._sperre:
            if (
                self._wochen_cache is not None
                and self._wochen_cache[0] == tag
                and self._uhr() - self._wochen_cache[2] < self._cache_sekunden
            ):
                return self._wochen_cache[1]
            montag = tag - timedelta(days=tag.weekday())
            spruch: Optional[SaalSpruch]
            try:
                bisher = {d: i for d, i in self._ab(montag).items() if d <= tag}
                if bisher:
                    juengster = max(bisher)
                    spruch = SaalSpruch(juengster, *bisher[juengster])
                else:
                    spruch = None
            except Exception as e:
                logger.error(
                    f"Aussage der Woche nicht gelesen, keine: {type(e).__name__}"
                )
                spruch = None
            self._wochen_cache = (tag, spruch, self._uhr())
            return spruch

    def heutiger_tag(self) -> date:
        return self._heute()

    def kommende(self) -> List[SaalSpruch]:
        """Sprueche ab heute, nach Datum (Admin-Seite)."""
        return [SaalSpruch(d, *i) for d, i in self._ab(self._heute()).items()]

    def setzen(self, tag: date, text: str, anlass_titel: Optional[str] = None) -> str:
        """Spruch (mit optionalem Anlass-Titel) fuer den Tag festlegen; vergangene Tage,
        ungueltiger Text oder Anlass: SaalSpruchUngueltig."""
        if tag < self._heute():
            raise SaalSpruchUngueltig(
                "Für vergangene Tage lässt sich keine Aktion mehr festlegen."
            )
        text = spruch_bereinigen(text)
        anlass_titel = anlass_bereinigen(anlass_titel)
        self._setzen(tag, text, anlass_titel)
        self._vergessen()
        return text

    def import_vorschau(self, inhalt: str) -> List["ImportZeile"]:
        """
        Liest eine Aktionen-Datei (``aus_datei_lesen``) und sagt je Tag, was ein Import
        taete: "neu", "ersetzt", "gleich" (schon genau so festgelegt), "vergangen" (vor heute,
        wird uebersprungen) oder "fehler" (mit Hinweis, wird uebersprungen). Speichert nichts.
        Eine kaputte Datei: SaalSpruchUngueltig.
        """
        heute = self._heute()
        zeilen = aus_datei_lesen(inhalt)
        vorhanden = self._ab(heute)
        ergebnis: List[ImportZeile] = []
        for z in zeilen:
            if z.stand == "fehler":
                ergebnis.append(z)
            elif z.datum is not None and z.datum < heute:
                ergebnis.append(z._replace(stand="vergangen"))
            elif z.datum in vorhanden:
                alt = vorhanden[z.datum]
                gleich = (alt.text, alt.anlass_titel) == (z.text, z.anlass_titel)
                ergebnis.append(z._replace(stand="gleich" if gleich else "ersetzt"))
            else:
                ergebnis.append(z._replace(stand="neu"))
        return ergebnis

    def importieren(self, inhalt: str) -> Tuple[List["ImportZeile"], int]:
        """
        Wie ``import_vorschau``, legt dann alle Tage mit "neu" oder "ersetzt" fest; die
        anderen bleiben, wie sie sind. Gibt die Vorschau und die Zahl der gespeicherten Tage.
        """
        zeilen = self.import_vorschau(inhalt)
        uebernommen = 0
        try:
            for z in zeilen:
                if z.stand in ("neu", "ersetzt") and z.datum is not None and z.text:
                    self._setzen(z.datum, z.text, z.anlass_titel)
                    uebernommen += 1
        finally:
            # Auch nach einem Abbruch mittendrin: die Startseite liest gleich frisch
            self._vergessen()
        return zeilen, uebernommen

    def loeschen(self, tag: date) -> None:
        self._loeschen(tag)
        self._vergessen()

    def _vergessen(self) -> None:
        with self._sperre:
            self._cache = None
            self._wochen_cache = None


# Import aus einer Aktionen-Datei (Admin-Knopf "Aktionen-Datei importieren")

# Groesste Datei in Zeichen; die API prueft dieselbe Grenze schon an der Anfrage.
IMPORT_MAX_ZEICHEN = 256_000
# Hoechstens so viele Eintraege unter "tage" (ein Jahr mit Luft); mehr: die Datei passt nicht
IMPORT_MAX_TAGE = 1000


ImportStand = Literal["neu", "ersetzt", "gleich", "vergangen", "fehler"]


class ImportZeile(NamedTuple):
    """Ein Tag mit ``aktion: true`` aus der Datei, wie ihn die Vorschau zeigt."""

    datum: Optional[date]
    text: Optional[str]
    anlass_titel: Optional[str]
    stand: ImportStand
    hinweis: Optional[str] = None


def _datum_lesen(wert: Any) -> Optional[date]:
    if isinstance(wert, datetime):
        return None
    if isinstance(wert, date):
        return wert
    if isinstance(wert, str):
        try:
            return date.fromisoformat(wert.strip())
        except ValueError:
            return None
    return None


def aus_datei_lesen(inhalt: str) -> List[ImportZeile]:
    """
    Liest die Aktionen aus einer YAML-Datei: ``themen.<key>.{anlass, aussage}`` und
    ``tage[].{datum, thema, aktion}``. Nur Tage mit ``aktion: true`` werden Zeilen; alle
    anderen Felder (Kanaltexte, Links, Gruppen …) bleiben unbeachtet, auch Links unter
    ``themen``. Eine Zeile, deren Datum, Thema, Aussage oder Anlass nicht passt, steht mit
    ``stand`` "fehler" und Hinweis da, statt die ganze Datei abzulehnen; derselbe Tag ein
    zweites Mal ebenso. Kein YAML, zu gross, oder ohne ``tage``-Liste: SaalSpruchUngueltig.
    ``yaml.safe_load`` baut nur einfache Werte, keine Objekte.
    """
    if len(inhalt) > IMPORT_MAX_ZEICHEN:
        raise SaalSpruchUngueltig(
            f"Die Datei ist zu groß (höchstens {IMPORT_MAX_ZEICHEN:_} Zeichen).".replace(
                "_", "."
            )
        )
    try:
        daten = yaml.load(
            inhalt, Loader=_AktionenLader
        )  # SafeLoader ohne Datumserkennung
    except (yaml.YAMLError, RecursionError, ValueError, TypeError) as e:
        # RecursionError: sehr tief verschachtelt; ValueError/TypeError: ein ausdruecklicher
        # Typ wie !!int "zz", den der Konstruktor nicht bauen kann
        zeile = getattr(getattr(e, "problem_mark", None), "line", None)
        wo = f" (Zeile {zeile + 1})" if isinstance(zeile, int) else ""
        raise SaalSpruchUngueltig(f"Die Datei ist kein gültiges YAML{wo}.")
    if not isinstance(daten, dict) or not isinstance(daten.get("tage"), list):
        raise SaalSpruchUngueltig(
            "In der Datei fehlt die Liste „tage“ (Format: themen und tage)."
        )
    tage = daten["tage"]
    if len(tage) > IMPORT_MAX_TAGE:
        raise SaalSpruchUngueltig(
            f"Die Datei hat mehr als {IMPORT_MAX_TAGE} Tage; bitte aufteilen."
        )
    themen = daten.get("themen")
    themen = themen if isinstance(themen, dict) else {}

    zeilen: List[ImportZeile] = []
    gesehen: set = set()
    for tag in tage:
        if not isinstance(tag, dict) or tag.get("aktion") is not True:
            continue
        datum = _datum_lesen(tag.get("datum"))
        if datum is None:
            zeilen.append(
                ImportZeile(
                    None, None, None, "fehler", "Datum fehlt oder ist kein Tag."
                )
            )
            continue
        if datum in gesehen:
            zeilen.append(
                ImportZeile(
                    datum, None, None, "fehler", "Tag steht doppelt in der Datei."
                )
            )
            continue
        gesehen.add(datum)
        schluessel = tag.get("thema")
        thema = themen.get(schluessel) if isinstance(schluessel, str) else None
        if not isinstance(thema, dict):
            zeilen.append(
                ImportZeile(datum, None, None, "fehler", "Thema fehlt unter „themen“.")
            )
            continue
        aussage, anlass = thema.get("aussage"), thema.get("anlass")
        try:
            if not isinstance(aussage, str) or _LINK.search(aussage):
                raise SaalSpruchUngueltig(_TEXT_UNGUELTIG)
            text = spruch_bereinigen(aussage)
            if anlass is not None and not isinstance(anlass, str):
                raise SaalSpruchUngueltig(_ANLASS_UNGUELTIG)
            anlass_titel = anlass_bereinigen(anlass)
        except SaalSpruchUngueltig as e:
            zeilen.append(ImportZeile(datum, None, None, "fehler", e.antworttext))
            continue
        zeilen.append(ImportZeile(datum, text, anlass_titel, "neu"))
    return sorted(zeilen, key=lambda z: (z.datum is None, z.datum or date.min))


_service: Optional[SaalSpruchService] = None


def get_saal_spruch_service() -> SaalSpruchService:
    global _service
    if _service is None:
        from repositories.saal_spruch_repository import get_saal_spruch_repository

        _service = SaalSpruchService(
            fuer_tag=lambda t: get_saal_spruch_repository().fuer_tag(t),
            ab=lambda t: get_saal_spruch_repository().ab(t),
            setzen=lambda t, s, a: get_saal_spruch_repository().setzen(t, s, a),
            loeschen=lambda t: get_saal_spruch_repository().loeschen(t),
        )
    return _service


def saal_spruch_service_setzen(service: Optional[SaalSpruchService]) -> None:
    """Fuer Tests: einen eigenen Dienst einsetzen (None: wieder aus der Datenbank)."""
    global _service
    _service = service
