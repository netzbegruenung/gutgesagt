"""
Themen an Aussagen: von Hand zuordnen, lesen und als Testset exportieren.

Eine Aussage hat null bis drei Themen aus der festen Liste (domain/themen.py).
Gespeichert wird je Zuordnung nur Aussage, Thema und Zuordnungsart, keine Person und
kein Zeitpunkt: Das Testset fuer spaetere Themenvorschlaege (#401) soll ohne
Personendaten exportierbar sein, und wer zugeordnet hat, braucht niemand.

Die Zuordnungsart unterscheidet die Zuordnungen von Hand (auch die der Redaktion und
die aus Stimmen) von denen des Wartungsskripts fuer Vorschlaege; nur die von Menschen
taugen als Testset.

Mit dem Schalter ``themen_gemeinsam`` setzt niemand ausser der Redaktion Themen allein:
Jede Wahl ist eine Stimme je Konto (``abstimmen``), was gilt, rechnet
domain/themen_stimmen.py.
"""

import asyncio
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import (
    Callable,
    Collection,
    Dict,
    Iterable,
    List,
    Optional,
    Protocol,
    Tuple,
)

from pydantic import ValidationError

from core.logging import get_logger
from domain.models.content_origin import ContentOrigin
from domain.models.content_status import ContentStatus
from domain.models.statement import StatementDbEntry, angelegt_am
from domain.themen import (
    NACH_SCHLUESSEL,
    THEMEN,
    ThemaUngueltig,
    Zuordnungsart,
    themen_pruefen,
)
from domain.themen_stimmen import Stimme, geltende_themen, zaehlen
from services.content.statement_service import AussageNichtGefunden, StatementService

logger = get_logger(__name__)

VON_HAND = Zuordnungsart.VON_HAND
# Von Menschen gesetzt, also im Testset
VON_MENSCHEN = (VON_HAND, Zuordnungsart.GEMEINSAM, Zuordnungsart.REDAKTION)

_REIHENFOLGE = {t.schluessel: i for i, t in enumerate(THEMEN)}


class IAussageThemenRepository(Protocol):
    def setzen(
        self, statement_id: uuid.UUID, themen: List[str], zuordnungsart: Zuordnungsart
    ) -> None: ...

    def ergaenzen(
        self, statement_id: uuid.UUID, themen: List[str], zuordnungsart: Zuordnungsart
    ) -> List[str]: ...

    def themen_von(
        self, statement_ids: Iterable[uuid.UUID]
    ) -> Dict[uuid.UUID, List[str]]: ...

    def zuordnungen(
        self, zuordnungsart: Zuordnungsart
    ) -> Dict[uuid.UUID, List[str]]: ...


@dataclass(frozen=True)
class Abstimmung:
    """
    Der Stand einer Aussage aus Sicht eines Kontos. ``andere`` (Thema -> Zahl) ist nur
    gefuellt, wenn das Konto selbst gewaehlt hat.
    """

    themen: List[str]
    meine: List[str] = field(default_factory=list)
    andere: Dict[str, int] = field(default_factory=dict)
    # Die eigene Aussage: Die Wahl zaehlt nicht und wird nicht gespeichert
    eigene: bool = False
    # Startkonto: Die Wahl wird nicht gespeichert
    startkonto: bool = False


@dataclass(frozen=True)
class ThemenZuordnung:
    """Eine Zeile des Testsets: bewusst ohne Autor, Kennung und Zeitpunkt."""

    statement_id: uuid.UUID
    text: str
    themen: List[str]
    zuordnungsart: Zuordnungsart


@dataclass(frozen=True)
class AussageMitThemen:
    statement_id: uuid.UUID
    text: str
    themen: Tuple[str, ...]
    # Ob ihre Zuordnung von Hand ins Testset geht (fuers_testset).
    im_testset: bool
    # Wie viele sichtbare Antworten sie hat ("N Antworten"), fuer die Reihenfolge
    antworten: int = 0
    # Themen vom Wartungsskript (Zuordnungsart.VORSCHLAG): bis jemand sie von Hand setzt,
    # gehen sie nicht ins Testset
    vorgeschlagen: bool = False


