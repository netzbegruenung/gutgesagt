"""
Kontern-Haeppchen der Woche (Schalter ``haeppchen``, GLOSSARY.md "Kontern-Haeppchen").

Eine Uebung in drei Schritten (waehlen, verstehen, merken): eine Aussage, drei
Antworten A bis C mit Kurzurteil, eine davon wirkt am besten, dazu eine Regel mit
Beispiel, eine Erklaerung und die Quelle (nur der Werktitel). Ein Admin pflegt je Woche
und Art (``ARTEN``) hoechstens ein Haeppchen; die Woche ist ihr Montag in deutscher
Zeit, ab Montag gilt das neue.

Ein neues oder geaendertes Haeppchen ist ein Entwurf (etwa von einem Skript ueber die
Admin-Schnittstelle); erscheinen darf es erst, wenn ein Admin es mit einem Klick freigibt
(#933, "Wichtel-Entwurf, du nickst"). Ohne freigegebenes Haeppchen gibt es in der Woche
keinen Einstieg.

Gespeichert wird nur der Inhalt (Tabelle ``haeppchen``), nichts zur Person: Wer uebt,
was getippt wurde und welche Regeln im Spickzettel stehen, bleibt im Browser. Gelesen
wird die laufende Woche mit kurzem Cache, weil die Startseite bei jedem Aufruf fragt;
ist die Datenbank nicht erreichbar, gibt es diese Woche kein Haeppchen.
"""

import copy
import re
import threading
import time
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Literal, Optional, Set, Tuple
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ValidationError, field_validator, model_validator

from core.fehler import Validierungsfehler
from core.logging import get_logger
from domain.team_emoji import EMOJI_MOTIVE
from infrastructure.database.models import HAEPPCHEN_ARTEN

logger = get_logger(__name__)

CACHE_SEKUNDEN = 60.0

# In dieser Reihenfolge zeigt die App die Arten (Startseite, "Noch eins?")
ARTEN: Tuple[str, ...] = HAEPPCHEN_ARTEN

# Hoechstlaengen der Felder; die Admin-Seite zeigt sie an (``grenzen``)
GRENZEN: Dict[str, int] = {
    "kontext": 40,
    "aussage": 200,
    "antwort": 200,
    "urteil": 40,
    "etikett": 30,
    "restsatz": 120,
    "regel": 60,
    "beispiel": 120,
    "warum_begriff": 60,
    # Kurz halten (Designblick 08.12.2026): zwei Sätze, keine Textwand
    "warum": 300,
    "quelle": 200,
    # Die Masche der Aussage in wenigen Worten, etwa "Angst vor Kosten" (UX-Recherche Nr. 2)
    "masche": 40,
    # Hilfe beim zweiten Versuch, ohne Urteil (UX-Recherche Nr. 6)
    "hilfe": 120,
}

# Motiv der Masche: nur aus der festen Emoji-Liste der Team-Motive (domain/team_emoji.py)
MASCHE_MOTIVE = frozenset(zeichen for zeichen, _n, _k, _s in EMOJI_MOTIVE)

# ASCII-Steuerzeichen sowie Nullbreiten- und Bidi-Steuerzeichen (wie beim Saal-Spruch);
# Zeilenumbrueche erlaubt nur ``warum`` (Absaetze), dort getrennt geprueft.
_STEUERZEICHEN = re.compile(r"[\x00-\x08\x0b-\x1f\x7f​-‏‪-‮⁦-⁩﻿]")
_STEUERZEICHEN_OHNE_UMBRUCH = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f​-‏‪-‮⁦-⁩﻿]")


class HaeppchenInzwischenGeaendert(Validierungsfehler):
    """Freigabe eines Inhalts, den inzwischen jemand ersetzt hat (409)."""


class HaeppchenUngueltig(Validierungsfehler):
    """Inhalt unvollstaendig, zu lang, mit Steuerzeichen, unbekannte Art oder eine
    vergangene Woche; der Text ist fuer den Admin formuliert (``antworttext``)."""


def _zeile(wert: Any, feld: str, pflicht: bool = True) -> Optional[str]:
    """Eine Zeile: Leerraum zu einem Leerzeichen, ohne Steuerzeichen, hoechstens
    GRENZEN[feld] Zeichen; leer ist bei ``pflicht`` ein Fehler, sonst None."""
    if wert is None:
        wert = ""
    if not isinstance(wert, str):
        raise ValueError(f"{feld}: Text erwartet")
    if _STEUERZEICHEN.search(wert.replace("\n", " ").replace("\r", " ")):
        raise ValueError(f"{feld}: ohne Steuerzeichen")
    text = " ".join(wert.split())
    if not text:
        if pflicht:
            raise ValueError(f"{feld}: fehlt")
        return None
    if len(text) > GRENZEN[feld]:
        raise ValueError(f"{feld}: höchstens {GRENZEN[feld]} Zeichen")
    return text


