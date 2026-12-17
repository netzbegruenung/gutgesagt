"""
Saal-Spruch (services/saal_spruch_service.py, Schalter ``saal_spruch``).

- ``router`` unter /api/v1/saal-spruch, ohne Anmeldung: ``GET /heute`` liefert den
  Saal-Spruch fuer die Startseite, ``{"spruch": null}`` ohne Spruch und ``{"spruch": null,
  "aktiv": false}``, solange der Schalter nicht wirkt. Laeuft ein Anlass (``anlass``:
  "bdk" im BDK-Zeitfenster der Admin-Einstellungen, services/bdk_hinweis.py), nur der
  Spruch von heute; sonst der juengste seit Montag, die "Aussage der Woche"
  (Rueckkehr-Rundgang 07.12.2026: eine Woche nach der BDK stand noch "zur BDK" da).
  Ohne Anlass und mit einem freigegebenen Kontern-Haeppchen dieser Woche kein Spruch: Das
  Haeppchen ist dann die Aussage der Woche (``haeppchen_diese_woche``); nur eine Aktion mit
  Anlass-Titel an ihrem eigenen Tag geht vor (Entscheidung 12.12.2026). Nie 404: Die Startseite fragt bei jedem
  Aufruf, und ein 404 je Aufruf sperrte am Gateway ein ganzes Saal-WLAN
  (docs/ARCHITECTURE.md). Nur der oeffentliche Text, nichts zur Person.
  Mit ``anlass_titel`` (seit v1.1.2, GLOSSARY.md "Aktion"): der Anlass der Aktion, nur an
  ihrem eigenen Tag; die Karte heisst dann "Heute im Netz: <anlass_titel>". Ein Eintrag vom
  Montag traegt am Dienstag weiter die Aussage der Woche, aber nicht mehr "Heute im Netz".
- ``admin_router`` unter /api/v1/moderation/saal-sprueche, nur Admins: Sprueche ab heute
  lesen, je Tag festlegen (mit optionalem Anlass-Titel) und entfernen. Das geht auch bei
  Schalter aus, damit die Sprueche vor dem Einschalten bereitstehen. ``POST /import``
  liest eine Aktionen-Datei (YAML, Text im JSON-Feld ``inhalt``): mit ``uebernehmen``
  false nur die Vorschau, mit true legt er die Tage fest. Nur Datum, Anlass und Aussage
  werden gespeichert; Links, Kanaltexte und alles andere in der Datei bleiben unbeachtet.

Ob die Suche zum Spruch Antworten findet (Rundgang 2, 28.11.2026): ``/heute`` sagt es in
``antworten``, damit die Startseite statt "Antworten ansehen" (Sackgasse "noch nichts
drin") zum Beitragen fuehrt; das Speichern im Admin liefert die Trefferzahl in
``treffer_gespeichert``, damit der Admin bei 0 gleich gewarnt wird. Gezaehlt wird mit
search.treffer_zaehlen, ohne Aussage, Suchereignis oder Zaehler; fuer die Startseite
hoechstens alle ANTWORTEN_CACHE_SEKUNDEN je Text und nur im Hintergrund (``treffer``).
Haengt eine neue Antwort an einem Spruch mit gemerkten 0 Treffern, zaehlt er sofort neu
(``antwort_gespeichert``, aus den vier Speicherwegen der Beitragstypen).
"""

import asyncio
import time
from datetime import date
from typing import Dict, List, Literal, Optional, Set, Tuple

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import require_admin
from infrastructure.database.models import (
    ANLASS_TEXT_MAX,
    ANLASS_TITEL_MAX,
    SAAL_SPRUCH_MAX,
)
from services.saal_spruch_service import (
    IMPORT_MAX_ZEICHEN,
    ImportZeile,
    SaalSpruch,
    SaalSpruchService,
    SaalSpruchUngueltig,
    get_saal_spruch_service,
)
from services.bdk_hinweis import bdk_hinweis_an
from services.schalter_service import schalter_wirksam

logger = get_logger(__name__)

# Der Saal-Spruch gehoert seit dem Schalter-Umbau zum Paket k_begruessung
SCHALTER = "k_begruessung"

