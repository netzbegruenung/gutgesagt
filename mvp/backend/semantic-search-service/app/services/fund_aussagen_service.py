"""
Aussagen aus dem Weg Antworten an einem Braunbrocken (Fundstueck-Woche, Jura 17.12.2026,
MUSS 1): erscheinen erst nach der Wartezeit des Satz-Feeds und gehen ohne Antwort
``FUND_AUSSAGE_OHNE_ANTWORT_TAGE`` nach dem Anlegen.

- Wartezeit: dieselbe wie beim Satz-Feed (``satz_feed_wartezeit``, Admin-Einstellung, nie
  unter 24 Stunden). Bis dahin steht nur der Text in ``fund_aussagen``, nichts in Qdrant,
  in der Suche oder bei "Hier fehlt eine Antwort". In der Wartezeit nimmt ein Admin sie
  heraus, indem er den Braunbrocken verwirft oder entfernt: Dann erscheint sie nicht.
  Danach legt ``faellige_anlegen`` sie wie "Aussage vorab" an
  (``StatementService.vorab_anlegen``); gibt es dieselbe schon, wird verknuepft.
- Loeschfrist: Eine neu angelegte Aussage ohne sichtbaren Kommentar entfernt
  ``ohne_antwort_loeschen`` 365 Tage nach dem Anlegen, ueber denselben Weg wie die
  Entfernung durch einen Admin (``ModerationService.delete_content``). Hat sie eine
  Antwort, bleibt sie wie jede Aussage, und die Zeile bleibt ohne Text fuer die Punkte
  (Jura 18.12.2026, S7). Eine vorhandene, mit der nur verknuepft wurde, bleibt immer;
  ihre Zeile geht (sie zaehlt keine Punkte).
- Punkte: Die Kennung an einer erschienenen Zeile haelt nur die Punkte fest. Hat die
  Person beim Erscheinen keine Punkte (nie eingewilligt oder widerrufen, waehrend die
  Aussage wartete), wird sie geleert (Jura 18.12.2026, A4); Autorin der Aussage bleibt sie.
- Konto geloescht oder Loeschauftrag, waehrend eine Aussage gerade angelegt wird: Ist die
  Zeile danach weg, wird eine neu angelegte Aussage wieder entfernt (Jura 18.12.2026, S6),
  sonst bliebe sie mit der Kennung der Person in Qdrant.

``faellige_anlegen`` laeuft im eigenen Takt (``im_takt``, stuendlich), die Loeschfrist mit
den anderen Fristen (services/loeschfristen_service.py).
"""

import asyncio
import uuid
from datetime import date, datetime, time, timedelta, timezone
from typing import Callable, Optional

from core.logging import get_logger
from domain.models.content_type import ContentType
from repositories.fund_aussagen_repository import FundAussagenRepository

logger = get_logger(__name__)

FUND_AUSSAGE_OHNE_ANTWORT_TAGE = 365
ANLEGEN_TAKT_SEKUNDEN = 60 * 60


