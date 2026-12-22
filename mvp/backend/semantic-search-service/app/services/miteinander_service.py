"""
Rangliste miteinander (Schalter, Regeln und Wortlaute in domain/miteinander.py): kleine Rangliste, Rangliste im Team, Herausforderung.

Wer wen sieht, wird bei jedem Abruf neu bestimmt und nie gemerkt: Die Person und ihr
Gegenueber spielen in der Rangliste mit (services/rangliste_service.py, ``mitspielende``:
Einwilligungen und Voraussetzungen), beide haben der jeweiligen Sicht zugestimmt, und im
Team und bei Herausforderungen blockiert keine der beiden die andere. Ein Widerruf und
eine Blockierung wirken so beim naechsten Abruf. Laesst sich eine dieser Fragen nicht
beantworten, scheitert der ganze Abruf: lieber keine Liste als eine mit zu vielen Leuten.

Blockierungen gelten auch bei ausgeschaltetem Schalter ``blockieren``, solange es sie gibt.

Nur die Antworten der laufenden Woche je Person liegen ``CACHE_SEKUNDEN`` im
Arbeitsspeicher, weil ein Abruf sie sonst fuer das ganze Team aus Qdrant laedt.
Gezaehlt werden sichtbare Beitraege ausser Posts und Bildern: Die stehen ohne
Autorschaft in der App, eine Zahl an der Person wuerde sie verraten.
"""

import asyncio
import time
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import (
    Any,
    Awaitable,
    Callable,
    Collection,
    Dict,
    FrozenSet,
    Iterable,
    List,
    Optional,
    Tuple,
)

from core.logging import get_logger
from domain.miteinander import (
    MINDEST_FRAGEN,
    Freigabe,
    KleineListe,
    TeamListe,
    adresse_fuer,
    geschafft,
    kandidaten,
    kleine_liste,
    team_liste,
    wortlaut_pruefen,
)
from domain.rangliste import MIN_TEILNEHMENDE
from repositories.miteinander_repository import (
    EigenesTeam,
    Herausforderung,
    MiteinanderRepository,
    NichtMoeglich,
)
from services.blockieren_service import NIE_AUSBLENDEN
from utils.utc_tag import heute_utc, wochenbeginn

logger = get_logger(__name__)

CACHE_SEKUNDEN = 60.0
# Hoechstens so viele Personen gleichzeitig aus Qdrant laden
PARALLEL = 8
# Mehr offene Fragen eines Themas merkt sich eine Herausforderung nicht
FRAGEN_MAX = 200


class NichtGefunden(LookupError):
    """Keine solche eigene Mitgliedschaft, Einladung oder einladbare Person."""


@dataclass(frozen=True)
class _Antwort:
    id: uuid.UUID
    am: datetime


@dataclass(frozen=True)
class TeamStand:
    mitgliedschaft_id: uuid.UUID
    team_name: str
    ja: bool
    # None ohne eigenes Ja oder solange zu wenige zu sehen sind
    liste: Optional[TeamListe]


@dataclass(frozen=True)
class Einladung:
    id: uuid.UUID
    name: str
    thema: str


@dataclass(frozen=True)
class Laufend:
    name: str
    thema: str
    ich: int
    gegenueber: int


@dataclass(frozen=True)
class HerausforderungStand:
    # An mich, noch offen
    einladungen: List[Einladung] = field(default_factory=list)
    laufend: List[Laufend] = field(default_factory=list)
    # Namen, die ich diese Woche eingeladen habe und die (noch) nicht mitmachen; ein
    # „Nicht jetzt“ steht bewusst nicht dabei
    eingeladen: List[str] = field(default_factory=list)
    # (Adresse, Name)
    kandidaten: List[Tuple[str, str]] = field(default_factory=list)


@dataclass(frozen=True)
class MiteinanderStand:
    # Die Person spielt in der Rangliste mit; sonst ist alles andere leer
    spielt_mit: bool
    klein_ja: bool = False
    # Unter zehn Mitspielenden in einer laufenden Saison: Die Frage lohnt sich
    klein_moeglich: bool = False
    klein: Optional[KleineListe] = None
    teams: List[TeamStand] = field(default_factory=list)
    herausforderung_ja: bool = False
    herausforderung: HerausforderungStand = field(default_factory=HerausforderungStand)


