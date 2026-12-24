"""
Der Punktestand einer Person (ADR 0004, GLOSSARY.md "Punkte", #352).

Punkte werden bei jedem Abruf aus dem Bestand berechnet und nicht gespeichert. Damit
verlieren gesperrte und endgueltig entfernte Beitraege ihre Punkte von selbst: Sie
stehen nicht mehr unter den sichtbaren Beitraegen der Person. Es gibt auch keine
Tabelle mit Punkten, die Fristen braeuchte.

Woher die drei Stufen kommen:
- Wirkung: die entdoppelte Nutzung der sichtbaren Beitraege (usage_tracking,
  services/entdoppelung.py) und die Zustimmung anderer zu ihnen. Eigene Stimmen und
  die von Startkonten zaehlen nicht; Ablehnung zieht nichts ab.
- Tun: je sichtbarem Beitrag und je Einwurf der Person, der in einem nicht
  gesperrten Beitrag ausformuliert ist, ab dem Speichern; je Tag gedeckelt. Seit der
  Fundstueck-Feature auch je abgelegtem Braunbrocken und je Aussage, die die Person aus
  einem Braunbrocken anlegt (nicht je Weg), mit dem Gewicht des Einwurfs, im selben
  Tagesdeckel; ein Braunbrocken zaehlt nur beim Ablegen, nicht noch einmal
  ausformuliert (#1148). Eine
  Wartezeit gibt es seit dem 28.11.2026 nicht mehr (ADR 0004, Ergaenzung 28.11.2026):
  Vor Punkte-Spam schuetzen der Tagesdeckel und die Sperre, die die Punkte sofort
  wieder nimmt, weil ein gesperrter Beitrag nicht mehr unter den sichtbaren steht.
  Dazu je eigener Stimme zu einem fremden Beitrag ein kleiner Punkt, mit eigenem Tagesdeckel (Entscheidung Maintainer
  20.11.2026): Stimmen zu den eigenen sichtbaren Beitraegen zaehlen nicht, sonst liesse
  sich der Deckel am eigenen Bestand erklicken. Gezaehlt wird der Tag, an dem die
  Stimme zuletzt gesetzt wurde; eine zurueckgenommene Stimme faellt weg.
- Kontern-Haeppchen (Schalter haeppchen_punkte, services/haeppchen_punkte_service.py):
  je geuebter Woche und Art ein fester Wert, in der Stufe Quests, gezaehlt am Montag
  der Woche; nur Woche und Art sind gespeichert, nie der Tipp.
- Quests: Team-Quests (#792, services/team_fortschritt_service.py quest_tage): je
  erreichter Quest eines eigenen Teams mit deckender Einwilligung, wenn die Person in
  der Woche einen Beitrag gespeichert hat, der heute sichtbar ist; gezaehlt am
  Montag nach der Woche, je Tag gedeckelt. Nur mit Schalter team_quests, sonst bleibt die Stufe 0. Nur mit Schalter
  spielgefuehl_buehne und der Einwilligung zum Spielgefuehl-Wortlaut mit Quest-Punkten
  (spielgefuehl-2026-11-28, -12-09, -12-18 oder -12-23, ``QUEST_WORTLAUTE``, juristische Vorgabe vom 27.11.), und es zaehlen nur
  Beitraege ab dieser Einwilligung: keine rueckwirkende
  Gutschrift fuer Wochen davor (``quest_einwilligung_seit``).

Ein Startkonto sammelt keine Punkte, ein Konto ohne geltende Einwilligung "Punkte
und Meilensteine" (nie erteilt oder widerrufen) auch nicht: Die
Datenschutzerklaerung stuetzt die Punkte auf diese eigene, freiwillige Einwilligung
(domain/punkte_einwilligung.py, #351), nicht mehr auf die Art.-9-Einwilligung zur
Mitwirkung. Gefragt wird je Abruf, damit ein Widerruf sofort wirkt.

Punkte je Saison (Rangliste, #793): Mit ``zeitraum`` zaehlt nur, was in diese Tage
faellt. Tun und Bewerten nach ihrem Tag, Quests nach ihrer Quest-Woche (deren
Montag liegt in der Saison, wie bei domain.saisons.wochen_der_saison; gutgeschrieben
wird erst am Montag danach, eine Quest der letzten Saisonwoche zaehlt also noch fuer
diese Saison), Zustimmung nach dem Tag ihrer letzten Aenderung, Nutzung nach den entdoppelten Nutzungsereignissen (usage_events mit
``entdoppelt``). Die gibt es nur fuer die Frist der usage_events (90 Tage,
cleanup_old_events): Was laenger zurueckliegt, zaehlt fuer die Saison nicht mehr.
Gespeichert wird dafuer nichts Neues.
"""

