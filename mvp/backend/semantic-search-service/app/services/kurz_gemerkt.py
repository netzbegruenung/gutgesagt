"""
Ein kurzer Zwischenspeicher je Schluessel, fuer Seiten, die viele auf einmal oeffnen.

Je Schluessel eine Sperre: Gleichzeitige Aufrufe nach dem Ablauf rechnen einmal, und ein
langsamer Schluessel haelt die anderen nicht auf. Der Speicher kennt nur Auswahl und
Reihenfolge; ob ein Eintrag noch sichtbar ist, und seinen Text, liest der Aufrufer bei
jedem Abruf frisch.
"""

import asyncio
import time
from collections import defaultdict
from typing import Awaitable, Callable, DefaultDict, Dict, Generic, Tuple, TypeVar

T = TypeVar("T")


class KurzGemerkt(Generic[T]):
    def __init__(self, sekunden: float, uhr: Callable[[], float] = time.monotonic):
        self._sekunden = sekunden
        self.uhr = uhr
        self._werte: Dict[str, Tuple[float, T]] = {}
        self._sperren: DefaultDict[str, asyncio.Lock] = defaultdict(asyncio.Lock)

    async def holen(self, schluessel: str, berechnen: Callable[[], Awaitable[T]]) -> T:
        """Der gemerkte Wert, sonst der neu berechnete; ein Fehler wird nicht gemerkt."""
        eintrag = self._werte.get(schluessel)
        if eintrag is None or eintrag[0] < self.uhr():
            async with self._sperren[schluessel]:
                eintrag = self._werte.get(schluessel)
                if eintrag is None or eintrag[0] < self.uhr():
                    wert = await berechnen()
                    eintrag = (self.uhr() + self._sekunden, wert)
                    self._werte[schluessel] = eintrag
        return eintrag[1]

    def leeren(self) -> None:
        """Fuer Tests und nach Aenderungen, die sofort sichtbar sein sollen."""
        self._werte.clear()
        self._sperren.clear()