class MiteinanderService:
    def __init__(
        self,
        repository: MiteinanderRepository,
        mitspielende: Callable[[str], Awaitable[Any]],
        blockiert: Callable[[str], FrozenSet[str]],
        beitraege: Callable[[str], Awaitable[Iterable[Any]]],
        beantwortet: Callable[[List[uuid.UUID]], Awaitable[Dict[uuid.UUID, List[str]]]],
        offene_fragen: Callable[[], Awaitable[Tuple[Optional[str], List[str]]]],
        team_saison: Callable[[], str],
        heute: Callable[[], date] = heute_utc,
        uhr: Callable[[], float] = time.monotonic,
    ):
        """
        ``mitspielende``: RanglisteService.mitspielende; ``blockiert``: beide Richtungen;
        ``beitraege``: die sichtbaren Beitraege einer Person; ``beantwortet``: Beitrag ->
        IDs der Aussagen, auf die er antwortet; ``offene_fragen``: Thema mit dem meisten
        Bedarf und seine Aussagen ohne Antwort.
        """
        self._repository = repository
        self._mitspielende = mitspielende
        self._blockiert = blockiert
        self._beitraege = beitraege
        self._beantwortet = beantwortet
        self._offene_fragen = offene_fragen
        self._team_saison = team_saison
        self._heute = heute
        self._uhr = uhr
        self._wochen: Dict[Tuple[str, date], Tuple[float, List[_Antwort]]] = {}

    # --- Einwilligung ----------------------------------------------------------

    async def antworten(
        self,
        user_id: str,
        art: Freigabe,
        ja: bool,
        wortlaut: str,
        mitgliedschaft_id: Optional[uuid.UUID] = None,
    ) -> None:
        """
        Ja oder Nein. Den Schalter prueft der Endpunkt. Ein Ja nur, wer gerade in der
        Rangliste mitspielt: Sonst gaelte es nach einem spaeteren Einstieg ungefragt.
        """
        wortlaut_pruefen(art, wortlaut, ja)
        if ja and await self._mitspielende(user_id) is None:
            raise NichtGefunden()
        await asyncio.to_thread(
            self._speichern, user_id, art, ja, wortlaut, mitgliedschaft_id
        )

    def _speichern(
        self,
        user_id: str,
        art: Freigabe,
        ja: bool,
        wortlaut: str,
        mitgliedschaft_id: Optional[uuid.UUID],
    ) -> None:
        if art is Freigabe.TEAM:
            if mitgliedschaft_id is None or not self._repository.team_antworten(
                user_id, mitgliedschaft_id, ja, wortlaut
            ):
                raise NichtGefunden()
        elif ja:
            self._repository.zustimmen(user_id, art, wortlaut)
        else:
            self._repository.zuruecknehmen(user_id, art)

    # --- Stand -----------------------------------------------------------------

    async def stand(
        self, user_id: str, teile: Collection[Freigabe] = tuple(Freigabe)
    ) -> MiteinanderStand:
        """``teile``: nur die mit wirksamem Schalter; die uebrigen bleiben leer."""
        runde = await self._mitspielende(user_id)
        if runde is None:
            return MiteinanderStand(spielt_mit=False)
        saison, punkte, namen = runde
        ja, blockiert, teams = await asyncio.gather(
            asyncio.to_thread(self._repository.eigene_ja, user_id),
            asyncio.to_thread(self._blockiert, user_id),
            self._eigene_teams(user_id) if Freigabe.TEAM in teile else _keine(),
        )
        ja = {art: wortlaut for art, wortlaut in ja.items() if art in teile}
        klein: Optional[KleineListe] = None
        if Freigabe.KLEIN in ja and saison is not None:
            klein = kleine_liste(
                punkte,
                namen,
                user_id,
                await asyncio.to_thread(self._repository.freigegeben, Freigabe.KLEIN),
            )
        herausforderung = HerausforderungStand()
        if Freigabe.HERAUSFORDERUNG in ja:
            herausforderung = await self._herausforderung(user_id, namen, blockiert)
        return MiteinanderStand(
            spielt_mit=True,
            klein_ja=Freigabe.KLEIN in ja,
            klein_moeglich=user_id in punkte and len(punkte) < MIN_TEILNEHMENDE,
            klein=klein,
            teams=[await self._team(t, user_id, namen, blockiert) for t in teams],
            herausforderung_ja=Freigabe.HERAUSFORDERUNG in ja,
            herausforderung=herausforderung,
        )

    async def _eigene_teams(self, user_id: str) -> List[EigenesTeam]:
        saison = await asyncio.to_thread(self._team_saison)
        teams = await asyncio.to_thread(self._repository.eigene_teams, user_id)
        return [t for t in teams if t.saison == saison]

    async def _team(
        self,
        team: EigenesTeam,
        user_id: str,
        mitspielende: Collection[str],
        blockiert: Collection[str],
    ) -> TeamStand:
        liste: Optional[TeamListe] = None
        if team.ja:
            freigegeben = await asyncio.to_thread(
                self._repository.team_freigegeben, team.team_name, team.saison
            )
            sichtbar = {
                k: f
                for k, f in freigegeben.items()
                if k in mitspielende and k not in blockiert
            }
            liste = team_liste(
                await self._je_woche({k: _utc(f.ab) for k, f in sichtbar.items()}),
                {k: f.name for k, f in sichtbar.items()},
                user_id,
            )
        return TeamStand(team.mitgliedschaft_id, team.team_name, team.ja, liste)

    async def _herausforderung(
        self, user_id: str, namen: Dict[str, str], blockiert: Collection[str]
    ) -> HerausforderungStand:
        woche = wochenbeginn(self._heute())
        adressen, alle = await asyncio.gather(
            asyncio.to_thread(self._repository.freigegeben, Freigabe.HERAUSFORDERUNG),
            asyncio.to_thread(self._repository.der_woche, user_id, woche),
        )
        erreichbar = {
            k: adresse_fuer(user_id, a, woche)
            for k, a in adressen.items()
            if k in namen and k != user_id and k not in blockiert
        }
        sichtbar = [h for h in alle if h.gegenueber(user_id) in erreichbar]
        laufend = [h for h in sichtbar if h.angenommen_am is not None]
        schon = {h.gegenueber(user_id) for h in alle}
        return HerausforderungStand(
            einladungen=[
                Einladung(h.id, namen[h.von], h.thema)
                for h in sichtbar
                if h.an == user_id
                and h.angenommen_am is None
                and h.abgelehnt_am is None
                and not laufend
            ],
            laufend=[
                Laufend(
                    name=namen[h.gegenueber(user_id)],
                    thema=h.thema,
                    ich=await self._fortschritt(h, user_id),
                    gegenueber=await self._fortschritt(h, h.gegenueber(user_id)),
                )
                for h in laufend
            ],
            eingeladen=[
                namen[h.an]
                for h in sichtbar
                if h.von == user_id and h.angenommen_am is None
            ],
            kandidaten=(
                []
                if laufend
                else kandidaten(
                    {k: a for k, a in erreichbar.items() if k not in schon},
                    namen,
                    woche,
                )
            ),
        )

    # --- Herausfordern ---------------------------------------------------------

    async def einladen(self, user_id: str, adresse: str) -> None:
        """
        ``NichtGefunden``, wenn die Adresse zu niemandem gehoert, den die Person gerade
        einladen kann (auch bei Blockierung; der Grund steht nicht dabei).
        ``NichtMoeglich`` bei einer Grenze oder ohne genug offene Fragen.
        """
        namen, erreichbar, blockiert = await self._erreichbar(user_id)
        an = next((k for k, a in erreichbar.items() if a == adresse), None)
        if an is None:
            raise NichtGefunden()
        thema, fragen = await self._offene_fragen()
        if thema is None or len(fragen) < MINDEST_FRAGEN:
            raise NichtMoeglich()
        await asyncio.to_thread(
            self._repository.einladen,
            user_id,
            an,
            wochenbeginn(self._heute()),
            thema,
            fragen[:FRAGEN_MAX],
            blockiert,
        )

    async def beantworten(
        self, user_id: str, herausforderung_id: uuid.UUID, annehmen: bool
    ) -> None:
        namen, erreichbar, _ = await self._erreichbar(user_id)
        # Wer nicht (mehr) erreichbar ist, zaehlt wie blockiert: Die Einladung ist weg
        woche = wochenbeginn(self._heute())
        alle = await asyncio.to_thread(self._repository.der_woche, user_id, woche)
        ohne = {h.gegenueber(user_id) for h in alle} - set(erreichbar)
        von = next((h.von for h in alle if h.id == herausforderung_id), None)
        ohne_gegenueber = (
            await asyncio.to_thread(self._blockiert, von) if von else frozenset()
        )
        if not await asyncio.to_thread(
            self._repository.beantworten,
            user_id,
            herausforderung_id,
            woche,
            annehmen,
            ohne,
            ohne_gegenueber,
        ):
            raise NichtGefunden()

    async def _erreichbar(
        self, user_id: str
    ) -> Tuple[Dict[str, str], Dict[str, str], FrozenSet[str]]:
        """Namen, einladbare Personen (Kennung -> Adresse) und Blockierte."""
        runde = await self._mitspielende(user_id)
        if runde is None:
            raise NichtGefunden()
        _, _, namen = runde
        adressen, blockiert = await asyncio.gather(
            asyncio.to_thread(self._repository.freigegeben, Freigabe.HERAUSFORDERUNG),
            asyncio.to_thread(self._blockiert, user_id),
        )
        if user_id not in adressen:
            raise NichtGefunden()
        woche = wochenbeginn(self._heute())
        return (
            namen,
            {
                k: adresse_fuer(user_id, a, woche)
                for k, a in adressen.items()
                if k in namen and k != user_id and k not in blockiert
            },
            blockiert,
        )

    # --- Zaehlen ---------------------------------------------------------------

    async def _woche_von(self, kennung: str) -> List[_Antwort]:
        """Die Antworten der laufenden Woche mit kurzem Cache."""
        woche = wochenbeginn(self._heute())
        jetzt = self._uhr()
        treffer = self._wochen.get((kennung, woche))
        if treffer is not None and jetzt - treffer[0] < CACHE_SEKUNDEN:
            return treffer[1]
        montag = datetime(woche.year, woche.month, woche.day, tzinfo=timezone.utc)
        antworten = [
            _Antwort(uuid.UUID(str(b.id)), _utc(b.created))
            for b in await self._beitraege(kennung)
            if _typ(b) not in NIE_AUSBLENDEN and _utc(b.created) >= montag
        ]
        # Abgelaufene mitnehmen, damit der Speicher nicht waechst
        self._wochen = {
            k: v for k, v in self._wochen.items() if jetzt - v[0] < CACHE_SEKUNDEN
        }
        self._wochen[(kennung, woche)] = (jetzt, antworten)
        return antworten

    async def _je_woche(self, ab: Dict[str, datetime]) -> Dict[str, int]:
        """Antworten der laufenden Woche je Person, erst ab ihrem Ja."""
        begrenzung = asyncio.Semaphore(PARALLEL)

        async def eine(kennung: str) -> Tuple[str, int]:
            async with begrenzung:
                antworten = await self._woche_von(kennung)
                return kennung, sum(1 for a in antworten if a.am >= ab[kennung])

        return dict(await asyncio.gather(*(eine(k) for k in ab)))

    async def _fortschritt(self, h: Herausforderung, kennung: str) -> int:
        """Beantwortete Fragen der Liste seit dem Annehmen, hoechstens ZIEL."""
        assert h.angenommen_am is not None
        ab = _utc(h.angenommen_am)
        ids = [a.id for a in await self._woche_von(kennung) if a.am >= ab]
        if not ids:
            return 0
        zu = await self._beantwortet(ids)
        return geschafft(
            h.fragen, (aussage for ziele in zu.values() for aussage in ziele)
        )