def _absaetze(wert: Any, feld: str) -> str:
    """Text mit Absaetzen (Leerzeile trennt): je Absatz Leerraum zu einem Leerzeichen."""
    if not isinstance(wert, str):
        raise ValueError(f"{feld}: Text erwartet")
    if _STEUERZEICHEN_OHNE_UMBRUCH.search(wert):
        raise ValueError(f"{feld}: ohne Steuerzeichen")
    absaetze = [" ".join(a.split()) for a in re.split(r"\n\s*\n", wert.strip())]
    text = "\n\n".join(a for a in absaetze if a)
    if not text:
        raise ValueError(f"{feld}: fehlt")
    if len(text) > GRENZEN[feld]:
        raise ValueError(f"{feld}: höchstens {GRENZEN[feld]} Zeichen")
    return text


class HaeppchenAntwort(BaseModel):
    """Eine der drei Antworten: Text, Kurzurteil ("wirkt", "klingt nach Befehl"), bei
    Nachfragen ein Etikett ("Gegenfrage"), und ob sie eine Quelle nennt."""

    text: str
    urteil: str
    etikett: Optional[str] = None
    mit_quelle: bool = False

    @field_validator("text", mode="before")
    @classmethod
    def _text(cls, v: Any) -> str:
        return _zeile(v, "antwort")  # type: ignore[return-value]

    @field_validator("urteil", mode="before")
    @classmethod
    def _urteil(cls, v: Any) -> str:
        return _zeile(v, "urteil")  # type: ignore[return-value]

    @field_validator("etikett", mode="before")
    @classmethod
    def _etikett(cls, v: Any) -> Optional[str]:
        return _zeile(v, "etikett", pflicht=False)


class HaeppchenInhalt(BaseModel):
    """Was ein Admin je Woche und Art pflegt; alles oeffentlicher Uebungstext."""

    kontext: str
    aussage: str
    antworten: List[HaeppchenAntwort]
    beste: Literal["a", "b", "c"]
    restsatz: Optional[str] = None
    regel: str
    beispiel: str
    warum_begriff: str
    warum: str
    quelle: str
    # Optional: welche Masche die Aussage nutzt, mit Motiv aus MASCHE_MOTIVE, und die
    # Hilfe beim zweiten Versuch (ohne: die App nimmt einen allgemeinen Satz je Art)
    masche: Optional[str] = None
    masche_motiv: Optional[str] = None
    hilfe: Optional[str] = None

    @field_validator(
        "kontext",
        "aussage",
        "regel",
        "beispiel",
        "warum_begriff",
        "quelle",
        mode="before",
    )
    @classmethod
    def _zeilen(cls, v: Any, info) -> str:
        return _zeile(v, info.field_name)  # type: ignore[return-value]

    @field_validator("restsatz", mode="before")
    @classmethod
    def _restsatz(cls, v: Any) -> Optional[str]:
        return _zeile(v, "restsatz", pflicht=False)

    @field_validator("masche", "hilfe", mode="before")
    @classmethod
    def _optional(cls, v: Any, info) -> Optional[str]:
        return _zeile(v, info.field_name, pflicht=False)

    @field_validator("masche_motiv", mode="before")
    @classmethod
    def _motiv(cls, v: Any) -> Optional[str]:
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        if not isinstance(v, str) or v.strip() not in MASCHE_MOTIVE:
            raise ValueError("masche_motiv: nur aus der Motivliste")
        return v.strip()

    @field_validator("warum", mode="before")
    @classmethod
    def _warum(cls, v: Any) -> str:
        return _absaetze(v, "warum")

    @model_validator(mode="after")
    def _drei(self) -> "HaeppchenInhalt":
        if len(self.antworten) != 3:
            raise ValueError("antworten: genau drei (A, B, C)")
        if self.masche_motiv and not self.masche:
            raise ValueError("masche_motiv: nur mit Masche")
        return self


def inhalt_pruefen(roh: Dict[str, Any]) -> HaeppchenInhalt:
    """Roher Inhalt zu HaeppchenInhalt; ungueltig: HaeppchenUngueltig mit allen Feldern."""
    if not isinstance(roh, dict):
        raise HaeppchenUngueltig("Bitte prüfen: Inhalt fehlt.")
    try:
        return HaeppchenInhalt.model_validate(roh)
    except ValidationError as e:
        teile = [_fehlertext(f) for f in e.errors()]
        raise HaeppchenUngueltig("Bitte prüfen: " + "; ".join(teile) + ".")


def _fehlertext(fehler: Dict[str, Any]) -> str:
    """Ein Pydantic-Fehler als deutscher Satz fuer den Admin, ohne Eingabewert."""
    ort = list(fehler.get("loc", ()))
    vorne = ""
    if len(ort) >= 2 and ort[0] == "antworten" and isinstance(ort[1], int):
        vorne = f"Antwort {'ABC'[ort[1]] if ort[1] < 3 else ort[1] + 1}, "
        ort = ort[2:]
    feld = str(ort[0]) if ort else "Inhalt"
    art = fehler.get("type", "")
    if art == "value_error":
        return vorne + str(fehler.get("msg", "")).removeprefix("Value error, ")
    if art == "missing":
        return f"{vorne}{feld}: fehlt"
    if art == "literal_error":
        return f"{feld}: a, b oder c"
    return f"{vorne}{feld}: ungültig"


def heute_berlin(jetzt: Optional[datetime] = None) -> date:
    """Der heutige Tag in Europe/Berlin; ohne Zeitzonendaten der UTC-Tag."""
    jetzt = jetzt or datetime.now(timezone.utc)
    try:
        return jetzt.astimezone(ZoneInfo("Europe/Berlin")).date()
    except ZoneInfoNotFoundError:
        return jetzt.astimezone(timezone.utc).date()