import asyncio
from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from typing import (
    Any,
    Tuple,
    Awaitable,
    Callable,
    Dict,
    Iterable,
    List,
    Optional,
    Protocol,
    Set,
)

from core.config import Settings
from core.logging import get_logger
from domain.punkte import Punktegewichte, Punktestand, Wirkungsdaten, punkte_berechnen
from services import spielgefuehl_service

logger = get_logger(__name__)

KEINE_PUNKTE = Punktestand(tun=0, quests=0, wirkung=0, sammelt=False)
"""Startkonto oder keine geltende Einwilligung: kein Punktestand, nicht nur 0."""

SichtbareBeitraege = Callable[[str], Awaitable[List[Any]]]
"""Die sichtbaren Beitraege einer Person (ohne Aussagen und Herkuenfte), mit id und created."""


class NutzungsQuelle(Protocol):
    def get_nutzung_entdoppelt_batch(
        self, content_ids: List[Any]
    ) -> Dict[str, int]: ...

    def nutzung_entdoppelt_im_zeitraum(
        self, content_ids: List[Any], von: date, bis: date
    ) -> int: ...


class StimmenUndEinwuerfe(Protocol):
    def zustimmungen(
        self,
        content_ids: List[Any],
        ausgenommen: Set[str],
        zeitraum: Optional[Tuple[date, date]] = None,
    ) -> int: ...

    def einwuerfe_ausformuliert_je_tag(
        self, user_id: str, bis: datetime
    ) -> Dict[date, int]: ...

    def bewertungen_je_tag(
        self, user_id: str, ohne_beitraege: List[Any]
    ) -> Dict[date, int]: ...

    def braunbrocken_je_tag(self, user_id: str) -> Dict[date, int]: ...


def gewichte_aus(settings: Settings) -> Punktegewichte:
    return Punktegewichte(
        nutzung=settings.punkte_nutzung,
        zustimmung=settings.punkte_zustimmung,
        beitrag=settings.punkte_beitrag,
        einwurf_ausformuliert=settings.punkte_einwurf_ausformuliert,
        deckel_tun_je_tag=settings.punkte_deckel_tun_je_tag,
        quest=settings.punkte_quest,
        deckel_quests_je_tag=settings.punkte_deckel_quests_je_tag,
        bewertung=settings.punkte_bewertung,
        deckel_bewertungen_je_tag=settings.punkte_deckel_bewertungen_je_tag,
    )


def _je_tag(tage: Iterable[date]) -> Dict[date, int]:
    zaehler: Dict[date, int] = {}
    for tag in tage:
        zaehler[tag] = zaehler.get(tag, 0) + 1
    return zaehler


def _im_zeitraum(
    je_tag: Dict[date, int], zeitraum: Tuple[date, date]
) -> Dict[date, int]:
    von, bis = zeitraum
    return {tag: n for tag, n in je_tag.items() if von <= tag <= bis}


# quest_tage liefert den Montag nach der Quest-Woche; die Woche beginnt eine Woche davor.
QUEST_WOCHE = timedelta(days=7)


def _quests_der_saison(
    quests_je_tag: Dict[date, int], zeitraum: Tuple[date, date]
) -> Dict[date, int]:
    """
    Die Quest-Punkte, deren Quest-Woche zur Saison gehoert: Ihr Montag liegt im
    Zeitraum (Entscheidung Maintainer 25.11., #793), nicht der Tag der Gutschrift.
    """
    von, bis = zeitraum
    return {
        tag: n for tag, n in quests_je_tag.items() if von <= tag - QUEST_WOCHE <= bis
    }


