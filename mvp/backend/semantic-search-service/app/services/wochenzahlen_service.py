"""
Wochenzahlen fuer Admins: je Kalenderwoche (Montag, UTC) die Zahl neuer Beitraege,
Einwuerfe, Saetze und geuebter Kontern-Haeppchen; je UTC-Tag dasselbe ohne Haeppchen,
die nur je Woche gezaehlt werden.

Gezaehlt werden Eintraege, nicht Konten (Jura 23.12.2026), Beitraege, Einwuerfe und
Saetze ohne die Startkonten: keine
Kennung in der Antwort, keine Verknuepfung zwischen den Zahlen, nichts neu gespeichert. Die Zahlen
rechnen beim Abruf aus dem vorhandenen Bestand, auch rueckwirkend; was inzwischen
geloescht ist, fehlt. Die Haeppchen kommen aus dem Wochenzaehler ohne Kennung
(``haeppchen_wochen``).
"""

import asyncio
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from typing import Awaitable, Callable, Dict, Iterable, List, Optional, Protocol, Tuple

from utils.utc_tag import heute_utc, wochenbeginn

# So viele Kalenderwochen, die laufende eingeschlossen, wenn keine Zahl gewaehlt ist.
WOCHEN = 8
WOCHEN_MAX = 52
# Dasselbe je Tag, der heutige eingeschlossen.
TAGE = 21
TAGE_MAX = 90


@dataclass(frozen=True)
class Tageszahl:
    tag: date
    laeuft: bool
    beitraege: int
    einwuerfe: int
    saetze: int
    # None: fuer diesen Tag nicht gezaehlt
    haeppchen: Optional[int] = None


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
        haeppchen_tage: Optional[
            Callable[[date], Optional[Tuple[date, Dict[date, int]]]]
        ] = None,
    ):
        self._beitraege = beitraege
        self._bestand = bestand
        self._haeppchen = haeppchen
        self._startkonten = sorted(startkonten)
        # (erster gezaehlter Tag, Zahlen je Tag) oder None, solange nicht gezaehlt wird
        self._haeppchen_tage = haeppchen_tage

    async def wochen(
        self, wochen: int = WOCHEN, heute: Optional[date] = None
    ) -> List[Wochenzahl]:
        """Die letzten ``wochen`` Kalenderwochen, die laufende zuerst."""
        laufende = wochenbeginn(heute or heute_utc())
        montage = [laufende - timedelta(weeks=i) for i in range(wochen)]
        haeppchen = await asyncio.to_thread(
            self._haeppchen.wochen, montage[-1], laufende
        )
        ergebnis = []
        for montag in montage:
            beitraege, einwuerfe, saetze = await self._eintraege(
                montag, timedelta(weeks=1)
            )
            ergebnis.append(
                Wochenzahl(
                    woche_ab=montag,
                    laeuft=montag == laufende,
                    beitraege=beitraege,
                    einwuerfe=einwuerfe,
                    saetze=saetze,
                    haeppchen=haeppchen.get(montag, 0),
                )
            )
        return ergebnis

    async def tage(
        self, tage: int = TAGE, heute: Optional[date] = None
    ) -> List[Tageszahl]:
        """Die letzten ``tage`` UTC-Tage, der heutige zuerst."""
        heute = heute or heute_utc()
        gezaehlt = None
        if self._haeppchen_tage is not None:
            gezaehlt = await asyncio.to_thread(
                self._haeppchen_tage, heute - timedelta(days=tage - 1)
            )
        ergebnis = []
        for i in range(tage):
            tag = heute - timedelta(days=i)
            beitraege, einwuerfe, saetze = await self._eintraege(tag, timedelta(days=1))
            haeppchen = None
            if gezaehlt is not None and tag >= gezaehlt[0]:
                haeppchen = gezaehlt[1].get(tag, 0)
            ergebnis.append(
                Tageszahl(tag, i == 0, beitraege, einwuerfe, saetze, haeppchen)
            )
        return ergebnis

    async def _eintraege(self, ab: date, dauer: timedelta) -> Tuple[int, int, int]:
        """Neue Beitraege, Einwuerfe und Saetze ab ``ab`` (UTC) fuer ``dauer``."""
        von = datetime.combine(ab, time.min, tzinfo=timezone.utc)
        bis = von + dauer
        return (
            await self._beitraege(von, bis, self._startkonten),
            await asyncio.to_thread(
                self._bestand.einwuerfe, von, bis, self._startkonten
            ),
            await asyncio.to_thread(self._bestand.saetze, von, bis, self._startkonten),
        )