def montag(tag: date) -> date:
    """Der Montag der Woche, in der der Tag liegt."""
    return tag - timedelta(days=tag.weekday())


@dataclass(frozen=True)
class Haeppchen:
    woche: date
    art: str
    inhalt: HaeppchenInhalt
    # Entwurf (False) oder freigegeben; nur Freigegebene erscheinen (#933). Oeffentlich
    # liefern fuer_woche/regeln_bis nur Freigegebene, ``aktuelle`` setzt es deshalb.
    freigegeben: bool = False
    # Ersatz (Maintainer 17.12.2026, "Letztes Haeppchen"): ohne eigenes Haeppchen dieser Woche
    # das der zuletzt freigegebenen; hier deren Montag, sonst None. Ein Ersatz ist kein
    # Haeppchen der Woche: Er verdraengt den Saal-Spruch nicht (saal_spruch.haeppchen_diese_woche).
    ersatz_aus: Optional[date] = None
    # Aus einer Einreichung (Link "Melden"), nicht gepflegt
    eingereicht: bool = False


@dataclass(frozen=True)
class Auffrischen:
    """
    Eine Frage zum Auffrischen (UX-Recherche Nr. 4): die Aussage eines Haeppchens der
    Vorwoche, seine Masche und eine zweite Masche aus frueheren Haeppchen zur Wahl, dazu
    die Regel fuer den Spickzettel. Nur oeffentlicher Uebungstext.
    """

    art: str
    aussage: str
    masche: str
    masche_motiv: Optional[str]
    regel: str
    andere_masche: str
    andere_motiv: Optional[str]


@dataclass(frozen=True)
class SpickzettelRegel:
    """
    Eine Regel fuer den Reiter "Spickzettel" (GLOSSARY.md "Spickzettel"): Regel, beste
    Antwort und Masche eines freigegebenen Haeppchens. Nur oeffentlicher Uebungstext; welche
    Regeln eine Person in ihrem Spickzettel hat, weiss nur ihr Browser.
    """

    regel: str
    # Text der besten Antwort ("So klingt das"), zum Kopieren
    antwort: str
    masche: Optional[str]
    masche_motiv: Optional[str]
    # Woher die Regel stammt (das neueste Haeppchen mit ihr); fuer die Uebernahme in den
    # Spickzettel im Konto (spickzettel_konto). None, wenn der Speicher es nicht nennt.
    woche: Optional[date] = None
    art: Optional[str] = None


def spickzettel_regel(
    roh: Any, woche: Optional[date] = None, art: Optional[str] = None
) -> Optional[SpickzettelRegel]:
    """Regel, beste Antwort und Masche aus einem rohen Inhalt; None, wenn er nicht gilt."""
    try:
        inhalt = HaeppchenInhalt.model_validate(roh)
    except Exception:
        return None
    return SpickzettelRegel(
        regel=inhalt.regel,
        antwort=inhalt.antworten["abc".index(inhalt.beste)].text,
        masche=inhalt.masche,
        masche_motiv=inhalt.masche_motiv,
        woche=woche,
        art=art,
    )


