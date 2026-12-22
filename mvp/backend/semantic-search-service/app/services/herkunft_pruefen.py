"""
Herkunft pruefen (#759, GLOSSARY.md "Herkunft pruefen"): nachts die Links aller
sichtbaren Herkuenfte abrufen und tote oder umgezogene fuer Admins auflisten.

- Nur mit dem Schalter ``herkunft_pruefen`` (services/schalter_service.py). Ist er aus,
  laeuft kein Lauf, nichts wird abgerufen oder gespeichert; die Admin-Liste ist leer.
  Wird er waehrend eines Laufs ausgeschaltet, hoert der Lauf nach dem aktuellen Link auf.
- Der Abruf selbst steht in utils/sicherer_abruf.py (nur http/https, IP-Pruefung beim
  Verbinden, Zeitgrenzen). Hier: welche Links, in welchem Abstand, was gespeichert wird.
- Hoeflich: ein Link nach dem anderen, mindestens ``ABSTAND_SEKUNDEN`` dazwischen,
  hoechstens ``HERKUENFTE_HOECHSTENS`` je Lauf; eine Adresse, die mehrere Herkuenfte
  teilen, nur einmal.
- Bremst ein Host (429, 503), laesst der Lauf seine uebrigen Links bis zur naechsten Nacht
  in Ruhe; ihr Stand bleibt.
- Am Beitrag aendert sich nichts. Gespeichert wird je Herkunft nur Adresse, Ergebnis,
  Status, Weiterleitungsziel und Zeitpunkte (Tabelle ``herkunft_pruefung``).
- Fehltage (#1094): Nur mit dem Schalter ``herkunft_zustand`` zaehlt der Lauf am Ende je
  gescheitertem Link einen Tag; die Auswertung zeigt ihn erst ab mehreren als tot
  (domain/herkunft_einordnung.py). War die Haelfte der Adressen nicht erreichbar, liegt es
  eher am eigenen Netz: Dann zaehlen nur 404 und 410.
- Takt: stuendlich nachsehen; faellig ist ein Lauf einmal je UTC-Tag zwischen
  ``NACHT_STUNDE`` und ``NACHT_ENDE_STUNDE`` Uhr. Ein Admin kann einen Lauf auch sofort
  anstossen.
- Schalter aus: Der Takt leert die Tabelle einmal (nichts bleibt gespeichert, auch nicht
  zu inzwischen geloeschten Herkuenften) und tut danach nichts mehr, bis er wieder an ist.
- Fehler loggen nur ihren Typ: Datenbankfehler tragen sonst Adressen im Text.
"""

import asyncio
import uuid
from dataclasses import dataclass, replace
from datetime import datetime, timezone
from typing import Awaitable, Callable, List, Optional, Set
from urllib.parse import urlsplit

from core.logging import get_logger
from domain import herkunft_einordnung
from repositories.herkunft_pruefung_repository import (
    HerkunftPruefungRepository,
    HerkunftPruefungStand,
)
from utils import sicherer_abruf
from utils.sicherer_abruf import Abrufergebnis

logger = get_logger(__name__)

SCHALTER = "herkunft_pruefen"
# Zustand in der Auswertung zeigen und dafuer Fehltage zaehlen (#1094)
SCHALTER_ZUSTAND = "herkunft_zustand"
ABSTAND_SEKUNDEN = 1.0
HERKUENFTE_HOECHSTENS = 2000
AUFFAELLIGE_HOECHSTENS = 200
# Faellig nur in diesem Fenster (UTC), damit "nachts" auch nach einem Neustart gilt
NACHT_STUNDE = 2
NACHT_ENDE_STUNDE = 6
TAKT_SEKUNDEN = 60 * 60
# Danach bekommt der Host in diesem Lauf keine Anfrage mehr
GEBREMST_STATUS = frozenset({429, 503})


@dataclass(frozen=True)
class HerkunftLink:
    id: uuid.UUID
    adresse: str


def ist_link(adresse: Optional[str]) -> bool:
    """Nur Herkuenfte mit http- oder https-Adresse; eine Rede oder ein Buch nicht."""
    if not adresse:
        return False
    klein = adresse.strip().lower()
    return klein.startswith("http://") or klein.startswith("https://")


def _host(adresse: str) -> str:
    try:
        return (urlsplit(adresse).hostname or "").lower()
    except ValueError:
        return ""


