"""
Repository fuer die Tabelle ``uebung_wuensche`` (GLOSSARY.md "Das will ich", Schalter
``uebung_wunsch``): wer selbst Uebungen vorschlagen moechte, eine Stimme je Konto.
"""

from datetime import date
from typing import Optional

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import UebungWunschZeile


class UebungWunschRepository:
    def __init__(self, db: AppDatabase):
        self._db = db

    def setzen(self, user_id: str) -> None:
        """Ein zweites Mal legt keine zweite Stimme an und behaelt den ersten Tag."""
        with self._db.get_session() as s:
            s.execute(
                insert(UebungWunschZeile)
                .values(user_id=user_id, angelegt_am=date.today())
                .on_conflict_do_nothing(index_elements=["user_id"])
            )

    def zuruecknehmen(self, user_id: str) -> None:
        with self._db.get_session() as s:
            s.execute(
                delete(UebungWunschZeile).where(UebungWunschZeile.user_id == user_id)
            )

    def alle_loeschen(self) -> int:
        """Alle Stimmen (der Zweck ist erledigt, sobald es das Einreichen gibt); ihre Zahl."""
        with self._db.get_session() as s:
            return s.execute(delete(UebungWunschZeile)).rowcount

    def hat(self, user_id: str) -> bool:
        with self._db.get_session() as s:
            return (
                s.execute(
                    select(UebungWunschZeile.user_id).where(
                        UebungWunschZeile.user_id == user_id
                    )
                ).first()
                is not None
            )

    def anzahl(self) -> int:
        with self._db.get_session() as s:
            return s.execute(
                select(func.count()).select_from(UebungWunschZeile)
            ).scalar_one()


_repository: Optional[UebungWunschRepository] = None


def get_uebung_wunsch_repository() -> UebungWunschRepository:
    global _repository
    if _repository is None:
        _repository = UebungWunschRepository(get_app_database())
    return _repository
