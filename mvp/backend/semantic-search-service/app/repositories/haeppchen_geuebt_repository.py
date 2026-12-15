"""
Repository fuer die Tabelle ``haeppchen_geuebt``: geuebte Kontern-Haeppchen einer Person,
nur Woche und Art (services/haeppchen_punkte_service.py).
"""

from datetime import date, datetime
from typing import List, Optional, Tuple

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import HaeppchenGeuebtZeile


class HaeppchenGeuebtRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        self.db = db if db is not None else get_app_database()

    def eintragen(self, user_id: str, woche: date, art: str, punkte: int) -> bool:
        """Traegt ein; True, wenn es fuer Woche und Art die erste Zeile ist (die zaehlt)."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                pg_insert(HaeppchenGeuebtZeile)
                .values(user_id=user_id, woche=woche, art=art, punkte=punkte)
                .on_conflict_do_nothing(
                    index_elements=[
                        HaeppchenGeuebtZeile.user_id,
                        HaeppchenGeuebtZeile.woche,
                        HaeppchenGeuebtZeile.art,
                    ]
                )
            )
            return bool(ergebnis.rowcount)

    def von(self, user_id: str) -> List[Tuple[date, str, int]]:
        """(Woche, Art, Punkte) aller geuebten Haeppchen der Person (hoechstens drei je Woche)."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(
                    HaeppchenGeuebtZeile.woche,
                    HaeppchenGeuebtZeile.art,
                    HaeppchenGeuebtZeile.punkte,
                ).where(HaeppchenGeuebtZeile.user_id == user_id)
            ).all()
            return [(z.woche, z.art, int(z.punkte)) for z in zeilen]

    def loeschen_fuer(self, user_id: str) -> int:
        """Alle Zeilen der Person (Spielgefuehl "Aus")."""
        with self.db.get_session() as session:
            return session.execute(
                delete(HaeppchenGeuebtZeile).where(
                    HaeppchenGeuebtZeile.user_id == user_id
                )
            ).rowcount

    def loeschen_vor(self, grenze: datetime) -> int:
        """Loeschfrist: alle Wochen, deren Montag vor dem Tag von ``grenze`` liegt."""
        tag = grenze.date() if isinstance(grenze, datetime) else grenze
        with self.db.get_session() as session:
            return session.execute(
                delete(HaeppchenGeuebtZeile).where(HaeppchenGeuebtZeile.woche < tag)
            ).rowcount


_repository: Optional[HaeppchenGeuebtRepository] = None


def get_haeppchen_geuebt_repository() -> HaeppchenGeuebtRepository:
    global _repository
    if _repository is None:
        _repository = HaeppchenGeuebtRepository()
    return _repository