@dataclass(frozen=True)
class AussageZumSortieren:
    """Eine Aussage ohne Thema fuer die Themen-Runde (GLOSSARY.md "Themen-Runde")."""

    statement_id: uuid.UUID
    text: str
    antworten: int


# So viele Aussagen bekommt eine Runde hoechstens auf einmal: drei werden zugeordnet,
# der Rest ist Vorrat fuer "Passt keins", ohne neue Anfrage.
SORTIERRUNDE_VORRAT = 12


def fuers_testset(aussage: StatementDbEntry) -> bool:
    """
    Ob die Zuordnungen einer Aussage ins Testset duerfen: nur sichtbare, und keine
    aus Suchanfragen, auch keine beantworteten. Deren Text ist, was eine Person
    eingetippt hat, und kann Persoenliches enthalten. In der App sehen Mitwirkende
    ihn ab der Schwelle von "Suchen ohne Treffer"; aus der App hinaus geht er nicht.
    """
    return (
        aussage.status == ContentStatus.VISIBLE
        and aussage.origin is not ContentOrigin.SEARCH_QUERY
    )


def _antworten(aussage: StatementDbEntry) -> int:
    return int(getattr(aussage, "replysuggestions_count", 0) or 0)


def _nach_antworten(aussagen: List[StatementDbEntry]) -> None:
    """Die mit den meisten Antworten zuerst, bei Gleichstand die neuesten (an Ort)."""
    aussagen.sort(key=angelegt_am, reverse=True)
    aussagen.sort(key=_antworten, reverse=True)


def _bekannt_und_geordnet(themen: Iterable[str]) -> List[str]:
    return sorted((t for t in themen if t in NACH_SCHLUESSEL), key=_REIHENFOLGE.get)