router = APIRouter()
admin_router = APIRouter()

# Die Startseite fragt bei jedem Aufruf; gesucht wird hoechstens so oft je Spruch.
ANTWORTEN_CACHE_SEKUNDEN = 300.0
# Scheitert das Zaehlen, wird es erst nach dieser Zeit wieder versucht (kein Stau bei Qdrant weg)
FEHLER_CACHE_SEKUNDEN = 60.0
# Laenger zaehlt niemand: im Hintergrund fuer die Startseite, beim Speichern fuer den Admin
ZAEHLEN_TIMEOUT_SEKUNDEN = 10.0
# Text -> (Trefferzahl oder None nach Fehler, gezaehlt um); wenige Eintraege
_treffer_cache: Dict[str, Tuple[Optional[int], float]] = {}
# Laufende Zaehlungen je Text: hoechstens eine (Single-Flight)
_laufend: Dict[str, "asyncio.Task[Optional[int]]"] = {}
# Texte, die nach der laufenden Zaehlung noch einmal gezaehlt werden: je Text hoechstens einmal
_nachzaehlen: Set[str] = set()


async def _treffer_zaehlen(text: str) -> int:
    # Spaet importiert: search.py zieht die ganze Suchpipeline nach
    from api.v1.search import treffer_zaehlen

    return await treffer_zaehlen(text)


async def _zaehlen_und_merken(text: str) -> Optional[int]:
    try:
        anzahl: Optional[int] = await asyncio.wait_for(
            _treffer_zaehlen(text), ZAEHLEN_TIMEOUT_SEKUNDEN
        )
    except Exception as e:
        # Nur der Fehlertyp; ohne Zahl bleibt die Karte, wie sie war
        logger.warning(f"Saal-Spruch: Treffer nicht gezaehlt: {type(e).__name__}")
        anzahl = None
    if text not in _treffer_cache and len(_treffer_cache) >= 8:
        _treffer_cache.clear()
    _treffer_cache[text] = (anzahl, time.monotonic())
    return anzahl


def _gueltig(eintrag: Tuple[Optional[int], float]) -> bool:
    anzahl, um = eintrag
    frist = ANTWORTEN_CACHE_SEKUNDEN if anzahl is not None else FEHLER_CACHE_SEKUNDEN
    return time.monotonic() - um < frist


async def treffer(text: str, frisch: bool = False) -> Optional[int]:
    """
    Trefferzahl der Suche zum Spruch; None, solange sie unbekannt ist oder die Suche
    scheiterte. Die Startseite wartet nie auf die Suche (stale-while-revalidate): Sie
    bekommt den gemerkten Wert, auch einen abgelaufenen, und ein Abgelaufener wird im
    Hintergrund neu gezaehlt, je Text hoechstens einmal zugleich. ``frisch`` (Speichern im
    Admin) zaehlt sofort und wartet darauf.
    """
    if frisch:
        return await _zaehlen_und_merken(text)
    eintrag = _treffer_cache.get(text)
    if eintrag is None or not _gueltig(eintrag):
        _im_hintergrund_zaehlen(text)
    return eintrag[0] if eintrag is not None else None


def _im_hintergrund_zaehlen(text: str) -> None:
    """Startet die Zaehlung im Hintergrund, je Text hoechstens eine zugleich."""
    if text in _laufend:
        return
    aufgabe = asyncio.create_task(_zaehlen_und_merken(text))
    _laufend[text] = aufgabe
    aufgabe.add_done_callback(lambda _a: _laufend.pop(text, None))


def _vergleichbar(text: str) -> str:
    return " ".join(text.split()).casefold()


def _neu_zaehlen_wenn_ohne(text: str) -> None:
    """
    Zaehlt den Spruch sofort neu, wenn er gemerkt 0 Treffer hat. Laeuft schon eine
    Zaehlung, hat sie die neue Antwort vielleicht nicht gesehen: dann direkt danach.
    """
    laufend = _laufend.get(text)
    if laufend is not None:
        # Mehrere Antworten waehrend einer Zaehlung: nur eine Nachzaehlung (Review #888)
        if text not in _nachzaehlen:
            _nachzaehlen.add(text)
            # Laeuft nach dem Callback aus _im_hintergrund_zaehlen, der _laufend raeumt
            # (Callbacks in der Reihenfolge des Anhaengens)
            laufend.add_done_callback(lambda a: _nach_der_zaehlung(text, a))
        return
    eintrag = _treffer_cache.get(text)
    if eintrag is None or eintrag[0] != 0:
        return
    _im_hintergrund_zaehlen(text)


