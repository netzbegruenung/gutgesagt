"""
Punkteflug: Level und Flug nach einer Punkte-Aktion (Schalter ``punkteflug``,
domain/level.py, GLOSSARY.md "Level", #564).

Nichts wird gespeichert. Vor der Aktion (Stimme, Beitrag) rechnet der Messer die
Gesamtpunkte, danach noch einmal; die Antwort traegt ``punkte_dazu`` und das Level vorher
und nachher. Beim Haeppchen kennt der Dienst die Gutschrift schon, dort genuegt ein Abruf
danach (``nach_gutschrift``).

Kein Flug, wenn der Schalter nicht wirkt (dann auch kein Abruf), die Person keine Punkte
sammelt (Startkonto, Spielgefuehl "Aus", keine Einwilligung) oder ein Stand unvollstaendig
ist (eine Quelle fehlte, die Summe waere zu niedrig). Ein Fehler beim Rechnen landet nur im
Log: Die Aktion selbst ist dann schon gespeichert und gelingt.
"""

import asyncio
from typing import Awaitable, Callable, Optional, Protocol

from core.config import Settings
from core.logging import get_logger
from domain.level import Levelstand, Punkteflug, level_berechnen, punkteflug_berechnen
from domain.punkte import Punktestand
from services.schalter_service import schalter_wirksam

logger = get_logger(__name__)

SCHALTER = "punkteflug"


class Punkterechner(Protocol):
    def punkte(self, user_id: str) -> Awaitable[Punktestand]: ...


class PunkteflugMesser:
    def __init__(
        self,
        punkte: Callable[[], Punkterechner],
        settings: Settings,
        wirksam: Optional[Callable[[], bool]] = None,
    ):
        # Erst beim Rechnen geholt: ohne wirksamen Schalter kein Dienst, keine Datenbank
        self._punkte = punkte
        self._settings = settings
        self._wirksam = wirksam or (lambda: schalter_wirksam(SCHALTER, settings))

    def level(self, stand: Punktestand) -> Optional[Levelstand]:
        """Das Level zum eigenen Punktestand (``GET /users/me/punkte``); None ohne Flug."""
        if not stand.sammelt or not self._wirksam():
            return None
        return level_berechnen(stand.gesamt, self._settings.level_schwellen())

    async def _gesamt(self, user_id: str) -> Optional[int]:
        try:
            stand = await self._punkte().punkte(user_id)
        except Exception as e:
            logger.error(f"Points for the flight not computed: {type(e).__name__}")
            return None
        if not stand.sammelt or not stand.vollstaendig:
            return None
        return stand.gesamt

    async def vorher(self, user_id: str) -> Optional[int]:
        """Die Gesamtpunkte vor der Aktion; None: kein Flug."""
        if not await asyncio.to_thread(self._wirksam):
            return None
        return await self._gesamt(user_id)

    async def nachher(
        self, user_id: str, vorher: Optional[int]
    ) -> Optional[Punkteflug]:
        if vorher is None:
            return None
        nachher = await self._gesamt(user_id)
        if nachher is None:
            return None
        return punkteflug_berechnen(vorher, nachher, self._settings.level_schwellen())

    async def nach_gutschrift(
        self, user_id: str, punkte_dazu: int
    ) -> Optional[Punkteflug]:
        """Wenn die Aktion ihre Gutschrift kennt (Haeppchen): ein Abruf danach genuegt."""
        if not await asyncio.to_thread(self._wirksam):
            return None
        nachher = await self._gesamt(user_id)
        if nachher is None:
            return None
        return punkteflug_berechnen(
            nachher - punkte_dazu, nachher, self._settings.level_schwellen()
        )
