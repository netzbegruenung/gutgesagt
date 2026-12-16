"""
Punkte fuers Kontern-Haeppchen (Schalter ``haeppchen_punkte``, wirkt nur mit
``haeppchen`` und dem Spielgefuehl-Modell ``spielgefuehl_buehne``; GLOSSARY.md
"Kontern-Haeppchen", ADR 0004, Ergaenzung 08.12.2026). Laeuft unter der Einwilligung
zum Spielgefuehl und der zum Team, ohne eigene Knoepfe (Entscheidung Maintainer
08.12.2026, "Ohne Zusatzknoepfe", kalkuliertes Risiko; Jura-Akte 08.12.2026).

Wer angemeldet ein Haeppchen bis zum Ende uebt, meldet Woche, Art und ob der erste Tipp
die beste Antwort war (``erledigt``); den Tipp selbst erfaehrt der Server nie. Dann:

- Team: Der Wochenzaehler jedes eigenen Teams mit deckender Einwilligung steigt um eins
  (Art ``haeppchen``, je Person, Woche und Art einmal, services/team_fortschritt_service.py).
  Das haengt nicht am Spielgefuehl: Die Team-Zeile steht auch bei "Aus" (Klickdummy v10).
  Gezeigt wird wie bisher nur gerundet, ab 5 Mitgliedern, nur abgeschlossene Wochen.
- Punkte: nur ab Stufe "Nur fuer mich" (``punkte_eingewilligt``), nie fuer Startkonten.
  Je Woche und Art zaehlt das erste Haeppchen (Tabelle haeppchen_geuebt: Woche, Art,
  Punkte; #931): ``punkte_haeppchen_beste`` (15) fuer die beste Wahl,
  ``punkte_haeppchen_dranbleiben`` (5) fuers Dranbleiben nach einem Tipp daneben oder
  ohne Tipp; also hoechstens 45 je Woche. Gespeichert werden die Punkte, nicht der Tipp;
  aus 15 oder 5 folgt aber, ob der erste Tipp passte. Kein Abzug, keine Serie. Uebung ist
  eine gedeckelte Quest, keine Wirkung (docs/adr/0004-punkte-aus-wirkung-bei-anderen.md, Ergaenzung 08.12.2026). Die Punkte
  rechnet der Punktestand bei jedem Abruf aus den Zeilen (``punkte_je_tag``, Stufe
  Quests, gezaehlt am Montag der Woche), wie alle Punkte nicht gespeichert.
- Meilenstein "Drei Haeppchen": ab drei erledigten Haeppchen, nur im Haeppchen gezeigt.
- Wochen-Serie (Schalter ``wochen_serie``, ADR 0004, Ergaenzung 09.12.2026): ``serie``
  rechnet aus denselben Zeilen bei jedem Abruf, wie viele Wochen in Folge geuebt wurde, und
  den Rekord (domain/wochen_serie.py). Nichts wird dafuer gespeichert; keine Punkte, kein
  Einfluss auf Rangliste oder Team. Nur die Person selbst sieht sie, ab "Nur fuer mich".

Was der Server nicht erfaehrt: den Tipp selbst, die Regeln im Spickzettel,
"Spaeter". Die Zeilen gehen nach HAEPPCHEN_GEUEBT_TAGE, bei Spielgefuehl "Aus", beim
Widerruf der Art.-9-Einwilligung und mit dem Konto. ``beste`` meldet der Browser; wer neu
laedt und dann die beste waehlt, bekommt 15 statt 5 (Preis, ADR 0004 Ergaenzung 08.12.2026),
der Deckel von 45 je Woche haelt.
"""

import asyncio
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import Awaitable, Callable, Dict, List, Optional

from core.config import Settings
from core.config import settings as globale_settings
from core.logging import get_logger
from domain.team_fortschritt import Art
from domain.wochen_serie import WochenSerie, serie_berechnen
from repositories.haeppchen_geuebt_repository import HaeppchenGeuebtRepository
from services.haeppchen_service import ARTEN, HaeppchenUngueltig

logger = get_logger(__name__)

SCHALTER = "haeppchen_punkte"
SERIE_SCHALTER = "wochen_serie"
MEILENSTEIN_NAME = "Drei Häppchen"
MEILENSTEIN_SCHWELLE = 3
# Loeschfrist der Zeilen: gut eine Saison und die Summe der vorigen in der Rangliste
HAEPPCHEN_GEUEBT_TAGE = 400


@dataclass(frozen=True)
class Haeppchenstand:
    """Was das Ende eines Haeppchens und die Startseite zeigen."""

    # False: keine Punkte (Startkonto, Stufe "Aus" oder keine Einwilligung)
    sammelt: bool
    # Mit diesem Haeppchen neu gutgeschrieben (0: schon gezaehlt oder sammelt nicht)
    punkte_dazu: int = 0
    # Alle Punkte dieser Woche (Montag bis heute), None: nicht lesbar
    punkte_woche: Optional[int] = None
    haeppchen_gesamt: int = 0
    meilenstein_neu: bool = False
    # Arten, die diese Woche schon zaehlen
    erledigt_diese_woche: List[str] = field(default_factory=list)