def _nach_der_zaehlung(text: str, aufgabe: "asyncio.Task[Optional[int]]") -> None:
    _nachzaehlen.discard(text)
    # Abgebrochen (Herunterfahren): nichts Neues starten
    if not aufgabe.cancelled():
        _neu_zaehlen_wenn_ohne(text)


def antwort_gespeichert(*aussage_texte: Optional[str]) -> None:
    """
    Ein neuer Beitrag haengt jetzt als Antwort an einer Aussage (Zwei-Konten-Rundgang
    28.11.2026, Fund 1): Ist sie ein gemerkter Saal-Spruch mit 0 Treffern, zaehlt er
    gleich neu, statt bis zu ANTWORTEN_CACHE_SEKUNDEN "noch keine Antwort" zu zeigen.
    Mitgegeben werden der geschickte Aussagetext und der Text der verknuepften Aussage
    (add_statement nimmt eine sehr aehnliche vorhandene). Nur ein Vergleich mit den
    wenigen gemerkten Spruechen; gesucht wird nur, wenn die Karte sonst falsch waere.
    Wirft nie: Das Speichern des Beitrags ist schon gelungen.
    """
    try:
        gesucht = {_vergleichbar(t) for t in aussage_texte if t and t.strip()}
        bekannt = set(_treffer_cache) | set(_laufend)
        for text in [t for t in bekannt if _vergleichbar(t) in gesucht]:
            _neu_zaehlen_wenn_ohne(text)
    except Exception as e:
        logger.warning(
            f"Saal-Spruch: Neuzaehlung nicht angestossen: {type(e).__name__}"
        )


def anlass_heute() -> Optional[str]:
    """
    Der Anlass, der heute laeuft: "bdk" im BDK-Zeitfenster (``bdk_hinweis_von`` bis
    ``bdk_hinweis_bis``), sonst None. Ein Lesefehler heisst kein Anlass: Die Karte steht
    dann als "Aussage der Woche" da, statt auszufallen.
    """
    try:
        return "bdk" if bdk_hinweis_an() else None
    except Exception as e:
        logger.warning(f"Saal-Spruch: Anlass nicht gelesen: {type(e).__name__}")
        return None


def _anlass() -> Optional[str]:
    return anlass_heute()


def haeppchen_diese_woche() -> bool:
    """
    Ob die Startseite diese Woche ein freigegebenes Kontern-Haeppchen zeigt (Schalter
    ``haeppchen``). Dann traegt das Haeppchen die Aussage der Woche, und die Saal-Spruch-Karte
    tritt ausserhalb eines Anlasses zurueck: sonst stuenden zwei "Aussagen der Woche" auf der
    Startseite, und die zweite naehme dem Trichter die Hauptrolle. Ein Fehler heisst nein.
    """
    try:
        from api.v1.haeppchen import SCHALTER as HAEPPCHEN_SCHALTER
        from services.haeppchen_service import get_haeppchen_service

        if not schalter_wirksam(HAEPPCHEN_SCHALTER):
            return False
        liste, _ = get_haeppchen_service().aktuelle()
        # Ein Ersatz-Haeppchen (das zuletzt freigegebene, 17.12.2026) zaehlt nicht (Review PR #1086)
        return any(h.ersatz_aus is None for h in liste)
    except Exception as e:
        logger.warning(f"Saal-Spruch: Haeppchen nicht gelesen: {type(e).__name__}")
        return False


def _haeppchen_da() -> bool:
    return haeppchen_diese_woche()


