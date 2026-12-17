"""
Repository fuer ``fund_aussagen``: Aussagen aus dem Weg Antworten an einem Braunbrocken
(Fundstueck-Woche, Jura 17.12.2026). Was hier steht, nutzt
``services/fund_aussagen_service.py``: faellige anlegen (nach der Wartezeit des
Satz-Feeds) und die Loeschfrist (ohne Antwort 365 Tage nach dem Anlegen).
"""

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import List, Optional, Sequence, Tuple

from sqlalchemy import delete, select, update

from domain.models.einwurf import EinwurfArt, EinwurfStatus
from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import Einwurf, FundAussage


@dataclass(frozen=True)
class WartendeAussage:
    id: uuid.UUID
    user_id: Optional[str]
    text: str
    themen: Tuple[str, ...]
    # False, wenn es den Braunbrocken nicht mehr gibt, er verworfen oder kein
    # Braunbrocken mehr ist: Dann erscheint die Aussage nicht.
    erscheint: bool


class FundAussagenRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        self.db = db if db is not None else get_app_database()

    def faellige(self, grenze: datetime) -> List[WartendeAussage]:
        """Wartende Aussagen, die vor ``grenze`` vorgemerkt wurden, aelteste zuerst."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(
                    FundAussage.id,
                    FundAussage.user_id,
                    FundAussage.text,
                    FundAussage.themen,
                    Einwurf.art,
                    Einwurf.status,
                )
                .outerjoin(Einwurf, Einwurf.id == FundAussage.raw_input_id)
                .where(
                    FundAussage.aussage_id.is_(None),
                    FundAussage.angelegt_am <= grenze,
                )
                .order_by(FundAussage.angelegt_am)
            ).all()
        return [
            WartendeAussage(
                id=z.id,
                user_id=z.user_id,
                text=z.text,
                themen=tuple(z.themen or ()),
                erscheint=(
                    z.user_id is not None
                    and z.art == EinwurfArt.BRAUN.value
                    and z.status != EinwurfStatus.DISCARDED.value
                ),
            )
            for z in zeilen
        ]

    def erschienen(self, id: uuid.UUID, aussage_id: uuid.UUID, neu: bool) -> bool:
        """
        Die Aussage ist angelegt (``neu``) oder mit einer vorhandenen verknuepft. False,
        wenn die Zeile inzwischen weg ist (Konto geloescht oder Loeschauftrag waehrend des
        Anlegens): Dann darf die Aussage nicht bleiben.
        """
        with self.db.get_session() as session:
            n = session.execute(
                update(FundAussage)
                .where(FundAussage.id == id, FundAussage.aussage_id.is_(None))
                .values(
                    aussage_id=aussage_id,
                    neu=neu,
                    erschienen_am=datetime.now(timezone.utc),
                )
            ).rowcount
            session.commit()
            return n > 0

    def entfernen(self, ids: Sequence[uuid.UUID]) -> int:
        """Zeilen loeschen (nicht erschienen, oder ihre Frist ist abgelaufen)."""
        if not ids:
            return 0
        with self.db.get_session() as session:
            n = session.execute(
                delete(FundAussage).where(FundAussage.id.in_(list(ids)))
            ).rowcount
            session.commit()
            return n

    def beantwortet_behalten(self, ids: Sequence[uuid.UUID]) -> int:
        """
        Die Frist ist um, die Aussage hat eine Antwort: Die Zeile bleibt fuer die Punkte
        der Person, nur mit Kennung, Zeitpunkt und Aussage-ID (Jura 18.12.2026, S7).
        """
        if not ids:
            return 0
        with self.db.get_session() as session:
            n = session.execute(
                update(FundAussage)
                .where(FundAussage.id.in_(list(ids)))
                .values(beantwortet=True, text=None, themen=None, raw_input_id=None)
            ).rowcount
            session.commit()
            return n

    def kennung_leeren(self, id: uuid.UUID) -> None:
        """Eine erschienene Zeile ohne Kennung: Die Person hat keine Punkte (A4)."""
        with self.db.get_session() as session:
            session.execute(
                update(FundAussage).where(FundAussage.id == id).values(user_id=None)
            )
            session.commit()

    def punkte_vergessen(self, user_id: str) -> int:
        """
        Widerruf der Punkte (Spielgefuehl "Aus", Jura 18.12.2026, A4): An erschienenen
        Aussagen haelt die Kennung nur noch die Punkte fest; sie geht. Wartende behalten
        sie, die Person ist dort Autorin der Aussage, die noch erscheint.
        """
        with self.db.get_session() as session:
            n = session.execute(
                update(FundAussage)
                .where(
                    FundAussage.user_id == user_id,
                    FundAussage.aussage_id.isnot(None),
                )
                .values(user_id=None)
            ).rowcount
            session.commit()
            return n

    def frist_abgelaufen(
        self, grenze: datetime
    ) -> List[Tuple[uuid.UUID, uuid.UUID, bool]]:
        """
        Erschienene Aussagen, vor ``grenze`` vorgemerkt: (Zeile, Aussage, neu). Nur neu
        angelegte darf die Frist loeschen; eine vorhandene war schon vorher da.
        """
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(FundAussage.id, FundAussage.aussage_id, FundAussage.neu).where(
                    FundAussage.aussage_id.isnot(None),
                    FundAussage.beantwortet.is_(False),
                    FundAussage.angelegt_am < grenze,
                )
            ).all()
        return [(z.id, z.aussage_id, bool(z.neu)) for z in zeilen]


_repository: Optional[FundAussagenRepository] = None


def get_fund_aussagen_repository() -> FundAussagenRepository:
    global _repository
    if _repository is None:
        _repository = FundAussagenRepository()
    return _repository