class HerkunftPruefenService:
    def __init__(
        self,
        repository: HerkunftPruefungRepository,
        herkuenfte_laden: Callable[[], Awaitable[List[HerkunftLink]]],
        wirksam: Callable[[], bool],
        pruefen: Optional[Callable[[str], Awaitable[Abrufergebnis]]] = None,
        abstand_sekunden: float = ABSTAND_SEKUNDEN,
        uhr: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
        fehltage_zaehlen: Callable[[], bool] = lambda: False,
    ):
        self._repository = repository
        self._laden = herkuenfte_laden
        self._wirksam = wirksam
        self._pruefen = pruefen
        self._abstand = abstand_sekunden
        self._uhr = uhr
        self._fehltage_zaehlen = fehltage_zaehlen
        self._lauf: Optional[asyncio.Task] = None
        # Nach dem Ausschalten einmal geleert; None: noch nicht gesehen
        self._geleert: Optional[bool] = None

    @property
    def laeuft(self) -> bool:
        return self._lauf is not None and not self._lauf.done()

    def wirksam(self) -> bool:
        return self._wirksam()

    async def stand(self) -> HerkunftPruefungStand:
        """
        Alle auffaelligen gelesen und eingeordnet; die Liste nach Gruppe (echte Faelle
        zuerst), darin die am laengsten auffaelligen zuerst, hoechstens
        AUFFAELLIGE_HOECHSTENS. Die Zahlen je Gruppe gelten fuer alle.
        """
        # Alle auffaelligen lesen, nicht nur die Liste: Die Tabelle haelt hoechstens
        # HERKUENFTE_HOECHSTENS Zeilen (uebrige_loeschen nach jedem Lauf), die Zahlen je
        # Gruppe gelten damit fuer alle.
        roh = await asyncio.to_thread(
            self._repository.stand, sicherer_abruf.OK, HERKUENFTE_HOECHSTENS
        )
        return eingeordnet(roh, AUFFAELLIGE_HOECHSTENS)

    def anstossen(self) -> bool:
        """Einen Lauf im Hintergrund starten; False, wenn schon einer laeuft."""
        if self.laeuft:
            return False
        self._lauf = asyncio.create_task(self._lauf_ohne_ausnahme())
        return True

    async def _lauf_ohne_ausnahme(self) -> None:
        try:
            await self.lauf()
        except asyncio.CancelledError:
            raise
        except Exception as e:
            logger.error(f"Herkunft pruefen: Lauf abgebrochen: {type(e).__name__}")

    def abbrechen(self) -> None:
        """Beim Herunterfahren aus main.py: einen laufenden Lauf abbrechen."""
        if self.laeuft:
            self._lauf.cancel()

    async def aus_leeren(self) -> None:
        """Bei ausgeschaltetem Schalter einmal alle Ergebnisse loeschen."""
        if self._geleert:
            return
        entfernt = await asyncio.to_thread(self._repository.uebrige_loeschen, [])
        self._geleert = True
        if entfernt:
            logger.info(
                f"Herkunft pruefen: Schalter aus, {entfernt} Ergebnisse geloescht"
            )

    async def faellig(self) -> bool:
        jetzt = self._uhr()
        if not NACHT_STUNDE <= jetzt.hour < NACHT_ENDE_STUNDE:
            return False
        letzter = await asyncio.to_thread(self._repository.letzter_lauf)
        return letzter is None or letzter.astimezone(timezone.utc).date() < jetzt.date()

    async def lauf(self) -> int:
        """Alle Links pruefen; gibt zurueck, wie viele Adressen abgerufen wurden."""
        if not self._wirksam():
            return 0
        herkuenfte = [h for h in await self._laden() if ist_link(h.adresse)]
        if len(herkuenfte) >= HERKUENFTE_HOECHSTENS:
            logger.warning(
                f"Herkunft pruefen: Grenze von {HERKUENFTE_HOECHSTENS} Herkuenften "
                "erreicht, der Rest bleibt ungeprueft"
            )
        herkuenfte = herkuenfte[:HERKUENFTE_HOECHSTENS]
        pool = None
        if self._pruefen is None:
            pool = sicherer_abruf.neuer_pool()

            pruefen = sicherer_abruf.Linkpruefer(pool).pruefen
        else:
            pruefen = self._pruefen
        schon: dict = {}
        gebremst: Set[str] = set()
        fehlschlaege: dict = {
            sicherer_abruf.TOT: [],
            sicherer_abruf.NICHT_ERREICHBAR: [],
        }
        tag = self._uhr().astimezone(timezone.utc).date()
        abgerufen = 0
        try:
            for herkunft in herkuenfte:
                if not self._wirksam():
                    logger.info("Herkunft pruefen: Schalter aus, Lauf beendet")
                    return abgerufen
                adresse = herkunft.adresse.strip()
                ergebnis = schon.get(adresse)
                if ergebnis is None:
                    if _host(adresse) in gebremst:
                        continue
                    if abgerufen:
                        await asyncio.sleep(self._abstand)
                    ergebnis = await pruefen(adresse)
                    schon[adresse] = ergebnis
                    abgerufen += 1
                    if ergebnis.http_status in GEBREMST_STATUS:
                        gebremst.add(_host(ergebnis.ziel or adresse))
                if ergebnis.ergebnis in fehlschlaege:
                    fehlschlaege[ergebnis.ergebnis].append(herkunft.id)
                await asyncio.to_thread(
                    self._repository.speichern,
                    herkunft.id,
                    adresse[:2048],
                    ergebnis.ergebnis,
                    ergebnis.http_status,
                    (ergebnis.ziel or None) and ergebnis.ziel[:2048],
                    self._uhr(),
                    ergebnis.ergebnis != sicherer_abruf.OK,
                )
            entfernt = await asyncio.to_thread(
                self._repository.uebrige_loeschen, [h.id for h in herkuenfte]
            )
        finally:
            if pool is not None:
                await pool.aclose()
        await asyncio.to_thread(self._fehltage_fortschreiben, schon, fehlschlaege, tag)
        auffaellig = sum(1 for e in schon.values() if e.ergebnis != sicherer_abruf.OK)
        # Keine Adressen ins Log: Sie stehen in der Admin-Liste.
        logger.info(
            f"Herkunft pruefen: {abgerufen} Adressen geprueft, {auffaellig} auffaellig, "
            f"{entfernt} alte Eintraege entfernt"
        )
        return abgerufen

    def _fehltage_fortschreiben(self, schon: dict, fehlschlaege: dict, tag) -> None:
        if not self._fehltage_zaehlen():
            self._repository.fehltage_leeren()
            return
        gescheitert = list(fehlschlaege[sicherer_abruf.TOT])
        ohne_verbindung = sum(
            1 for e in schon.values() if e.ergebnis == sicherer_abruf.NICHT_ERREICHBAR
        )
        if ohne_verbindung * 2 < len(schon):
            gescheitert += fehlschlaege[sicherer_abruf.NICHT_ERREICHBAR]
        elif ohne_verbindung:
            logger.warning(
                f"Herkunft pruefen: {ohne_verbindung} von {len(schon)} Adressen nicht "
                "erreichbar, vermutlich das eigene Netz; sie zaehlen nicht als Fehltag"
            )
        self._repository.fehltag_zaehlen(gescheitert, tag)


