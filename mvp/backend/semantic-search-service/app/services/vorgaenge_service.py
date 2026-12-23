"""
Vorgangszaehler (GLOSSARY.md "Vorgangszähler"): wie oft ein Vorgang begonnen und
abgeschlossen wird, je UTC-Tag nur eine Zahl.

- Gezaehlt wird am Server, aus Abrufen, die die App ohnehin macht. Der Browser schickt
  dafuer keine eigene Anfrage und legt nichts ab (Jura 23.12.2026).
- Feste Liste (``VORGAENGE``); alles andere wird abgelehnt. Keine Kennung, kein Konto,
  keine Adresse, kein Code, keine Verknuepfung zwischen den Stufen.
- In der Liste steht nur, was an jeder Stufe einen eigenen Abruf hat. Heute ist das die
  Anmeldung mit einer Einladung: begonnen ist das Pruefen einer einloesbaren Einladung
  ohne Anmeldung, abgeschlossen das angenommene Einloesen (api/v1/einladungen.py). Ein
  erneutes Oeffnen zaehlt erneut.
- Gegen Ueberlast begrenzen die Raten dieser beiden Endpunkte, je Anschluss im
  Arbeitsspeicher.
- Schalter ``aufrufe_zaehlen``, derselbe wie bei den Seitenaufrufen (Basisfunktion).
- Frist: ``VORGAENGE_TAGE`` nach dem Tag (docs/LOESCHKONZEPT.md), angewendet vom Task
  der Loeschfristen.
"""

from dataclasses import dataclass
from datetime import date, timedelta
from typing import List, Optional

from core.config import Settings
from core.logging import get_logger
from repositories.vorgaenge_repository import VorgaengeRepository
from services.schalter_service import schalter_wirksam
from utils.utc_tag import heute_utc

logger = get_logger(__name__)

SCHALTER = "aufrufe_zaehlen"
ANMELDUNG = "anmeldung"
ANGEFANGEN = "angefangen"
FERTIG = "fertig"
STUFEN = (ANGEFANGEN, FERTIG)
VORGAENGE = (ANMELDUNG,)
VORGAENGE_TAGE = 365


@dataclass(frozen=True)
class VorgangTag:
    tag: date
    vorgang: str
    angefangen: int
    fertig: int


class VorgaengeService:
    def __init__(self, repository: VorgaengeRepository):
        self._repository = repository

    def zaehlen(
        self,
        vorgang: str,
        stufe: str,
        settings: Settings,
        heute: Optional[date] = None,
    ) -> None:
        """
        Eine Stufe zaehlen, synchron, nach der Antwort aufrufen. Ein Fehler beim
        Speichern kostet nur diese Zahl und geht nie an den Aufrufer.
        """
        if vorgang not in VORGAENGE or stufe not in STUFEN:
            raise ValueError("unbekannter Vorgang oder Stufe")
        try:
            if schalter_wirksam(SCHALTER, settings):
                self._repository.zaehlen(heute or heute_utc(), vorgang, stufe)
        except Exception as e:
            logger.warning(f"Vorgang nicht gezaehlt: {type(e).__name__}")

    def tage(self, tage: int, heute: Optional[date] = None) -> List[VorgangTag]:
        """Je Vorgang der Liste und Tag mit Zahl eine Zeile, der juengste Tag zuerst."""
        von = (heute or heute_utc()) - timedelta(days=tage - 1)
        werte = {(t, v, s): n for t, v, s, n in self._repository.ab(von)}
        tag_und_vorgang = sorted(
            {(t, v) for t, v, _ in werte if v in VORGAENGE}, reverse=True
        )
        return [
            VorgangTag(
                t, v, werte.get((t, v, ANGEFANGEN), 0), werte.get((t, v, FERTIG), 0)
            )
            for t, v in tag_und_vorgang
        ]