PunkteWoche = Callable[[str, date, date], Awaitable[Optional[int]]]


class HaeppchenPunkteService:
    def __init__(
        self,
        repository: HaeppchenGeuebtRepository,
        settings: Optional[Settings] = None,
        diese_woche: Optional[Callable[[], date]] = None,
        arten_der_woche: Optional[Callable[[], List[str]]] = None,
        eingewilligt: Optional[Callable[[str], bool]] = None,
        team_zaehlen: Optional[Callable[[str, Art, str], Awaitable[None]]] = None,
        punkte_woche: Optional[PunkteWoche] = None,
        wirksam: Optional[Callable[[], bool]] = None,
        art9: Optional[Callable[[str], bool]] = None,
        jetzt: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
    ):
        self._repository = repository
        self._settings = settings
        self._diese_woche = diese_woche or _diese_woche
        self._arten_der_woche = arten_der_woche or _arten_der_woche
        self._eingewilligt = eingewilligt or _punkte_eingewilligt
        self._team_zaehlen = team_zaehlen or _team_zaehlen
        self._punkte_woche = punkte_woche
        self._wirksam = wirksam or (lambda: haeppchen_punkte_wirksam(self._settings))
        self._art9 = art9 or _art9_eingewilligt
        self._jetzt = jetzt

    @property
    def _einstellungen(self) -> Settings:
        return self._settings if self._settings is not None else globale_settings

    def wirksam(self) -> bool:
        return self._wirksam()

    def punkte_fuer(self, beste: bool) -> int:
        """15 fuer die beste Wahl, 5 fuers Dranbleiben (Einstellungen, #931)."""
        e = self._einstellungen
        return e.punkte_haeppchen_beste if beste else e.punkte_haeppchen_dranbleiben

    async def erledigt(
        self, user_id: str, woche: date, art: str, beste: bool = False
    ) -> Haeppchenstand:
        """
        Ein Haeppchen ist zu Ende geuebt. Nur fuer die laufende Woche und eine Art, die
        es in ihr gibt (sonst ``HaeppchenUngueltig``). Zaehlt fuers Team (dessen
        Einwilligung prueft der Wochenzaehler) und, ab Spielgefuehl "Nur fuer mich", fuer
        die Punkte; ein zweites Mal je Woche und Art zaehlt nichts.
        """
        if art not in ARTEN:
            raise HaeppchenUngueltig("Unbekannte Art.")
        if woche != self._diese_woche():
            raise HaeppchenUngueltig("Das Häppchen gehört nicht zu dieser Woche.")
        if art not in await asyncio.to_thread(self._arten_der_woche):
            raise HaeppchenUngueltig("Diese Woche gibt es kein Häppchen dieser Art.")

        await self._team_zaehlen(user_id, Art.HAEPPCHEN, f"{woche}:{art}")

        if not await self._sammelt(user_id):
            return Haeppchenstand(sammelt=False)
        punkte = self.punkte_fuer(beste)
        neu = await asyncio.to_thread(
            self._repository.eintragen, user_id, woche, art, punkte
        )
        stand = await self._stand(user_id, woche)
        if not neu:
            return stand
        return Haeppchenstand(
            sammelt=True,
            punkte_dazu=punkte,
            punkte_woche=stand.punkte_woche,
            haeppchen_gesamt=stand.haeppchen_gesamt,
            meilenstein_neu=stand.haeppchen_gesamt == MEILENSTEIN_SCHWELLE,
            erledigt_diese_woche=stand.erledigt_diese_woche,
        )

    async def stand(self, user_id: str) -> Haeppchenstand:
        """Der eigene Stand fuer die Startseite, ohne etwas einzutragen."""
        if not await self._sammelt(user_id):
            return Haeppchenstand(sammelt=False)
        return await self._stand(user_id, self._diese_woche())

    async def serie(self, user_id: str) -> Optional[WochenSerie]:
        """
        Die eigene Wochen-Serie aus den vorhandenen Zeilen; None ohne Spielgefuehl ab "Nur
        fuer mich", ohne Art.-9-Einwilligung (Jura 09.12.2026: "Nur fuer mich" bleibt nach
        deren Widerruf stehen) und fuer Startkonten. Liest nur, schreibt nichts.
        """
        if not await self._sammelt(user_id):
            return None
        if not await asyncio.to_thread(self._art9, user_id):
            return None
        zeilen = await asyncio.to_thread(self._repository.von, user_id)
        return serie_berechnen([woche for woche, _a, _p in zeilen], self._diese_woche())

    def punkte_je_tag(self, user_id: str) -> Dict[date, int]:
        """
        Fuer den Punktestand (services/punkte_service.py): Haeppchen-Punkte je Montag der
        geuebten Woche. Synchron. Ohne wirksamen Schalter keine; die Einwilligung prueft
        der Punktestand selbst.
        """
        if not self._wirksam():
            return {}
        je_tag: Dict[date, int] = {}
        for woche, _art, punkte in self._repository.von(user_id):
            je_tag[woche] = je_tag.get(woche, 0) + punkte
        return je_tag

    async def _sammelt(self, user_id: str) -> bool:
        if self._einstellungen.ist_startkonto(user_id):
            return False
        return await asyncio.to_thread(self._eingewilligt, user_id)

    async def _stand(self, user_id: str, woche: date) -> Haeppchenstand:
        alle = await asyncio.to_thread(self._repository.von, user_id)
        diese = [art for w, art, _p in alle if w == woche]
        punkte_woche: Optional[int] = None
        if self._punkte_woche is not None:
            try:
                # Montag kurz nach Mitternacht (Berlin) ist UTC noch Sonntag: der
                # Zeitraum darf nicht vor der Woche enden.
                bis = max(woche, self._jetzt().astimezone(timezone.utc).date())
                punkte_woche = await self._punkte_woche(user_id, woche, bis)
            except Exception as e:
                logger.error(f"Points of the week not read: {type(e).__name__}")
        return Haeppchenstand(
            sammelt=True,
            punkte_woche=punkte_woche,
            haeppchen_gesamt=len(alle),
            erledigt_diese_woche=[a for a in ARTEN if a in diese],
        )