class HeuteResponse(BaseModel):
    # null: heute kein Spruch (oder Schalter aus)
    spruch: Optional[str]
    # false: Schalter saal_spruch aus (statt 404, die Startseite fragt automatisch)
    aktiv: bool = True
    # Findet die Suche zum Spruch etwas? null: kein Spruch oder nicht gezaehlt
    antworten: Optional[bool] = None
    # Der Anlass, solange er laeuft ("bdk"); null: Die Karte heisst "Aussage der Woche"
    anlass: Optional[str] = None
    # Anlass-Titel der Aktion, nur an ihrem eigenen Tag ("❄️ Eis am Windrad"); null: keiner
    anlass_titel: Optional[str] = None


class SpruchRequest(BaseModel):
    # Die genaue Pruefung (Leerraum, Steuerzeichen, Laenge nach dem Bereinigen) machen
    # spruch_bereinigen und anlass_bereinigen; hier nur eine grobe Grenze gegen sehr
    # grosse Anfragen.
    text: str = Field(..., max_length=SAAL_SPRUCH_MAX * 4)
    # Leer oder fehlend: ohne Anlass
    anlass_titel: Optional[str] = Field(None, max_length=ANLASS_TITEL_MAX * 4)


class SpruchEintrag(BaseModel):
    datum: date
    text: str
    anlass_titel: Optional[str] = None


class SpruchListeResponse(BaseModel):
    sprueche: List[SpruchEintrag]
    schalter_wirksam: bool
    # Der heutige Tag in deutscher Zeit (Europe/Berlin), fuer das Formular
    heute: date
    text_max: int = SAAL_SPRUCH_MAX
    # Hoechstlaenge des Anlass-Texts ohne das Emoji vorn
    anlass_max: int = ANLASS_TEXT_MAX
    # Nur nach dem Speichern: Trefferzahl der Suche zum gespeicherten Spruch (0: Warnung)
    treffer_gespeichert: Optional[int] = None


class ImportRequest(BaseModel):
    # Der Text der YAML-Datei; die Grenze schuetzt vor sehr grossen Anfragen
    inhalt: str = Field(..., max_length=IMPORT_MAX_ZEICHEN)
    # false: nur Vorschau; true: Tage mit "neu" oder "ersetzt" festlegen
    uebernehmen: bool = False


class ImportZeileAntwort(BaseModel):
    datum: Optional[date]
    text: Optional[str]
    anlass_titel: Optional[str]
    stand: Literal["neu", "ersetzt", "gleich", "vergangen", "fehler"]
    hinweis: Optional[str] = None


class ImportResponse(BaseModel):
    zeilen: List[ImportZeileAntwort]
    # Wie viele Tage gespeichert wurden (0 bei der Vorschau)
    uebernommen: int = 0
    # Nach dem Uebernehmen die neue Liste ab heute, sonst null
    liste: Optional[SpruchListeResponse] = None


def _service() -> SaalSpruchService:
    return get_saal_spruch_service()


def _liste(service: SaalSpruchService) -> SpruchListeResponse:
    return SpruchListeResponse(
        sprueche=[
            SpruchEintrag(datum=s.datum, text=s.text, anlass_titel=s.anlass_titel)
            for s in service.kommende()
        ],
        schalter_wirksam=schalter_wirksam(SCHALTER),
        heute=service.heutiger_tag(),
    )


@router.get("/heute", response_model=HeuteResponse)
async def heute(service: SaalSpruchService = Depends(_service)) -> HeuteResponse:
    # schalter_wirksam liest bei abgelaufenem Cache die Schalter aus der Datenbank
    if not await asyncio.to_thread(schalter_wirksam, SCHALTER):
        return HeuteResponse(spruch=None, aktiv=False)
    anlass = await asyncio.to_thread(_anlass)
    # heute() und diese_woche() fangen Lesefehler selbst ab: dann kein Spruch statt 500.
    # Waehrend eines Anlasses nur der von heute, sonst hiesse ein alter "Heute im Netz".
    spruch: Optional[SaalSpruch]
    if not anlass and await asyncio.to_thread(_haeppchen_da):
        # Ohne Anlass traegt ein Haeppchen dieser Woche die Aussage der Woche (eine Karte,
        # ein Ziel). Ausnahme: eine Aktion mit Anlass-Titel an ihrem eigenen Tag geht vor
        # (Sebastian 12.12.2026: "Ja, Anlass geht vor").
        spruch = await asyncio.to_thread(service.heute)
        if spruch is None or not spruch.anlass_titel:
            return HeuteResponse(spruch=None)
    else:
        lesen = service.heute if anlass else service.diese_woche
        spruch = await asyncio.to_thread(lesen)
    if spruch is None:
        return HeuteResponse(spruch=None, anlass=anlass)
    anzahl = await treffer(spruch.text)
    # Der Anlass-Titel nur am eigenen Tag: Am Dienstag hiesse ein Anlass vom Montag sonst
    # noch "Heute im Netz" (wie "zur BDK" eine Woche nach der BDK, Rueckkehr-Rundgang)
    am_tag = spruch.datum == service.heutiger_tag()
    return HeuteResponse(
        spruch=spruch.text,
        antworten=None if anzahl is None else anzahl > 0,
        anlass=anlass,
        anlass_titel=spruch.anlass_titel if am_tag else None,
    )