class AussageThemenService:
    def __init__(
        self,
        repository: IAussageThemenRepository,
        statement_service: StatementService,
        stimmen=None,
        gemeinsam: Callable[[], bool] = lambda: False,
        ausgenommen: Callable[[], Collection[str]] = frozenset,
        heute: Callable[[], date] = lambda: datetime.now(timezone.utc).date(),
    ):
        """
        ``stimmen`` (ThemenStimmenRepository), ``gemeinsam`` (Schalter) und
        ``ausgenommen`` (Konten, die nicht zaehlen) nur fuer "Themen gemeinsam
        zuordnen"; ohne sie bleibt alles wie bisher.
        """
        self._repository = repository
        self._statement_service = statement_service
        self._stimmen = stimmen
        self._gemeinsam = gemeinsam
        self._ausgenommen = ausgenommen
        self._heute = heute

    def gemeinsam_an(self) -> bool:
        return self._stimmen is not None and self._gemeinsam()

    async def abstimmen(
        self, statement_id: uuid.UUID, user_id: str, themen: List[str]
    ) -> Abstimmung:
        """
        Die Wahl eines Kontos zu einer fremden Aussage setzen (leer: zuruecknehmen);
        Themen gelten erst nach den Regeln (domain/themen_stimmen.py).

        Raises:
            ThemaUngueltig, AussageNichtGefunden: wie `zuordnen`.
        """
        geprueft = themen_pruefen(themen)
        aussage = await self._sichtbare_aussage(statement_id)
        if aussage.original_author == user_id:
            return self._stand(statement_id, user_id, eigene=True)
        if self._ist_startkonto(user_id):
            # Startkonten zaehlen nicht, also wird ihre Wahl auch nicht gespeichert
            return self._stand(statement_id, user_id, startkonto=True)
        self._stimmen.abstimmen(
            statement_id,
            user_id,
            geprueft,
            self._heute(),
            self._entscheidung(aussage.original_author),
        )
        return self._stand(statement_id, user_id, autor=aussage.original_author)

    async def stimme(self, statement_id: uuid.UUID, user_id: str) -> Abstimmung:
        """Der Stand aus Sicht des Kontos, ohne etwas zu schreiben."""
        aussage = await self._sichtbare_aussage(statement_id)
        return self._stand(
            statement_id,
            user_id,
            autor=aussage.original_author,
            eigene=aussage.original_author == user_id,
            startkonto=self._ist_startkonto(user_id),
        )

    async def ist_eigene(self, statement_id: uuid.UUID, user_id: str) -> bool:
        return (await self._sichtbare_aussage(statement_id)).original_author == user_id

    def _ist_startkonto(self, user_id: str) -> bool:
        return user_id in self._ausgenommen()

    async def konto_entfernen(self, user_id: str) -> int:
        """Die Stimmen eines gesperrten Kontos loeschen und Themen nachziehen."""
        autoren = {
            a.id: a.original_author for a in await self._statement_service.kuratierte()
        }
        return self._stimmen.konto_entfernen(
            user_id, lambda sid: self._entscheidung(autoren.get(sid))
        )

    def _entscheidung(self, autor: Optional[str]):
        ausgenommen = set(self._ausgenommen())

        def entscheiden(
            bisher: List[str], art: Optional[Zuordnungsart], stimmen: List[Stimme]
        ) -> Optional[List[str]]:
            return geltende_themen(bisher, art, stimmen, ausgenommen, autor)

        return entscheiden

    def _stand(
        self,
        statement_id: uuid.UUID,
        user_id: str,
        autor: Optional[str] = None,
        eigene: bool = False,
        startkonto: bool = False,
    ) -> Abstimmung:
        themen = self.themen_von([statement_id]).get(statement_id, [])
        if eigene or startkonto:
            return Abstimmung(themen, eigene=eigene, startkonto=startkonto)
        stimmen = self._stimmen.stimmen_von(statement_id)
        meine = next((list(s.themen) for s in stimmen if s.user_id == user_id), [])
        meine = _bekannt_und_geordnet(meine)
        andere = {}
        if meine:
            andere = zaehlen(stimmen, set(self._ausgenommen()) | {user_id}, autor=autor)
        return Abstimmung(themen, meine, andere)

    async def zuordnen(
        self,
        statement_id: uuid.UUID,
        themen: List[str],
        zuordnungsart: Zuordnungsart = VON_HAND,
    ) -> List[str]:
        """
        Die Themen einer Aussage von Hand setzen; ersetzt die bisherigen, eine
        leere Liste entfernt alle.

        Raises:
            ThemaUngueltig: unbekanntes Thema oder mehr als drei.
            AussageNichtGefunden: Die Aussage gibt es nicht, oder sie ist nicht
                sichtbar (gesperrt oder geloescht).
        """
        geprueft = themen_pruefen(themen)
        await self._sichtbare_aussage(statement_id)
        self._repository.setzen(statement_id, geprueft, zuordnungsart)
        return geprueft

    async def ergaenzen(
        self,
        statement_id: uuid.UUID,
        themen: List[str],
        zuordnungsart: Zuordnungsart = VON_HAND,
    ) -> List[str]:
        """
        Die Themen einer Aussage setzen, nur wenn sie noch keine hat (beim Anlegen,
        themen_beim_anlegen); liefert die, die sie danach hat, in der Reihenfolge der
        Liste. Ohne Wahl nur das Nachsehen. Pruefen und Setzen sind ein Schritt im
        Repository, ohne Zeitfenster dazwischen. Standard ist von Hand; das
        Wartungsskript fuer Vorschlaege setzt Zuordnungsart.VORSCHLAG.

        Raises:
            ThemaUngueltig, AussageNichtGefunden: wie `zuordnen`, nur mit Wahl.
        """
        if not themen:
            return self.themen_von([statement_id]).get(statement_id, [])
        geprueft = themen_pruefen(themen)
        await self._sichtbare_aussage(statement_id)
        return _bekannt_und_geordnet(
            self._repository.ergaenzen(statement_id, geprueft, zuordnungsart)
        )

    def themen_von(
        self, statement_ids: Iterable[uuid.UUID]
    ) -> Dict[uuid.UUID, List[str]]:
        """
        Die Themen je Aussage, in der Reihenfolge der Liste. Aussagen ohne Thema
        fehlen im Ergebnis; Schluessel, die nicht mehr in der Liste stehen, auch.
        """
        ergebnis = {}
        for statement_id, themen in self._repository.themen_von(
            list(statement_ids)
        ).items():
            bekannt = _bekannt_und_geordnet(themen)
            if bekannt:
                ergebnis[statement_id] = bekannt
        return ergebnis

    async def aussagen_zum_zuordnen(self) -> List[AussageMitThemen]:
        """
        Alle sichtbaren Aussagen ohne die unbeantworteten Suchanfragen
        (StatementService.kuratierte), mit ihren Themen, damit sich auch
        beantwortete Aussagen nachtraeglich zuordnen lassen. Zuerst die ohne
        Thema, darin wie in der Themen-Runde die mit den meisten Antworten zuerst,
        bei Gleichstand die neuesten.
        """
        aussagen = await self._statement_service.kuratierte()
        themen = self.themen_von([a.id for a in aussagen])
        vorgeschlagen = self._repository.zuordnungen(Zuordnungsart.VORSCHLAG)
        _nach_antworten(aussagen)
        aussagen.sort(key=lambda a: a.id in themen)
        return [
            AussageMitThemen(
                a.id,
                a.text,
                tuple(themen.get(a.id, ())),
                fuers_testset(a),
                _antworten(a),
                a.id in vorgeschlagen,
            )
            for a in aussagen
        ]

    async def _ohne_thema(self, user_id: str) -> List[StatementDbEntry]:
        """
        Sichtbare Aussagen ohne die unbeantworteten Suchanfragen, ohne jede Zeile in
        aussage_themen und nicht von der Person selbst angelegt, die mit den meisten
        Antworten zuerst, bei Gleichstand die neuesten. Ohne jede Zeile, nicht nur ohne
        bekanntes Thema: Eine Aussage mit einem Schluessel, der nicht mehr in der Liste
        steht, liesse sich in der Runde nicht ergaenzen und stuende sonst fuer immer vorn.
        """
        if self.gemeinsam_an() and self._ist_startkonto(user_id):
            return []
        aussagen = await self._statement_service.kuratierte()
        mit_zeilen = self._repository.themen_von([a.id for a in aussagen])
        offen = [
            a
            for a in aussagen
            if not mit_zeilen.get(a.id) and a.original_author != user_id
        ]
        _nach_antworten(offen)
        if self.gemeinsam_an():
            # Schon Gewaehltes nicht noch einmal; wozu es eine Wahl gibt, zuerst, damit
            # aus einer Stimme zwei werden
            meine = self._stimmen.abgestimmt_von(user_id)
            gewaehlt = self._stimmen.mit_stimmen()
            # Von der Redaktion geleert: Dort setzt keine Wahl mehr etwas
            leer = self._stimmen.redaktionell_leer()
            offen = [a for a in offen if a.id not in meine and a.id not in leer]
            offen.sort(key=lambda a: a.id not in gewaehlt)
        return offen

    async def zum_sortieren(
        self,
        user_id: str,
        hoechstens: int = SORTIERRUNDE_VORRAT,
        ab: int = 0,
    ) -> Tuple[List[AussageZumSortieren], bool]:
        """
        Die Aussagen fuer eine Themen-Runde (``_ohne_thema``), ab der Stelle ``ab``
        hoechstens ``hoechstens``, und ob danach noch weitere kommen. ``ab`` ist die Zahl
        der in diesem Besuch uebersprungenen Aussagen: Sie stehen weiter vorn, weil
        "Passt keins" nichts speichert; die Seite schickt nur ihre Zahl, keine IDs.
        Liest nur; wer die Runde spielt, wird nirgends vermerkt.
        """
        offen = await self._ohne_thema(user_id)
        ab = max(0, ab)
        teil = offen[ab : ab + max(0, hoechstens)]
        return (
            [AussageZumSortieren(a.id, a.text, _antworten(a)) for a in teil],
            len(offen) > ab + len(teil),
        )

    async def ohne_thema_zaehlen(self, user_id: str) -> int:
        """Wie viele Aussagen eine Themen-Runde der Person anbieten koennte."""
        return len(await self._ohne_thema(user_id))

    async def in_der_runde_zuordnen(
        self, statement_id: uuid.UUID, themen: List[str]
    ) -> Tuple[List[str], bool]:
        """
        Themen aus der Themen-Runde setzen, nur wenn die Aussage noch keine hat
        (``ergaenzen``): Haben zwei Personen dieselbe Aussage gleichzeitig vor sich, gilt
        die erste Wahl, die zweite ersetzt sie nicht. Zaehlt als Zuordnung von Hand, ohne
        Person und Zeitpunkt wie jede andere. Liefert die Themen, die die Aussage jetzt
        hat, und ob es die gewaehlten sind.

        Raises:
            ThemaUngueltig: kein Thema, ein unbekanntes oder mehr als drei.
            AussageNichtGefunden: Die Aussage gibt es nicht oder nicht sichtbar.
        """
        geprueft = themen_pruefen(themen)
        if not geprueft:
            raise ThemaUngueltig("Mindestens ein Thema")
        jetzt = await self.ergaenzen(statement_id, geprueft)
        return jetzt, set(jetzt) == set(geprueft)

    async def testset(self) -> List[ThemenZuordnung]:
        """
        Alle Zuordnungen von Hand mit dem Text ihrer Aussage, als Testset fuer
        Themenvorschlaege, ohne Person und Zeitpunkt; welche Aussagen: fuers_testset.
        """
        zuordnungen = [
            (statement_id, bekannt)
            for art in VON_MENSCHEN
            for statement_id, themen in self._repository.zuordnungen(art).items()
            if (bekannt := _bekannt_und_geordnet(themen))
        ]
        aussagen = await asyncio.gather(
            *(self._aussage_oder_none(statement_id) for statement_id, _ in zuordnungen)
        )
        return [
            ThemenZuordnung(statement_id, aussage.text, bekannt, VON_HAND)
            for (statement_id, bekannt), aussage in zip(zuordnungen, aussagen)
            if aussage is not None and fuers_testset(aussage)
        ]

    async def _aussage_oder_none(
        self, statement_id: uuid.UUID
    ) -> Optional[StatementDbEntry]:
        try:
            return await self._aussage(statement_id)
        except AussageNichtGefunden:
            return None

    async def _sichtbare_aussage(self, statement_id: uuid.UUID):
        aussage = await self._aussage(statement_id)
        if aussage.status != ContentStatus.VISIBLE:
            raise AussageNichtGefunden(str(statement_id))
        return aussage

    async def _aussage(self, statement_id: uuid.UUID):
        try:
            return await self._statement_service.get(statement_id)
        except ValidationError:
            # Nicht lesbar ist kaputt, nicht abwesend (wie StatementService._aussage_laden).
            raise
        except ValueError as fehler:
            raise AussageNichtGefunden(str(statement_id)) from fehler


