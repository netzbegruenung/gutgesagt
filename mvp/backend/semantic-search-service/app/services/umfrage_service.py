"""
Einladung zur Nutzerumfrage (Glossar „Umfrage-Einladung“): ein Link zu einer Umfrage
ausserhalb der App, aus der Konfiguration. Ohne gueltigen Link gibt es nichts davon.

``umfrage_link`` gilt nur als ``https://``-Adresse. Die schmale Zeile ist an, wenn der Link
gilt und heute (deutsche Zeit) zwischen ``umfrage_zeile_von`` und ``umfrage_zeile_bis``
liegt (je einschliesslich) und das Fenster hoechstens ``ZEILE_HOECHSTENS_TAGE`` Tage lang
ist. Gespeichert wird hier nichts; das Frontend erfaehrt es ueber GET /api/v1/funktionen
(``umfrage``).
"""

from dataclasses import dataclass
from datetime import date
from functools import lru_cache
from typing import Callable, Optional
from urllib.parse import urlsplit

from core.config import Settings
from core.logging import get_logger
from services.schalter_service import heute_berlin

logger = get_logger(__name__)

ZEILE_HOECHSTENS_TAGE = 35


@dataclass(frozen=True)
class Umfrage:
    link: str
    zeile: bool
    # Beginn des laufenden Fensters, daran erkennt der Browser die Runde; ohne laufende
    # Zeile None, sonst merkte er sich vorab eine kuenftige Runde
    runde: Optional[date]


@lru_cache(maxsize=None)
def _warnen(grund: str) -> None:
    """Je Grund einmal je Prozess: Der Endpunkt wird bei jedem Seitenaufruf gefragt."""
    logger.warning(grund)


def _gueltig(link: str) -> bool:
    if any(zeichen.isspace() or not zeichen.isprintable() for zeichen in link):
        return False
    if "\\" in link or not link.lower().startswith("https://"):
        return False
    try:
        teile = urlsplit(link)
        teile.port  # wirft bei einem unlesbaren Port
    except ValueError:
        return False
    return bool(teile.hostname) and teile.username is None and teile.password is None


def _zeile_an(von: Optional[date], bis: Optional[date], heute: date) -> bool:
    if von is None and bis is None:
        return False
    if von is None or bis is None:
        _warnen("Umfrage-Zeile aus: nur Beginn oder nur Ende gesetzt")
        return False
    if bis < von:
        _warnen("Umfrage-Zeile aus: Ende liegt vor dem Beginn")
        return False
    if (bis - von).days + 1 > ZEILE_HOECHSTENS_TAGE:
        _warnen(f"Umfrage-Zeile aus: Fenster laenger als {ZEILE_HOECHSTENS_TAGE} Tage")
        return False
    return von <= heute <= bis


def umfrage_stand(
    settings: Settings, heute: Callable[[], date] = heute_berlin
) -> Optional[Umfrage]:
    """Die Einladung von heute; ohne gueltigen Link ``None``."""
    link = settings.umfrage_link
    if not link:
        return None
    if not _gueltig(link):
        # Ohne den Wert: Er kann Zugangsangaben enthalten
        _warnen("umfrage_link ist keine gueltige https-Adresse, Einladung aus")
        return None
    von, bis = settings.umfrage_zeile_von, settings.umfrage_zeile_bis
    an = _zeile_an(von, bis, heute())
    return Umfrage(link=link, zeile=an, runde=von if an else None)
