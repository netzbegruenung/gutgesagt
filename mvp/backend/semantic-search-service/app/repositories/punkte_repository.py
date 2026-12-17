"""
Abfragen fuer die Punkte (#352) und die Meilensteine (#351): Zustimmung anderer zu
Beitraegen, eigene Stimmen und ausformulierte Einwuerfe. Was daraus wird, steht in
services/punkte_service.py und services/meilensteine_service.py.
"""

import uuid
from datetime import date, datetime, time, timedelta
from typing import Dict, List, Optional, Set, Tuple

from sqlalchemy import bindparam, func, select, text

from infrastructure.database.connection import AppDatabase, get_app_database
from domain.models.einwurf import EinwurfArt, EinwurfStatus
from infrastructure.database.models import (
    AusformuliertIn,
    Einwurf,
    FundAussage,
    Sperre,
)
from repositories.vote_repository import OHNE_AUSGENOMMENE, ohne_ausgenommene


class PunkteRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        """``db``: eine AppDatabase; ohne Angabe die globale."""
        self.db = db if db is not None else get_app_database()

    def zustimmungen(
        self,
        content_ids: List[uuid.UUID],
        ausgenommen: Set[str],
        zeitraum: Optional[Tuple[date, date]] = None,
    ) -> int:
        """
        Zustimmungen zu diesen Beitraegen, ohne Stimmen der ausgenommenen Kennungen.
        Mit ``zeitraum`` (erster und letzter UTC-Tag) nur Stimmen, die an diesen Tagen
        zuletzt gesetzt wurden (``created`` in UTC ohne Zeitzone, vote_repository.py).
        """
        if not content_ids:
            return 0
        sql = (
            "SELECT count(*) FROM votes WHERE vote_type = 'like'"
            f" AND content_id IN :ids AND {OHNE_AUSGENOMMENE}"
        )
        grenzen: Dict = {}
        if zeitraum is not None:
            sql += " AND created >= :von AND created < :bis"
            grenzen = {
                "von": datetime.combine(zeitraum[0], time.min),
                "bis": datetime.combine(zeitraum[1] + timedelta(days=1), time.min),
            }
        # votes legt vote_repository.py per Hand an; content_id ist dort UUID.
        abfrage, werte = ohne_ausgenommene(
            sql,
            ausgenommen,
            ids=[str(i) for i in content_ids],
            **grenzen,
        )
        abfrage = abfrage.bindparams(bindparam("ids", expanding=True))
        with self.db.get_session() as session:
            return session.execute(abfrage, werte).scalar_one()

    def bewertungen_je_tag(
        self, user_id: str, ohne_beitraege: List[uuid.UUID]
    ) -> Dict[date, int]:
        """
        Die eigenen Stimmen der Person, gezaehlt je UTC-Tag ihrer letzten Aenderung
        (``created`` setzt vote_repository.upsert_vote bei jeder Aenderung neu, in UTC;
        dieselbe Stimme noch einmal laesst ihn stehen).
        Stimmen zu ``ohne_beitraege`` (den eigenen sichtbaren Beitraegen) zaehlen nicht.
        Eine zurueckgenommene Stimme hat keine Zeile mehr und faellt damit weg.
        """
        sql = (
            "SELECT date(created) AS tag, count(*) AS anzahl FROM votes"
            " WHERE user_id = :user_id"
        )
        werte: Dict = {"user_id": user_id}
        if ohne_beitraege:
            sql += " AND NOT (content_id IN :ohne)"
            werte["ohne"] = [str(i) for i in ohne_beitraege]
        abfrage = text(sql + " GROUP BY date(created)")
        if ohne_beitraege:
            abfrage = abfrage.bindparams(bindparam("ohne", expanding=True))
        with self.db.get_session() as session:
            return {
                zeile.tag: zeile.anzahl for zeile in session.execute(abfrage, werte)
            }

    def einwuerfe_ausformuliert_je_tag(
        self, user_id: str, bis: datetime
    ) -> Dict[date, int]:
        """
        Die Einwuerfe der Person, die in einem sichtbaren Beitrag ausformuliert sind,
        gezaehlt je UTC-Tag ihrer ersten Verknuepfung, die spaetestens ``bis``
        entstand (services/punkte_service.py fragt bis jetzt: keine Wartezeit mehr
        seit dem 28.11.2026).

        Eine Verknuepfung mit einem gesperrten Beitrag zaehlt nicht; ein entfernter
        Beitrag nimmt seine Verknuepfung mit (ModerationService.delete_content).
        Ob ein verknuepfter Beitrag vom Autor geloescht ist, steht nur in Qdrant;
        bis zu seiner endgueltigen Entfernung zaehlt er hier mit.
        """
        gesperrt = (
            select(Sperre.content_id)
            .where(
                Sperre.content_id == AusformuliertIn.content_id,
                Sperre.aufgehoben_am.is_(None),
            )
            .exists()
        )
        erste = (
            select(
                func.min(AusformuliertIn.created_at)
                .op("AT TIME ZONE")("UTC")
                .label("am")
            )
            .join(Einwurf, Einwurf.id == AusformuliertIn.raw_input_id)
            .where(Einwurf.submitted_by == user_id, ~gesperrt)
            .group_by(AusformuliertIn.raw_input_id)
            .having(func.min(AusformuliertIn.created_at) <= bis)
            .subquery()
        )
        tag = func.date(erste.c.am)
        abfrage = select(tag, func.count()).group_by(tag)
        with self.db.get_session() as session:
            return {t: n for t, n in session.execute(abfrage)}

    def braunbrocken_je_tag(self, user_id: str) -> Dict[date, int]:
        """
        Fundstueck-Woche (Jura 17.12.2026, Entscheidung "A Ablegen + Aussage"): abgelegte
        Braunbrocken der Person (ohne verworfene) und Aussagen, die sie aus einem
        Braunbrocken neu angelegt hat (Weg Antworten, erst wenn sie erschienen ist), je
        UTC-Tag. Kein Punkt je Weg: Wege werden nicht je Person gespeichert. Geloeschte
        Einwuerfe nehmen ihre Punkte fuers Ablegen mit, die Loeschfrist der Aussage die
        fuer die Aussage.
        """
        abgelegt = func.date(Einwurf.created_at.op("AT TIME ZONE")("UTC"))
        angelegt = func.date(FundAussage.angelegt_am.op("AT TIME ZONE")("UTC"))
        ergebnis: Dict[date, int] = {}
        with self.db.get_session() as session:
            for tag, anzahl in session.execute(
                select(abgelegt, func.count())
                .where(
                    Einwurf.submitted_by == user_id,
                    Einwurf.art == EinwurfArt.BRAUN.value,
                    Einwurf.status != EinwurfStatus.DISCARDED.value,
                )
                .group_by(abgelegt)
            ):
                ergebnis[tag] = ergebnis.get(tag, 0) + anzahl
            for tag, anzahl in session.execute(
                select(angelegt, func.count())
                .where(
                    FundAussage.user_id == user_id,
                    FundAussage.aussage_id.isnot(None),
                    FundAussage.neu.is_(True),
                )
                .group_by(angelegt)
            ):
                ergebnis[tag] = ergebnis.get(tag, 0) + anzahl
        return ergebnis

    def einwuerfe_ausformuliert_von(self, user_id: str, ausgenommen: Set[str]) -> int:
        """
        Wie viele Einwuerfe anderer die Person als Ausformulierer mit einem nicht
        gesperrten Beitrag verknuepft hat, je Einwurf einmal (Meilensteine, #351).
        Eigene Einwuerfe und die der ausgenommenen Kennungen (Startkonten) zaehlen
        nicht: Sonst liesse sich der Meilenstein mit selbst eingeworfenen Einwuerfen
        und einer Verknuepfung mit irgendeinem vorhandenen Beitrag erklicken.
        """
        bedingungen = [
            AusformuliertIn.created_by == user_id,
            Einwurf.submitted_by != user_id,
            ~self._gesperrt(),
        ]
        if ausgenommen:
            bedingungen.append(Einwurf.submitted_by.notin_(sorted(ausgenommen)))
        abfrage = (
            select(func.count(func.distinct(AusformuliertIn.raw_input_id)))
            .join(Einwurf, Einwurf.id == AusformuliertIn.raw_input_id)
            .where(*bedingungen)
        )
        with self.db.get_session() as session:
            return session.execute(abfrage).scalar_one()

    def eigene_einwuerfe_von_anderen_ausformuliert(
        self, user_id: str, ausgenommen: Set[str]
    ) -> int:
        """
        Wie viele Einwuerfe der Person jemand anderes mit einem nicht gesperrten
        Beitrag verknuepft hat (Meilensteine, #351). Verknuepfungen der Person selbst
        und der ausgenommenen Kennungen (Startkonten) zaehlen nicht.
        """
        bedingungen = [
            Einwurf.submitted_by == user_id,
            AusformuliertIn.created_by != user_id,
            ~self._gesperrt(),
        ]
        if ausgenommen:
            bedingungen.append(AusformuliertIn.created_by.notin_(sorted(ausgenommen)))
        abfrage = (
            select(func.count(func.distinct(AusformuliertIn.raw_input_id)))
            .join(Einwurf, Einwurf.id == AusformuliertIn.raw_input_id)
            .where(*bedingungen)
        )
        with self.db.get_session() as session:
            return session.execute(abfrage).scalar_one()

    def eigene_einwuerfe(self, user_id: str) -> int:
        """
        Wie viele Einwuerfe die Person eingeworfen hat, ohne verworfene (Wegmarke
        "Erstes Fundstueck", #351). Ein geloeschter Einwurf faellt mit seiner Zeile weg.
        """
        abfrage = select(func.count()).where(
            Einwurf.submitted_by == user_id,
            Einwurf.status != EinwurfStatus.DISCARDED.value,
        )
        with self.db.get_session() as session:
            return session.execute(abfrage).scalar_one()

    @staticmethod
    def _gesperrt():
        """Der verknuepfte Beitrag hat eine Sperre, die nicht aufgehoben ist."""
        return (
            select(Sperre.content_id)
            .where(
                Sperre.content_id == AusformuliertIn.content_id,
                Sperre.aufgehoben_am.is_(None),
            )
            .exists()
        )


_repository: Optional[PunkteRepository] = None


def get_punkte_repository() -> PunkteRepository:
    global _repository
    if _repository is None:
        _repository = PunkteRepository()
    return _repository