@admin_router.get("", response_model=SpruchListeResponse)
async def sprueche(
    admin_user: str = Depends(require_admin),
    service: SaalSpruchService = Depends(_service),
) -> SpruchListeResponse:
    try:
        return await asyncio.to_thread(_liste, service)
    except Exception as e:
        logger.error(f"Saal-Sprueche nicht gelesen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@admin_router.put("/{datum}", response_model=SpruchListeResponse)
async def festlegen(
    datum: date,
    anfrage: SpruchRequest,
    admin_user: str = Depends(require_admin),
    service: SaalSpruchService = Depends(_service),
) -> SpruchListeResponse:
    try:
        text = await asyncio.to_thread(
            service.setzen, datum, anfrage.text, anfrage.anlass_titel
        )
        liste = await asyncio.to_thread(_liste, service)
    except SaalSpruchUngueltig as e:
        raise HTTPException(status_code=422, detail=e.antworttext)
    except Exception as e:
        logger.error(
            f"Saal-Spruch nicht gespeichert: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(f"Saal-Spruch festgelegt von {log_pseudonym(admin_user)}")
    # Frisch gezaehlt: Ein Admin, der gerade eine Antwort ergaenzt hat, sieht den neuen Stand
    liste.treffer_gespeichert = await treffer(text, frisch=True)
    return liste


@admin_router.delete("/{datum}", status_code=204)
async def entfernen(
    datum: date,
    admin_user: str = Depends(require_admin),
    service: SaalSpruchService = Depends(_service),
) -> Response:
    try:
        await asyncio.to_thread(service.loeschen, datum)
    except Exception as e:
        logger.error(f"Saal-Spruch nicht entfernt: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(f"Saal-Spruch entfernt von {log_pseudonym(admin_user)}")
    return Response(status_code=204)


def _zeile(z: ImportZeile) -> ImportZeileAntwort:
    return ImportZeileAntwort(
        datum=z.datum,
        text=z.text,
        anlass_titel=z.anlass_titel,
        stand=z.stand,
        hinweis=z.hinweis,
    )


@admin_router.post("/import", response_model=ImportResponse)
async def importieren(
    anfrage: ImportRequest,
    admin_user: str = Depends(require_admin),
    service: SaalSpruchService = Depends(_service),
) -> ImportResponse:
    """Aktionen-Datei: Vorschau oder Uebernehmen (siehe Moduldoku)."""
    try:
        if anfrage.uebernehmen:
            zeilen, uebernommen = await asyncio.to_thread(
                service.importieren, anfrage.inhalt
            )
            liste: Optional[SpruchListeResponse] = await asyncio.to_thread(
                _liste, service
            )
        else:
            zeilen = await asyncio.to_thread(service.import_vorschau, anfrage.inhalt)
            uebernommen, liste = 0, None
    except SaalSpruchUngueltig as e:
        raise HTTPException(status_code=422, detail=e.antworttext)
    except Exception as e:
        logger.error(f"Aktionen-Datei nicht gelesen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if anfrage.uebernehmen:
        logger.info(
            f"Aktionen importiert von {log_pseudonym(admin_user)}: {uebernommen} Tage"
        )
    return ImportResponse(
        zeilen=[_zeile(z) for z in zeilen], uebernommen=uebernommen, liste=liste
    )