def haeppchen_punkte_wirksam(einstellungen: Optional[Settings] = None) -> bool:
    """Schalter haeppchen_punkte (mit haeppchen, VORAUSSETZUNG) und Spielgefuehl-Modell."""
    from services.schalter_service import schalter_wirksam
    from services.spielgefuehl_service import buehne_aktiv

    return schalter_wirksam(SCHALTER, einstellungen) and buehne_aktiv(einstellungen)


def wochen_serie_wirksam(einstellungen: Optional[Settings] = None) -> bool:
    """Schalter wochen_serie: wirkt nur mit haeppchen_punkte (VORAUSSETZUNG) samt Modell."""
    from services.schalter_service import schalter_wirksam

    return schalter_wirksam(SERIE_SCHALTER, einstellungen) and haeppchen_punkte_wirksam(
        einstellungen
    )


def _diese_woche() -> date:
    from services.haeppchen_service import get_haeppchen_service

    return get_haeppchen_service().diese_woche()


def _arten_der_woche() -> List[str]:
    from services.haeppchen_service import get_haeppchen_service

    liste, _ = get_haeppchen_service().aktuelle()
    return [h.art for h in liste]


def _punkte_eingewilligt(user_id: str) -> bool:
    from services.spielgefuehl_service import punkte_eingewilligt

    return punkte_eingewilligt(user_id)


def _art9_eingewilligt(user_id: str) -> bool:
    from services.art9_einwilligung_service import get_art9_einwilligung_service

    return get_art9_einwilligung_service().eingewilligt(user_id)


async def _team_zaehlen(user_id: str, art: Art, gegenstand: str) -> None:
    from services.team_fortschritt_service import team_zaehlen_async

    await team_zaehlen_async(user_id, art, gegenstand)


_service: Optional[HaeppchenPunkteService] = None


def get_haeppchen_punkte_service() -> HaeppchenPunkteService:
    global _service
    if _service is None:
        from repositories.haeppchen_geuebt_repository import (
            get_haeppchen_geuebt_repository,
        )

        _service = HaeppchenPunkteService(
            _TraegesRepository(get_haeppchen_geuebt_repository),
            punkte_woche=_punkte_woche,
        )
    return _service


class _TraegesRepository:
    """Oeffnet die Datenbank erst beim ersten Zugriff, nicht schon beim Verdrahten."""

    def __init__(self, holen):
        self._holen = holen

    def __getattr__(self, name):
        return getattr(self._holen(), name)


def haeppchen_punkte_service_setzen(service: Optional[HaeppchenPunkteService]) -> None:
    """Fuer Tests: einen eigenen Dienst einsetzen (None: wieder der echte)."""
    global _service
    _service = service


async def _punkte_woche(user_id: str, von: date, bis: date) -> Optional[int]:
    from dependencies import get_punkte_service, get_settings

    stand = await get_punkte_service(get_settings()).punkte(user_id, (von, bis))
    return stand.gesamt if stand.sammelt else None


def vergessen(user_id: str) -> None:
    """Spielgefuehl "Aus" oder Widerruf: die geuebten Haeppchen der Person loeschen."""
    from repositories.haeppchen_geuebt_repository import (
        get_haeppchen_geuebt_repository,
    )

    get_haeppchen_geuebt_repository().loeschen_fuer(user_id)