class HaeppchenService:
    def __init__(
        self,
        fuer_woche: Callable[[date], Dict[str, Dict[str, Any]]],
        ab: Callable[[date], List[Tuple[date, str, Dict[str, Any]]]],
        regeln_bis: Callable[[date], List[Dict[str, Any]]],
        setzen: Callable[[date, str, Dict[str, Any]], None],
        loeschen: Callable[[date, str], None],
        heute: Callable[[], date] = heute_berlin,
        freigegebene_ab: Optional[Callable[[date], Set[Tuple[date, str]]]] = None,
        freigeben: Optional[
            Callable[[date, str, Optional[Dict[str, Any]]], Optional[bool]]
        ] = None,
        cache_sekunden: float = CACHE_SEKUNDEN,
        uhr: Callable[[], float] = time.monotonic,
        alle_inhalte: Optional[Callable[[], List[Dict[str, Any]]]] = None,
        vorrat: Optional[Dict[str, List[Dict[str, Any]]]] = None,
        anlegen: Optional[Callable[[date, str, Dict[str, Any]], bool]] = None,
        freigegebene_bis: Optional[
            Callable[[date], List[Tuple[date, str, Dict[str, Any]]]]
        ] = None,
        nachruecken: Optional[Callable[[date], None]] = None,
        eingereichte_bis: Optional[Callable[[date], Set[Tuple[date, str]]]] = None,
    ):
        """
        ``fuer_woche``: Art -> roher Inhalt der Woche. ``ab``: (Woche, Art, Inhalt) ab
        einer Woche. ``regeln_bis``: rohe Inhalte aller Wochen bis einschliesslich der
        Woche (fuer die Zahl der Regeln im Spickzettel). ``alle_inhalte``: die rohen
        Inhalte aller gespeicherten Haeppchen, Entwuerfe eingeschlossen (welche aus dem
        Vorrat schon gelaufen oder verplant sind); ohne gilt keiner als gelaufen.
        ``vorrat``: Vorrat je Art, ohne Angabe VORRAT (Tests setzen einen eigenen).
        """
        self._alle_inhalte = alle_inhalte
        # Warteschlange der eingereichten Uebungen (uebung_einreichung_service)
        self._nachruecken = nachruecken
        # (Woche, Art) der daraus nachgerueckten; ohne Angabe gelten alle als gepflegt
        self._eingereichte_bis = eingereichte_bis
        # (Woche, Art, Inhalt) der Freigegebenen bis zur Woche, neueste zuerst; ohne
        # Angabe kennen die Regeln des Spickzettels ihre Herkunft nicht
        self._freigegebene_bis = freigegebene_bis
        self._vorrat = vorrat
        # Nur anlegen, nie ersetzen (False: gab es schon); ohne Angabe pruefen + setzen
        self._anlegen = anlegen
        self._fuer_woche = fuer_woche
        self._ab = ab
        self._regeln_bis = regeln_bis
        self._setzen = setzen
        self._loeschen = loeschen
        # Freigabe (#933): ``fuer_woche`` und ``regeln_bis`` liefern nur Freigegebene;
        # ``freigegebene_ab`` sagt der Admin-Liste, welche es sind.
        self._freigegebene_ab = freigegebene_ab
        self._freigeben = freigeben
        self._heute = heute
        self._cache_sekunden = cache_sekunden
        self._uhr = uhr
        # (Woche, Haeppchen der Woche, Zahl der Regeln, gelesen um)
        self._cache: Optional[Tuple[date, List[Haeppchen], int, float]] = None
        # (Woche, Fragen zum Auffrischen, gelesen um); eigener Cache, erst bei Bedarf
        self._auffrischen_cache: Optional[Tuple[date, List[Auffrischen], float]] = None
        # (Woche, Regeln fuer den Spickzettel, gelesen um); erst bei Bedarf
        self._regeln_cache: Optional[Tuple[date, List[SpickzettelRegel], float]] = None
        self._sperre = threading.Lock()

    def diese_woche(self) -> date:
        return montag(self._heute())

    def aktuelle(self) -> Tuple[List[Haeppchen], int]:
        """
        Die Haeppchen dieser Woche in der Reihenfolge von ARTEN und die Zahl der
        verschiedenen Regeln aller Haeppchen bis heute (Spickzettel "N von M"). Fehler beim
        Lesen gelten als keine; ein gespeicherter Inhalt, der nicht mehr gilt, fehlt.
        """
        woche = self.diese_woche()
        with self._sperre:
            if (
                self._cache is not None
                and self._cache[0] == woche
                and self._uhr() - self._cache[3] < self._cache_sekunden
            ):
                return self._cache[1], self._cache[2]
            if self._nachruecken is not None:
                try:
                    self._nachruecken(woche)
                except Exception as e:
                    logger.error(f"Uebung queue not run: {type(e).__name__}")
            try:
                liste = self._mit_ersatz(woche)
                regeln = len(
                    {
                        _regel_schluessel(r.get("regel"))
                        for r in self._regeln_bis(woche)
                        if isinstance(r, dict) and r.get("regel")
                    }
                )
            except Exception as e:
                logger.error(
                    f"Haeppchen nicht gelesen, diese Woche keins: {type(e).__name__}"
                )
                liste, regeln = [], 0
            self._cache = (woche, liste, regeln, self._uhr())
            return liste, regeln

    def _mit_ersatz(self, woche: date) -> List[Haeppchen]:
        """
        Die freigegebenen Haeppchen dieser Woche. Ist keines davon gepflegt, fuellen die der
        zuletzt freigegebenen Woche mit gueltigem Inhalt die fehlenden Arten (Maintainer
        17.12.2026: "Letztes Haeppchen"), als Haeppchen dieser Woche (``woche`` = dieser
        Montag). So zaehlen /gezaehlt, das Erledigen und die Serie wie bei einem neuen
        Haeppchen; wer es schon geuebt hat, uebt es noch einmal. Nachgerueckte Einreichungen
        verdraengen den Ersatz nicht (Entscheidung 22.12.2026), auch nicht die aus frueheren
        Wochen: Gesucht wird je fehlender Art zurueck bis zur letzten gepflegten Woche.
        Ohne ``freigegebene_bis`` oder ohne fruehere: kein Ersatz.
        """
        eingereicht = self._eingereichte(woche)

        def gueltige(w: date, roh: Dict[str, Any]) -> List[Haeppchen]:
            return [
                replace(
                    h,
                    freigegeben=True,
                    ersatz_aus=None if w == woche else w,
                    eingereicht=(w, art) in eingereicht,
                )
                for art in ARTEN
                if art in roh
                for h in [_haeppchen(woche, art, roh[art])]
                if h is not None
            ]

        # fuer_woche liefert nur Freigegebene
        liste = gueltige(woche, self._fuer_woche(woche))
        if any(not h.eingereicht for h in liste) or self._freigegebene_bis is None:
            return liste
        je_woche: Dict[date, Dict[str, Any]] = {}
        for w, art, roh in self._freigegebene_bis(woche):
            if w < woche:
                je_woche.setdefault(w, {}).setdefault(art, roh)
        gefunden = {h.art: h for h in liste}
        for w in sorted(je_woche, reverse=True):
            fruehere = gueltige(w, je_woche[w])
            for h in fruehere:
                gefunden.setdefault(h.art, h)
            if any(not h.eingereicht for h in fruehere):
                break
        return [gefunden[art] for art in ARTEN if art in gefunden]

    def auffrischen(self) -> List[Auffrischen]:
        """
        Fragen zum Auffrischen aus der Vorwoche in der Reihenfolge von ARTEN: nur
        Haeppchen mit Masche, und nur, wenn es eine zweite, andere Masche zur Wahl gibt
        (zuerst aus der Vorwoche, sonst aus aelteren Wochen, nie eine dieser Woche).
        Fehler beim Lesen gelten als keine.
        """
        woche = self.diese_woche()
        with self._sperre:
            c = self._auffrischen_cache
            if (
                c is not None
                and c[0] == woche
                and self._uhr() - c[2] < self._cache_sekunden
            ):
                return c[1]
            try:
                fragen = self._auffrischen_lesen(woche)
            except Exception as e:
                logger.error(
                    f"Haeppchen der Vorwoche nicht gelesen: {type(e).__name__}"
                )
                fragen = []
            self._auffrischen_cache = (woche, fragen, self._uhr())
            return fragen

    def spickzettel_regeln(self) -> List[SpickzettelRegel]:
        """
        Regel, beste Antwort und Masche aller freigegebenen Haeppchen bis heute, je Regel einmal
        (gleicher Schluessel wie "N von M"; bei mehreren gilt das zuerst gelesene, das
        Repository liefert die neueste Woche zuerst). Der
        Reiter "Spickzettel" ordnet damit die Regeln aus dem Browser zu, ohne dass der
        Browser etwas anderes als die Regel speichern oder senden muss. Fehler beim Lesen
        gelten als keine.
        """
        woche = self.diese_woche()
        with self._sperre:
            c = self._regeln_cache
            if (
                c is not None
                and c[0] == woche
                and self._uhr() - c[2] < self._cache_sekunden
            ):
                return c[1]
            try:
                if self._freigegebene_bis is not None:
                    zeilen = self._freigegebene_bis(woche)
                else:
                    zeilen = [(None, None, roh) for roh in self._regeln_bis(woche)]
                regeln: Dict[str, SpickzettelRegel] = {}
                for w, a, roh in zeilen:
                    # Ungueltige Inhalte: nur pruefen, nicht einzeln loggen
                    r = spickzettel_regel(roh, w, a)
                    if r is not None:
                        regeln.setdefault(_regel_schluessel(r.regel), r)
                liste = list(regeln.values())
            except Exception as e:
                logger.error(
                    f"Regeln fuer den Spickzettel nicht gelesen: {type(e).__name__}"
                )
                liste = []
            self._regeln_cache = (woche, liste, self._uhr())
            return liste

    def _auffrischen_lesen(self, woche: date) -> List[Auffrischen]:
        vorwoche = woche - timedelta(days=7)
        roh = self._fuer_woche(vorwoche)
        vorige = [
            h
            for art in ARTEN
            if art in roh
            for h in [_haeppchen(vorwoche, art, roh[art])]
            if h is not None and h.inhalt.masche
        ]
        # Ersatz-Haeppchen dieser Woche (Review PR #1086): keine Auffrischen-Frage zur selben Aussage
        ersatz = {
            h.inhalt.aussage
            for h in self._mit_ersatz(woche)
            if h.ersatz_aus is not None
        }
        vorige = [h for h in vorige if h.inhalt.aussage not in ersatz]
        if not vorige:
            return []
        diese = {
            _regel_schluessel(i.get("masche"))
            for i in self._fuer_woche(woche).values()
            if isinstance(i, dict) and i.get("masche")
        }
        # Aeltere Maschen (alle freigegebenen bis zur Vorwoche)
        aeltere: Dict[str, Tuple[str, Optional[str]]] = {}
        for i in self._regeln_bis(vorwoche):
            h = _haeppchen(vorwoche, "antworten", i)
            if h is not None and h.inhalt.masche:
                aeltere.setdefault(
                    _regel_schluessel(h.inhalt.masche),
                    (h.inhalt.masche, h.inhalt.masche_motiv),
                )
        # Aeltere reihum je Woche (Review PR #945): fest und testbar, aber nicht immer dieselbe
        vorig = {_regel_schluessel(h.inhalt.masche) for h in vorige}
        reihe = sorted(k for k in aeltere if k not in vorig)
        start = (woche.toordinal() // 7) % len(reihe) if reihe else 0
        kandidaten = [(h.inhalt.masche, h.inhalt.masche_motiv) for h in vorige] + [
            aeltere[k] for k in reihe[start:] + reihe[:start]
        ]
        fragen = []
        for h in vorige:
            eigene = _regel_schluessel(h.inhalt.masche)
            andere = next(
                (
                    (m, motiv)
                    for m, motiv in kandidaten
                    if _regel_schluessel(m) not in (eigene, *diese)
                ),
                None,
            )
            if andere is None:
                continue
            fragen.append(
                Auffrischen(
                    art=h.art,
                    aussage=h.inhalt.aussage,
                    masche=h.inhalt.masche or "",
                    masche_motiv=h.inhalt.masche_motiv,
                    regel=h.inhalt.regel,
                    andere_masche=andere[0],
                    andere_motiv=andere[1],
                )
            )
        return fragen

    def kommende(self) -> List[Haeppchen]:
        """Haeppchen ab dieser Woche, nach Woche und Art, mit Status (Admin-Seite)."""
        woche = self.diese_woche()
        return self._mit_status(self._ab(woche), woche)

    def eingereichte_fruehere(self) -> List[Haeppchen]:
        """
        Aus Einreichungen nachgerueckte frueherer Wochen, neueste zuerst (Admin-Seite, zum
        Loeschen): Sie stehen weiter im Spickzettel oder als Ersatz, auch wenn die
        Einreichung mit dem Konto geloescht ist.
        """
        diese = self.diese_woche()
        fruehere = {(w, a) for w, a in self._eingereichte(diese) if w < diese}
        if not fruehere:
            return []
        ab = min(w for w, _ in fruehere)
        zeilen = [z for z in self._ab(ab) if (z[0], z[1]) in fruehere]
        return sorted(self._mit_status(zeilen, ab), key=lambda h: h.woche, reverse=True)

    def _eingereichte(self, bis: date) -> Set[Tuple[date, str]]:
        return (
            self._eingereichte_bis(bis) if self._eingereichte_bis is not None else set()
        )

    def _mit_status(
        self, zeilen: List[Tuple[date, str, Dict[str, Any]]], woche: date
    ) -> List[Haeppchen]:
        eingereicht = self._eingereichte(self.diese_woche())
        frei = (
            self._freigegebene_ab(woche) if self._freigegebene_ab is not None else None
        )
        liste = [_haeppchen(w, a, i) for w, a, i in zeilen]
        return sorted(
            [
                replace(
                    h,
                    freigegeben=frei is not None and (h.woche, h.art) in frei,
                    eingereicht=(h.woche, h.art) in eingereicht,
                )
                for h in liste
                if h is not None
            ],
            key=lambda h: (h.woche, ARTEN.index(h.art)),
        )

    def freigeben(
        self, woche: date, art: str, gesehen: Optional[Dict[str, Any]] = None
    ) -> None:
        """
        Der eine Klick: das Haeppchen fuer Woche und Art erscheint ab jetzt (#933). Mit
        ``gesehen`` (dem Inhalt, den der Admin vor sich hatte) nur, wenn ihn inzwischen
        niemand ersetzt hat, etwa ein Skript mit einem neuen Entwurf.
        """
        self._pruefen(woche, art)
        ergebnis = (
            self._freigeben(woche, art, gesehen)
            if self._freigeben is not None
            else None
        )
        if ergebnis is None:
            raise HaeppchenUngueltig("Für diese Woche und Art gibt es kein Häppchen.")
        if ergebnis is False:
            raise HaeppchenInzwischenGeaendert(
                "Das Häppchen wurde inzwischen geändert. Bitte die Liste ansehen und "
                "erneut freigeben."
            )
        self._vergessen()

    def vergessen(self) -> None:
        """Nach einer Aenderung an der Tabelle von aussen (Uebung zurueckgezogen)."""
        self._vergessen()

    def vorlagen(self) -> Dict[str, Tuple[Optional[Dict[str, Any]], int]]:
        """
        Je Art das naechste Haeppchen aus dem Vorrat, das noch nicht gelaufen ist, und wie
        viele noch uebrig sind (Admin-Seite). Gelaufen ist eines, dessen Aussage schon in
        einem gespeicherten Haeppchen steht, egal welcher Woche, Art oder ob freigegeben:
        So nimmt der Schnellweg nichts zweimal, auch nichts, das schon als Entwurf
        verplant ist. Ist der Vorrat einer Art aufgebraucht: (None, 0).
        """
        gelaufen = self._gelaufene_aussagen()
        ergebnis: Dict[str, Tuple[Optional[Dict[str, Any]], int]] = {}
        for art in ARTEN:
            offen = [
                v
                for v in (self._vorrat if self._vorrat is not None else VORRAT).get(
                    art, []
                )
                if _regel_schluessel(v.get("aussage", "")) not in gelaufen
            ]
            ergebnis[art] = (copy.deepcopy(offen[0]) if offen else None, len(offen))
        return ergebnis

    def aus_vorrat_freigeben(self, woche: date, art: str) -> HaeppchenInhalt:
        """
        Der Schnellweg "Vorlage nehmen + freigeben": das naechste ungelaufene Haeppchen der
        Art aus dem Vorrat fuer die Woche festlegen und gleich freigeben. Nur, solange es
        fuer Woche und Art noch keines gibt; einen Entwurf ersetzt der Schnellweg nicht.
        """
        self._pruefen(woche, art)
        if any(w == woche and a == art for w, a, _ in self._ab(woche)):
            raise HaeppchenInzwischenGeaendert(
                "Für diese Woche und Art gibt es schon ein Häppchen. Bitte die Liste "
                "ansehen."
            )
        vorlage, _ = self.vorlagen()[art]
        if vorlage is None:
            raise HaeppchenUngueltig(
                "Der Vorrat für diese Art ist aufgebraucht. Bitte selbst schreiben."
            )
        inhalt = inhalt_pruefen(vorlage)
        if self._anlegen is not None:
            # Atomar: legt in der Zwischenzeit jemand einen Entwurf an, bleibt er stehen
            angelegt = self._anlegen(woche, art, inhalt.model_dump())
            self._vergessen()
            if not angelegt:
                raise HaeppchenInzwischenGeaendert(
                    "Für diese Woche und Art gibt es schon ein Häppchen. Bitte die Liste "
                    "ansehen."
                )
        else:
            self.setzen(woche, art, vorlage)
        self.freigeben(woche, art, inhalt.model_dump())
        return inhalt

    def _gelaufene_aussagen(self) -> Set[str]:
        if self._alle_inhalte is None:
            return set()
        return {
            _regel_schluessel(i.get("aussage", ""))
            for i in self._alle_inhalte()
            if isinstance(i, dict)
        }

    def setzen(self, woche: date, art: str, roh: Dict[str, Any]) -> HaeppchenInhalt:
        """Haeppchen fuer Woche und Art als Entwurf festlegen oder ersetzen (dann wieder Entwurf)."""
        self._pruefen(woche, art)
        inhalt = inhalt_pruefen(roh)
        self._setzen(woche, art, inhalt.model_dump())
        self._vergessen()
        return inhalt

    def loeschen(self, woche: date, art: str) -> None:
        """
        Haeppchen entfernen. Gepflegte vergangener Wochen bleiben (das M in "N von M");
        eingereichte gehen immer, etwa nach einer Meldung.
        """
        if (woche, art) not in self._eingereichte(self.diese_woche()):
            self._pruefen(woche, art)
        self._loeschen(woche, art)
        self._vergessen()

    def _pruefen(self, woche: date, art: str) -> None:
        if art not in ARTEN:
            raise HaeppchenUngueltig("Unbekannte Art.")
        if woche.weekday() != 0:
            raise HaeppchenUngueltig("Die Woche ist ihr Montag.")
        if woche < self.diese_woche():
            raise HaeppchenUngueltig(
                "Für vergangene Wochen lässt sich kein Häppchen mehr festlegen."
            )

    def _vergessen(self) -> None:
        with self._sperre:
            self._cache = None
            self._auffrischen_cache = None
            self._regeln_cache = None


def inhalt_gleich(a: Any, b: Any) -> bool:
    """
    Zwei rohe Inhalte gleich, wobei ein leeres optionales Feld (None) wie ein fehlendes
    zaehlt: ein Entwurf von vor Masche und Hilfe bleibt so freigebbar (Freigabe mit dem
    gesehenen Inhalt, #933).
    """
    if not isinstance(a, dict) or not isinstance(b, dict):
        return a == b

    def ohne_leere(d: Dict[str, Any]) -> Dict[str, Any]:
        return {k: v for k, v in d.items() if v is not None}

    return ohne_leere(a) == ohne_leere(b)


def _regel_schluessel(regel: Any) -> str:
    return " ".join(str(regel).split()).lower()


def _haeppchen(woche: date, art: str, roh: Any) -> Optional[Haeppchen]:
    try:
        return Haeppchen(woche, art, HaeppchenInhalt.model_validate(roh))
    except Exception as e:
        # Ein Inhalt nach einer alten Regel: lieber fehlt das Haeppchen als ein halbes
        logger.warning(f"Haeppchen {art} {woche} ungueltig: {type(e).__name__}")
        return None


# Vorrat je Art (Admin-Seite "Haeppchen", 09.12.2026): Haeppchen, die der Admin mit einem
# Klick fuer eine Woche uebernimmt und freigibt ("Vorlage nehmen + freigeben"). Der
# Schnellweg nimmt je Art das erste, das noch nicht gelaufen ist (``vorlagen``);
# neue hinten anhaengen. Eigene Formulierungen; als Quelle nur der Werktitel, keine Namen.
# Der erste Eintrag je Art ist der Startinhalt des Klickdummys vom 08.12.2026.
VORRAT: Dict[str, List[Dict[str, Any]]] = {
    "antworten": [
        {
            "kontext": "📰 Zeitungskommentar",
            "aussage": "Die Wärmepumpe ist ein teurer Zwang. Im Altbau frierst du damit.",
            "antworten": [
                {
                    "text": "Erst informieren, dann posten. Schon mal was von Förderung gehört?",
                    "urteil": "klingt nach Befehl",
                },
                {
                    "text": "Wärmepumpe im Altbau? Hält warm. Mit Förderung oft billiger als Gas.",
                    "urteil": "wirkt",
                    "mit_quelle": True,
                },
                {
                    "text": "Nein, das ist kein Zwang, und frieren tut da keiner. Alles Mythos.",
                    "urteil": "verteidigt nur",
                },
            ],
            "beste": "b",
            "regel": "🌱 Sag, wofür du bist.",
            "beispiel": "„Mit Wärmepumpe ist dir der Gaspreis egal.“",
            "warum_begriff": "Hoffnung statt Kritik",
            "warum": "Die beste Antwort zeigt, was du gewinnst, und weckt weniger Abwehr.",
            "quelle": (
                "Cheatsheet Kommunikationspsychologie Grundlagen, Abschnitt Emotionale "
                "Ansprache"
            ),
            "masche": "Angst vor Kosten",
            "masche_motiv": "💸",
            "hilfe": "Achte darauf, wer hier Angst macht und was man gewinnt.",
        },
    ],
    "nachfragen": [
        {
            "kontext": "👪 Familienchat",
            "aussage": "Das Heizungsgesetz ruiniert den Mittelstand. Das weiß doch jeder.",
            "antworten": [
                {
                    "text": "Und was kostet dich Gas, wenn der Preis wieder steigt?",
                    "urteil": "lenkt ab",
                    "etikett": "↩️ Gegenfrage",
                },
                {
                    "text": "Wie genau ruiniert es den Mittelstand? Erklär's mir mal.",
                    "urteil": "öffnet",
                    "etikett": "🔧 Wie genau?",
                },
                {
                    "text": "Woher hast du das? Und was würde dich umstimmen?",
                    "urteil": "macht defensiv",
                    "etikett": "🔍 Woher?",
                },
            ],
            "beste": "b",
            "restsatz": "Manchmal bringt eine echte Frage mehr als jedes Argument.",
            "regel": "🔧 Frag nach dem Wie.",
            "beispiel": "„Wie genau?“ statt „Warum?“",
            "warum_begriff": "Frag nach dem Wie, nicht nach dem Warum",
            "warum": (
                "Ein Wie lässt die Person selbst merken, wo ihr Wissen endet; ein Warum lädt "
                "nur zur Rechtfertigung ein."
            ),
            "quelle": (
                "Cheatsheet Kommunikationspsychologie Grundlagen, Abschnitt Konflikt- und "
                "Abwehrmanagement; Forschung zur Illusion der Erklärtiefe"
            ),
            "masche": "Das weiß doch jeder",
            "masche_motiv": "📣",
            "hilfe": "Achte darauf, welche Frage wirklich wissen will, wie es gemeint ist.",
        },
    ],
    "einladen": [
        {
            "kontext": "👥 Deine Gruppe",
            "aussage": (
                "Ihr müsst endlich aufs Rad umsteigen, sonst wird das nichts mit dem Klima!"
            ),
            "antworten": [
                {
                    "text": "Rad statt Auto: Pflicht für alle, denen das Klima wichtig ist.",
                    "urteil": "bleibt Pflicht",
                },
                {
                    "text": (
                        "Probier's eine Woche: Mit dem Rad bist du oft schneller als im Stau."
                    ),
                    "urteil": "lädt ein",
                },
                {
                    "text": "Wer noch jeden Weg mit dem Auto fährt, hat nichts verstanden.",
                    "urteil": "urteilt nur",
                },
            ],
            "beste": "b",
            "restsatz": "Gut gemeint, aber „Ihr müsst“ klingt nach Befehl.",
            "regel": "🌱 Lad ein, statt zu fordern.",
            "beispiel": "„Probier's eine Woche“ statt „Ihr müsst“.",
            "warum_begriff": "Reaktanz",
            "warum": (
                "„Du musst …“ weckt Trotz. Die beste Antwort lädt ein und lässt die "
                "Entscheidung bei den anderen."
            ),
            "quelle": (
                "Cheatsheet Kommunikationspsychologie Grundlagen, Abschnitt Barrieren und "
                "Abwehr"
            ),
            "masche": "Druck mit „Ihr müsst“",
            "masche_motiv": "📢",
            "hilfe": "Achte darauf, welche Antwort die Wahl bei den anderen lässt.",
        },
    ],
}

# Der erste Eintrag je Art (Startinhalt vom 08.12.2026)
STARTINHALT: Dict[str, Dict[str, Any]] = {
    art: liste[0] for art, liste in VORRAT.items()
}


_service: Optional[HaeppchenService] = None


def get_haeppchen_service() -> HaeppchenService:
    global _service
    if _service is None:
        from repositories.haeppchen_repository import get_haeppchen_repository

        _service = HaeppchenService(
            fuer_woche=lambda w: get_haeppchen_repository().fuer_woche(w),
            ab=lambda w: get_haeppchen_repository().ab(w),
            regeln_bis=lambda w: get_haeppchen_repository().inhalte_bis(w),
            setzen=lambda w, a, i: get_haeppchen_repository().setzen(w, a, i),
            loeschen=lambda w, a: get_haeppchen_repository().loeschen(w, a),
            freigegebene_ab=lambda w: get_haeppchen_repository().freigegebene_ab(w),
            freigeben=lambda w, a, g: get_haeppchen_repository().freigeben(w, a, g),
            alle_inhalte=lambda: get_haeppchen_repository().alle_inhalte(),
            anlegen=lambda w, a, i: get_haeppchen_repository().anlegen(w, a, i),
            freigegebene_bis=lambda w: get_haeppchen_repository().freigegebene_bis(w),
            nachruecken=_nachruecken,
            eingereichte_bis=lambda w: get_haeppchen_repository().eingereichte_bis(w),
        )
    return _service


def _nachruecken(woche: date) -> None:
    from services.uebung_einreichung_service import get_uebung_einreichung_service

    get_uebung_einreichung_service().nachruecken(woche)


def haeppchen_service_setzen(service: Optional[HaeppchenService]) -> None:
    """Fuer Tests: einen eigenen Dienst einsetzen (None: wieder aus der Datenbank)."""
    global _service
    _service = service
