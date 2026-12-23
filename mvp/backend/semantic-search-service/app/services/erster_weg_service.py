"""
Erster Weg je Kampagnenwort und Tag (GLOSSARY.md "Erster Weg", "Kampagnenwort").

Wer die App mit ``?k=<wort>`` oeffnet, zaehlt einmal je geoeffneter Seite den *ersten*
Schritt danach auf die Zahl dieses Worts, UTC-Tags und Schritts. So laesst sich sehen,
ob Leute aus verschiedenen Kanaelen (Sticker, Gruppe, Flyer) unterschiedlich einsteigen.
Vorbild ist die Ankunft (services/ankunft_service.py), mit denselben Grenzen:

- Nur die Zahl je Wort, Tag und Schritt: keine Kennung, kein Konto, keine Adresse, kein
  Beitrag, kein Suchtext, kein Pruefwert. Keine Verknuepfung mit einer Ankunft.
- Nur Woerter der Positivliste ``Settings.k_woerter`` und nur die Schritte in
  ``SCHRITTE``; alles andere zaehlt nicht und wird nirgends abgelegt, auch nicht im Log.
- Admins sehen nur Summen der letzten ``ANZEIGE_TAGE`` Tage, Summen unter
  ``MINDESTZAHL`` als "unter 5" (Sebastian 19.12.2026: "Immer ab 5 sichtbar").
- Frist: ERSTER_WEG_TAGE nach dem Tag (docs/LOESCHKONZEPT.md), angewendet vom Task der
  Loeschfristen (services/loeschfristen_service.py).

Fest eingebaut seit dem 23.12.2026; Not-Aus ``SEMANTIC_SEARCH_K_ERSTER_WEG_AKTIV=false``.
"""

from dataclasses import dataclass
from datetime import date, timedelta
from typing import List, Optional

from repositories.erster_weg_repository import ErsterWegRepository
from services.ankunft_service import ANKUNFT_TAGE
from utils.utc_tag import heute_utc

# Die ersten Schritte, in der Reihenfolge der Admin-Anzeige. Die Perlen sind die drei
# Richtungen des Wegweisers (Frontend wegweiser/richtung.ts).
SCHRITTE = (
    "perle_finden",
    "perle_ueben",
    "perle_mitschreiben",
    "gesucht",
    "kopiert",
    "gepostet",
)
# Wie bei der Ankunft: zwoelf Monate.
ERSTER_WEG_TAGE = ANKUNFT_TAGE
# So viele Tage summiert die Admin-Uebersicht.
ANZEIGE_TAGE = 30
# Kleinere Summen zeigt keine Ansicht als Zahl.
MINDESTZAHL = 5


@dataclass(frozen=True)
class ErsterWegSumme:
    k: str
    schritt: str
    # None: unter MINDESTZAHL
    anzahl: Optional[int]


class ErsterWegService:
    def __init__(self, repository: ErsterWegRepository):
        self._repository = repository

    def zaehlen(self, k: str, schritt: str, heute: Optional[date] = None) -> None:
        """Einen ersten Schritt fuer ``k`` heute; synchron, im Thread aufrufen. Geprueft."""
        self._repository.zaehlen(k, schritt, heute or heute_utc())

    def summen(
        self, tage: int = ANZEIGE_TAGE, heute: Optional[date] = None
    ) -> List[ErsterWegSumme]:
        """Summen der letzten ``tage`` Tage (heute eingeschlossen) je Wort und Schritt,
        nach Wort und in der Reihenfolge von SCHRITTE; unter MINDESTZAHL ohne Zahl."""
        von = (heute or heute_utc()) - timedelta(days=tage - 1)
        zeilen = [
            ErsterWegSumme(k=k, schritt=s, anzahl=n if n >= MINDESTZAHL else None)
            for k, s, n in self._repository.summen(von)
            if s in SCHRITTE
        ]
        return sorted(zeilen, key=lambda z: (z.k, SCHRITTE.index(z.schritt)))


def schritt_pruefen(schritt: Optional[str]) -> Optional[str]:
    """Der Schritt, wenn er in SCHRITTE steht; sonst None."""
    return schritt if schritt in SCHRITTE else None


_service: Optional[ErsterWegService] = None


def get_erster_weg_service() -> ErsterWegService:
    global _service
    if _service is None:
        from repositories.erster_weg_repository import get_erster_weg_repository

        _service = ErsterWegService(get_erster_weg_repository())
    return _service
