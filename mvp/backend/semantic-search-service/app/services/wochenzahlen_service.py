"""
Wochenzahlen fuer Admins: je Kalenderwoche (Montag, UTC) die Zahl neuer Beitraege,
Einwuerfe, Saetze und geuebter Kontern-Haeppchen.

Gezaehlt werden Eintraege, nicht Konten (Jura 23.12.2026), ohne die Startkonten: keine
Kennung in der Antwort, keine Verknuepfung zwischen den Zahlen, nichts neu gespeichert. Die Zahlen
rechnen beim Abruf aus dem vorhandenen Bestand, auch rueckwirkend; was inzwischen
geloescht ist, fehlt. Die Haeppchen kommen aus dem Wochenzaehler ohne Kennung
(``haeppchen_wochen``).
"""

import asyncio
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from typing import Awaitable, Callable, Dict, Iterable, List, Optional, Protocol

from utils.utc_tag import heute_utc, wochenbeginn

# So viele Kalenderwochen, die laufende eingeschlossen.
WOCHEN = 8


@dataclass(frozen=True)
class Wochenzahl:
    woche_ab: date
    laeuft: bool
    beitraege: int
    einwuerfe: int
    saetze: int
    haeppchen: int


class _Bestand(Protocol):
    def einwuerfe(
        self, von: datetime, bis: datetime, ausgenommen: Iterable[str]
    ) -> int: ...

    def saetze(
        self, von: datetime, bis: datetime, ausgenommen: Iterable[str]
    ) -> int: ...


class _Haeppchen(Protocol):
    def wochen(self, von: date, bis: date) -> Dict[date, int]: ...


class WochenzahlenService:
    def __init__(
        self,
        beitraege: Callable[[datetime, datetime, List[str]], Awaitable[int]],
        bestand: _Bestand,
        haeppchen: _Haeppchen,
        startkonten: Iterable[str] = (),
    ):
        self._beitraege = beitraege
        self._bestand = bestand
        self._haeppchen = haeppchen
        self._startkonten = sorted(startkonten)

    async def wochen(self, heute: Optional[date] = None) -> List[Wochenzahl]:
        """Die letzten ``WOCHEN`` Kalenderwochen, die laufende zuerst."""
        laufende = wochenbeginn(heute or heute_utc())
        montage = [laufende - timedelta(weeks=i) for i in range(WOCHEN)]
        haeppchen = await asyncio.to_thread(
            self._haeppchen.wochen, montage[-1], laufende
        )
        ergebnis = []
        for montag in montage:
            von = datetime.combine(montag, time.min, tzinfo=timezone.utc)
            bis = von + timedelta(weeks=1)
            ergebnis.append(
                Wochenzahl(
                    woche_ab=montag,
                    laeuft=montag == laufende,
                    beitraege=await self._beitraege(von, bis, self._startkonten),
                    einwuerfe=await asyncio.to_thread(
                        self._bestand.einwuerfe, von, bis, self._startkonten
                    ),
                    saetze=await asyncio.to_thread(
                        self._bestand.saetze, von, bis, self._startkonten
                    ),
                    haeppchen=haeppchen.get(montag, 0),
                )
            )
        return ergebnis