async def themen_beim_anlegen(
    themen_service: AussageThemenService,
    statement_id: uuid.UUID,
    gewaehlt: List[str],
    user_id: Optional[str] = None,
    als_wahl: bool = False,
) -> List[str]:
    """
    Die gewaehlten Themen fuer eine Aussage, die gerade beim Vorab-Anlegen oder beim
    Speichern eines Beitrags per Text angelegt oder gefunden wurde. Die neue bekommt
    sie; eine vorhandene nur, wenn sie noch keine hat, damit das Anlegen eine
    vorhandene Zuordnung nicht nebenbei ersetzt (AussageThemenService.ergaenzen,
    ohne Zeitfenster zwischen Pruefen und Setzen). Aendern geht ueber
    /themen/zuordnen.

    Mit "Themen gemeinsam zuordnen" ist die Wahl an einer fremden Aussage ohne Thema
    nur eine Stimme von ``user_id``, und nur, wenn sie ausdruecklich als Wahl abgeschickt
    wurde (``als_wahl``, mit Hinweis im Formular); sonst geschieht an ihr nichts. An der
    eigenen bleibt es, wie beschrieben.

    Liefert die Themen, die die Aussage jetzt hat. Scheitert das Zuordnen, bleibt
    die Aussage, wie sie ist, und das Ergebnis ist []: Wer sie angelegt hat, hat
    damit nichts verloren, was sich nicht nachtraeglich zuordnen liesse.
    """
    try:
        if gewaehlt and user_id and themen_service.gemeinsam_an() is True:
            vorhanden = themen_service.themen_von([statement_id]).get(statement_id)
            if vorhanden:
                return vorhanden
            if als_wahl:
                stimme = await themen_service.abstimmen(statement_id, user_id, gewaehlt)
                if not stimme.eigene:
                    return stimme.themen
            elif not await themen_service.ist_eigene(statement_id, user_id):
                return []
        return await themen_service.ergaenzen(statement_id, gewaehlt)
    except Exception as e:
        logger.warning(f"Themen nicht zugeordnet: {type(e).__name__}")
        return []