def eingeordnet(stand: HerkunftPruefungStand, hoechstens: int) -> HerkunftPruefungStand:
    """Nach Gruppe sortieren (stabil: die Reihenfolge darin bleibt), zaehlen, kuerzen."""
    rang = {g: i for i, g in enumerate(herkunft_einordnung.GRUPPEN)}
    alle = sorted(stand.auffaellig, key=lambda z: rang.get(z.gruppe, 0))
    gruppen = {g: 0 for g in herkunft_einordnung.GRUPPEN}
    for z in alle:
        gruppen[z.gruppe] = gruppen.get(z.gruppe, 0) + 1
    return replace(stand, auffaellig=alle[:hoechstens], gruppen=gruppen)


async def pruefen_im_takt(
    service: HerkunftPruefenService, takt_sekunden: float = TAKT_SEKUNDEN
) -> None:
    """
    Hintergrund-Task aus main.py: stuendlich nachsehen, ob ein Lauf faellig ist. Bei
    ausgeschaltetem Schalter ruft er nichts ab und liest keine Herkuenfte; er leert nur
    einmal die Tabelle (``aus_leeren``).
    """
    while True:
        try:
            if not service.wirksam():
                await service.aus_leeren()
            else:
                service._geleert = False
                if not service.laeuft and await service.faellig():
                    service.anstossen()
        except Exception as e:
            logger.error(f"Herkunft pruefen: {type(e).__name__}")
        await asyncio.sleep(takt_sekunden)


def herkuenfte_aus_index(
    reference_service,
) -> Callable[[], Awaitable[List[HerkunftLink]]]:
    """Die sichtbaren Herkuenfte aus dem Suchindex (ohne gesperrte und geloeschte)."""

    async def laden() -> List[HerkunftLink]:
        eintraege = await reference_service.get_all(
            limit=HERKUENFTE_HOECHSTENS, offset=0
        )
        return [
            HerkunftLink(id=e.id, adresse=e.reference_string)
            for e in eintraege
            if ist_link(getattr(e, "reference_string", None))
        ]

    return laden


_service: Optional[HerkunftPruefenService] = None


def herkunft_pruefen_bauen() -> HerkunftPruefenService:
    """Der Dienst aus den globalen Teilen; beim Start aus main.py, merkt ihn sich."""
    from dependencies import get_reference_service
    from repositories.herkunft_pruefung_repository import (
        get_herkunft_pruefung_repository,
    )
    from services.schalter_service import notaus_wirksam, schalter_laeuft_irgendwo

    service = HerkunftPruefenService(
        get_herkunft_pruefung_repository(),
        herkuenfte_aus_index(get_reference_service()),
        # Not-Aus SEMANTIC_SEARCH_HERKUNFT_PRUEFEN_AKTIV, Standard an (Schalter-Umbau)
        lambda: notaus_wirksam(SCHALTER),
        fehltage_zaehlen=lambda: schalter_laeuft_irgendwo(SCHALTER_ZUSTAND),
    )
    herkunft_pruefen_service_setzen(service)
    return service


def herkunft_pruefen_service_setzen(service: Optional[HerkunftPruefenService]) -> None:
    """Beim Start aus main.py (und in Tests)."""
    global _service
    _service = service


def get_herkunft_pruefen_service() -> Optional[HerkunftPruefenService]:
    return _service