class PunkteService:
    def __init__(
        self,
        sichtbare_beitraege: SichtbareBeitraege,
        nutzung: NutzungsQuelle,
        stimmen_und_einwuerfe: StimmenUndEinwuerfe,
        settings: Settings,
        jetzt: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
        eingewilligt: Optional[Callable[[str], bool]] = None,
        quest_tage: Optional[Callable[[str, List[datetime]], Dict[date, int]]] = None,
        quest_einwilligung_seit: Optional[Callable[[str], Optional[datetime]]] = None,
        quests_wirksam: Callable[[], bool] = lambda: True,
        haeppchen_je_tag: Optional[Callable[[str], Dict[date, int]]] = None,
        uebungen_freigegeben: Optional[Callable[[str], List[date]]] = None,
        themen_punkte: Optional[Callable[[str], Dict[date, int]]] = None,
    ):
        self._sichtbare_beitraege = sichtbare_beitraege
        self._nutzung = nutzung
        self._stimmen_und_einwuerfe = stimmen_und_einwuerfe
        self._settings = settings
        self._jetzt = jetzt
        # Ohne Angabe die gespeicherte Einwilligung "Punkte und Meilensteine"; spaet
        # geholt, damit Tests das Repository ersetzen koennen.
        self._eingewilligt = eingewilligt or (
            lambda user_id: spielgefuehl_service.punkte_eingewilligt(user_id)
        )
        # Team-Quests (#792); ohne Angabe keine Quest-Punkte.
        self._quest_tage = quest_tage
        # Seit wann die Einwilligung zum Wortlaut mit Quest-Punkten gilt (None: keine);
        # ohne Angabe aus der Tabelle spielgefuehl, spaet geholt wie oben.
        self._quest_einwilligung_seit = quest_einwilligung_seit or (
            lambda user_id: spielgefuehl_service.quest_einwilligung_seit(
                user_id, self._settings
            )
        )
        # Schalter team_quests: aus, wird auch die Einwilligung nicht gelesen
        self._quests_wirksam = quests_wirksam
        # Kontern-Haeppchen (Schalter haeppchen_punkte): gewichtete Punkte je Montag;
        # ohne Angabe keine. Der Dienst fragt seinen Schalter selbst.
        self._haeppchen_je_tag = haeppchen_je_tag
        # Freigegebene eigene Uebungen: Tage der Freigabe, zaehlen wie ein Beitrag. Leer ohne
        # Einwilligung, die Uebungen nennt (dependencies.py ``_uebungen_freigegeben``)
        self._uebungen_freigegeben = uebungen_freigegeben
        # Gleich gewaehlte Themen: gewichtete Punkte je Tag, leer ohne Schalter und
        # Einwilligung (dependencies.py ``_themen_punkte``)
        self._themen_punkte = themen_punkte

    async def _quests(self, user_id, beitraege) -> Tuple[Dict[date, int], bool]:
        """
        Quest-Punkte der Team-Quests und ob sie gelesen wurden. Scheitert das, fehlen
        nur sie (Fehler im Log), und der Stand gilt als unvollstaendig. Nur mit der
        Einwilligung zum Wortlaut mit Quest-Punkten, und nur Beitraege ab ihr zaehlen:
        Eine Quest-Woche vor der Einwilligung bringt nichts, auch nicht im Nachhinein.
        """
        if self._quest_tage is None:
            return {}, True
        try:
            if not self._quests_wirksam():
                return {}, True
            seit = await asyncio.to_thread(self._quest_einwilligung_seit, user_id)
            if seit is None:
                return {}, True
            ab = seit.astimezone(timezone.utc)
            erstellt = [
                b.created for b in beitraege if b.created.astimezone(timezone.utc) >= ab
            ]
            return (
                await asyncio.to_thread(self._quest_tage, user_id, erstellt),
                True,
            )
        except Exception as e:
            logger.error(f"Team quest points not read: {type(e).__name__}")
            return {}, False

    async def _haeppchen(self, user_id: str) -> Tuple[Dict[date, int], bool]:
        """Haeppchen-Punkte je Montag; scheitert das Lesen, fehlen nur sie (unvollstaendig)."""
        if self._haeppchen_je_tag is None:
            return {}, True
        try:
            return await asyncio.to_thread(self._haeppchen_je_tag, user_id), True
        except Exception as e:
            logger.error(f"Haeppchen points not read: {type(e).__name__}")
            return {}, False

    async def _uebungen(self, user_id: str) -> Tuple[List[date], bool]:
        if self._uebungen_freigegeben is None:
            return [], True
        try:
            return await asyncio.to_thread(self._uebungen_freigegeben, user_id), True
        except Exception as e:
            logger.error(f"Approved uebungen not read: {type(e).__name__}")
            return [], False

    async def _themen(self, user_id: str) -> Tuple[Dict[date, int], bool]:
        if self._themen_punkte is None:
            return {}, True
        try:
            return await asyncio.to_thread(self._themen_punkte, user_id), True
        except Exception as e:
            logger.error(f"Themen points not read: {type(e).__name__}")
            return {}, False

    async def punkte(
        self, user_id: str, zeitraum: Optional[Tuple[date, date]] = None
    ) -> Punktestand:
        """
        Der Punktestand; mit ``zeitraum`` (erster und letzter Tag, UTC, beide
        eingeschlossen) nur aus diesen Tagen, etwa fuer die Saison (#793).
        """
        gewichte = gewichte_aus(self._settings)
        if self._settings.ist_startkonto(user_id):
            return KEINE_PUNKTE
        if not await asyncio.to_thread(self._eingewilligt, user_id):
            return KEINE_PUNKTE

        beitraege = await self._sichtbare_beitraege(user_id)
        ids = [b.id for b in beitraege]
        # Die Repositories fragen PostgreSQL synchron ab: im Thread, nicht im Event-Loop.
        if zeitraum is None:
            nutzung = sum(
                (
                    await asyncio.to_thread(
                        self._nutzung.get_nutzung_entdoppelt_batch, ids
                    )
                ).values()
            )
        else:
            nutzung = await asyncio.to_thread(
                self._nutzung.nutzung_entdoppelt_im_zeitraum, ids, *zeitraum
            )
        ausgenommen = {user_id} | set(self._settings.startkonto_kennungen())
        if zeitraum is None:
            zustimmungen = await asyncio.to_thread(
                self._stimmen_und_einwuerfe.zustimmungen, ids, ausgenommen
            )
        else:
            zustimmungen = await asyncio.to_thread(
                self._stimmen_und_einwuerfe.zustimmungen, ids, ausgenommen, zeitraum
            )
        einwuerfe = await asyncio.to_thread(
            self._stimmen_und_einwuerfe.einwuerfe_ausformuliert_je_tag,
            user_id,
            bis=self._jetzt(),
        )
        bewertungen = await asyncio.to_thread(
            self._stimmen_und_einwuerfe.bewertungen_je_tag, user_id, ids
        )
        braunbrocken = await asyncio.to_thread(
            self._stimmen_und_einwuerfe.braunbrocken_je_tag, user_id
        )
        uebungen, uebungen_gelesen = await self._uebungen(user_id)
        beitraege_je_tag = _je_tag(
            [b.created.astimezone(timezone.utc).date() for b in beitraege] + uebungen
        )
        quests, vollstaendig = await self._quests(user_id, beitraege)
        vollstaendig = vollstaendig and uebungen_gelesen
        haeppchen, haeppchen_gelesen = await self._haeppchen(user_id)
        vollstaendig = vollstaendig and haeppchen_gelesen
        themen, themen_gelesen = await self._themen(user_id)
        vollstaendig = vollstaendig and themen_gelesen
        if zeitraum is not None:
            haeppchen = _im_zeitraum(haeppchen, zeitraum)
            themen = _im_zeitraum(themen, zeitraum)
            beitraege_je_tag = _im_zeitraum(beitraege_je_tag, zeitraum)
            einwuerfe = _im_zeitraum(einwuerfe, zeitraum)
            braunbrocken = _im_zeitraum(braunbrocken, zeitraum)
            bewertungen = _im_zeitraum(bewertungen, zeitraum)
            # Quest-Punkte der Team-Quests (#792) nach der Woche der Quest
            quests = _quests_der_saison(quests, zeitraum)
        daten = Wirkungsdaten(
            nutzungen=nutzung,
            zustimmungen=zustimmungen,
            beitraege_je_tag=beitraege_je_tag,
            einwuerfe_ausformuliert_je_tag=einwuerfe,
            braunbrocken_je_tag=braunbrocken,
            quests_je_tag=quests,
            bewertungen_je_tag=bewertungen,
            haeppchen_punkte_je_tag=haeppchen,
            themen_punkte_je_tag=themen,
        )
        stand = punkte_berechnen(daten, gewichte)
        return stand if vollstaendig else replace(stand, vollstaendig=False)