async def _keine() -> List[EigenesTeam]:
    return []


def _utc(zeit: datetime) -> datetime:
    return zeit if zeit.tzinfo is not None else zeit.replace(tzinfo=timezone.utc)


def _typ(beitrag: Any) -> str:
    typ = beitrag.content_type
    return str(getattr(typ, "value", typ))


def zuruecknehmen(
    user_id: str, repository: Optional[MiteinanderRepository] = None
) -> None:
    """
    Wer nicht mehr in der Rangliste mitspielt (services/rangliste_service.py), nimmt damit
    auch diese drei Ja zurueck, auch bei ausgeschaltetem Schalter: Sonst gaelten sie nach
    einem neuen Ja zur Rangliste ungefragt weiter. Synchron.
    """
    from repositories.miteinander_repository import get_miteinander_repository

    (repository or get_miteinander_repository()).alles_zuruecknehmen(user_id)


_service: Optional[MiteinanderService] = None


def get_miteinander_service() -> MiteinanderService:
    global _service
    if _service is None:
        from core.config import settings
        from dependencies import (
            _sichtbare_beitraege,
            get_statement_service,
            team_duell_liste,
        )
        from repositories.blockierung_repository import get_blockierung_repository
        from repositories.miteinander_repository import get_miteinander_repository
        from services.einstellungen_service import aktuelle_saison
        from services.rangliste_service import get_rangliste_service

        async def beantwortet(
            ids: List[uuid.UUID],
        ) -> Dict[uuid.UUID, List[str]]:
            zu = await get_statement_service().zu_antworten(ids)
            return {k: [str(a.id) for a in v] for k, v in zu.items()}

        _service = MiteinanderService(
            get_miteinander_repository(),
            lambda kennung: get_rangliste_service().mitspielende(kennung),
            lambda kennung: get_blockierung_repository().in_beide_richtungen(kennung),
            _sichtbare_beitraege(settings),
            beantwortet,
            team_duell_liste,
            aktuelle_saison,
        )
    return _service


def miteinander_service_setzen(service: Optional[MiteinanderService]) -> None:
    """Fuer Tests: einen eigenen Dienst einsetzen (None: beim naechsten Abruf neu)."""
    global _service
    _service = service