class FundAussagenService:
    def __init__(
        self,
        repository: FundAussagenRepository,
        statement_service,
        moderation_service,
        themen_service=None,
        wartezeit: Optional[Callable[[], timedelta]] = None,
        punkte_eingewilligt: Optional[Callable[[str], bool]] = None,
    ):
        self._repository = repository
        self._statement_service = statement_service
        self._moderation = moderation_service
        self._themen_service = themen_service
        if wartezeit is None:
            from services.einstellungen_service import satz_feed_wartezeit

            wartezeit = satz_feed_wartezeit
        self._wartezeit = wartezeit
        if punkte_eingewilligt is None:
            from services.spielgefuehl_service import (
                punkte_eingewilligt as eingewilligt,
            )

            punkte_eingewilligt = eingewilligt
        self._punkte_eingewilligt = punkte_eingewilligt

    async def faellige_anlegen(self, jetzt: Optional[datetime] = None) -> int:
        """
        Aussagen anlegen, deren Wartezeit um ist. Was nicht mehr erscheinen soll (Einwurf
        weg oder verworfen, Person geloescht), geht ohne Anlegen. Ein Fehler bei einer
        haelt die anderen nicht auf; sie bleibt bis zum naechsten Lauf liegen.

        Returns:
            int: Zahl der erschienenen
        """
        jetzt = jetzt or datetime.now(timezone.utc)
        faellig = await asyncio.to_thread(
            self._repository.faellige, jetzt - self._wartezeit()
        )
        verworfen = [a.id for a in faellig if not a.erscheint]
        if verworfen:
            await asyncio.to_thread(self._repository.entfernen, verworfen)
        erschienen = 0
        for aussage in faellig:
            if not aussage.erscheint:
                continue
            try:
                neu, statement_id, _ = await self._statement_service.vorab_anlegen(
                    aussage.text, aussage.user_id
                )
                if aussage.themen and self._themen_service is not None:
                    from services.aussage_themen_service import themen_beim_anlegen

                    await themen_beim_anlegen(
                        self._themen_service, statement_id, list(aussage.themen)
                    )
                vermerkt = await asyncio.to_thread(
                    self._repository.erschienen, aussage.id, statement_id, neu
                )
                if not vermerkt:
                    # Die Zeile ging waehrend des Anlegens (Konto, Loeschauftrag)
                    if neu:
                        await self._moderation.delete_content(
                            str(statement_id), ContentType.STATEMENT.value, None
                        )
                    continue
                if not await self._mit_punkten(aussage.user_id):
                    await asyncio.to_thread(self._repository.kennung_leeren, aussage.id)
                erschienen += 1
            except Exception as e:
                logger.error(
                    f"Fund-Aussage nicht angelegt: {type(e).__name__}", exc_info=True
                )
        if faellig:
            logger.info(
                f"Fund-Aussagen: {erschienen} erschienen, {len(verworfen)} verworfen"
            )
        return erschienen

    async def _mit_punkten(self, user_id: Optional[str]) -> bool:
        """Hat die Person Punkte? Laesst es sich nicht pruefen: nein (Kennung geht)."""
        if user_id is None:
            return False
        try:
            return bool(await asyncio.to_thread(self._punkte_eingewilligt, user_id))
        except Exception as e:
            logger.error(f"Punkte fuer Fund-Aussage nicht geprueft: {type(e).__name__}")
            return False

    async def ohne_antwort_loeschen(self, heute: date) -> int:
        """
        Die Loeschfrist: neu angelegte Aussagen ohne sichtbaren Kommentar, vor mehr als
        ``FUND_AUSSAGE_OHNE_ANTWORT_TAGE`` Tagen vorgemerkt, entfernen.

        Returns:
            int: Zahl der entfernten Aussagen
        """
        grenze = datetime.combine(
            heute - timedelta(days=FUND_AUSSAGE_OHNE_ANTWORT_TAGE),
            time.min,
            timezone.utc,
        )
        abgelaufen = await asyncio.to_thread(self._repository.frist_abgelaufen, grenze)
        if not abgelaufen:
            return 0
        neue = [aussage_id for _, aussage_id, neu in abgelaufen if neu]
        beantwortet = (
            await self._statement_service.mit_kommentar(neue) if neue else set()
        )
        entfernt = 0
        erledigt: list[uuid.UUID] = []
        behalten: list[uuid.UUID] = []
        for zeile, aussage_id, neu in abgelaufen:
            if neu and aussage_id in beantwortet:
                behalten.append(zeile)
                continue
            if neu:
                try:
                    await self._moderation.delete_content(
                        str(aussage_id), ContentType.STATEMENT.value, None
                    )
                    entfernt += 1
                except Exception as e:
                    logger.error(
                        f"Fund-Aussage nicht entfernt: {type(e).__name__}",
                        exc_info=True,
                    )
                    continue
            erledigt.append(zeile)
        await asyncio.to_thread(self._repository.entfernen, erledigt)
        await asyncio.to_thread(self._repository.beantwortet_behalten, behalten)
        logger.info(
            f"Removed {entfernt} Fund-Aussagen without answer past their Loeschfrist"
        )
        return entfernt


async def im_takt(
    service: FundAussagenService, takt_sekunden: float = ANLEGEN_TAKT_SEKUNDEN
) -> None:
    """Hintergrund-Task aus main.py: faellige Aussagen anlegen, sofort und dann stuendlich."""
    while True:
        try:
            await service.faellige_anlegen()
        except Exception as e:
            logger.error(f"Fund-Aussagen: Lauf gescheitert: {type(e).__name__}")
        await asyncio.sleep(takt_sekunden)
