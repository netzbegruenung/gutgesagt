"""
Repository fuer die Tabelle ``blockierungen`` (GLOSSARY.md "Blockieren", Schalter
``blockieren``): wer wen blockiert. Die blockierte Person erfaehrt davon nichts.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import FrozenSet, List, Optional

from sqlalchemy import delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import BlockierungZeile


@dataclass(frozen=True)
class Blockierung:
    id: uuid.UUID
    user_id: str
    blockiert: str
    angelegt_am: datetime


def _aus(zeile: BlockierungZeile) -> Blockierung:
    return Blockierung(zeile.id, zeile.user_id, zeile.blockiert, zeile.angelegt_am)


class BlockierungRepository:
    def __init__(self, db: AppDatabase):
        self._db = db

    def blockieren(self, user_id: str, blockiert: str) -> Blockierung:
        """Legt die Blockierung an; ein zweites Mal legt keine zweite an."""
        with self._db.get_session() as s:
            s.execute(
                insert(BlockierungZeile)
                .values(
                    id=uuid.uuid4(),
                    user_id=user_id,
                    blockiert=blockiert,
                    angelegt_am=datetime.now(timezone.utc),
                )
                .on_conflict_do_nothing(index_elements=["user_id", "blockiert"])
            )
            zeile = s.execute(
                select(BlockierungZeile).where(
                    BlockierungZeile.user_id == user_id,
                    BlockierungZeile.blockiert == blockiert,
                )
            ).scalar_one()
            return _aus(zeile)

    def liste(self, user_id: str) -> List[Blockierung]:
        """Wen die Person blockiert, die juengste zuerst."""
        with self._db.get_session() as s:
            zeilen = s.execute(
                select(BlockierungZeile)
                .where(BlockierungZeile.user_id == user_id)
                .order_by(BlockierungZeile.angelegt_am.desc())
            ).scalars()
            return [_aus(z) for z in zeilen]

    def kennungen(self, user_id: str) -> FrozenSet[str]:
        """Die Kennungen, deren Mitwirkung die Person nicht mehr sieht."""
        with self._db.get_session() as s:
            return frozenset(
                s.execute(
                    select(BlockierungZeile.blockiert).where(
                        BlockierungZeile.user_id == user_id
                    )
                ).scalars()
            )

    def in_beide_richtungen(self, user_id: str) -> FrozenSet[str]:
        """
        Wen die Person blockiert und wer sie blockiert: Beide erscheinen einander weder
        in der Rangliste im Team noch bei Herausforderungen
        (services/miteinander_service.py). Nur dafuer; wer die Person blockiert,
        erfaehrt sie nie.
        """
        with self._db.get_session() as s:
            zeilen = s.execute(
                select(BlockierungZeile.user_id, BlockierungZeile.blockiert).where(
                    or_(
                        BlockierungZeile.user_id == user_id,
                        BlockierungZeile.blockiert == user_id,
                    )
                )
            ).all()
            return frozenset(k for zeile in zeilen for k in zeile if k != user_id)

    def aufheben(self, user_id: str, blockierung_id: uuid.UUID) -> bool:
        """Nur eigene; False, wenn es sie (fuer diese Person) nicht gibt."""
        with self._db.get_session() as s:
            return (
                s.execute(
                    delete(BlockierungZeile).where(
                        BlockierungZeile.id == blockierung_id,
                        BlockierungZeile.user_id == user_id,
                    )
                ).rowcount
                > 0
            )

    def gibt_eintraege(self) -> bool:
        """Ob es irgendeine Blockierung gibt (fuer den Absatz der Datenschutzerklaerung)."""
        with self._db.get_session() as s:
            return bool(s.execute(select(BlockierungZeile.id).limit(1)).first())

    def anzahl(self) -> int:
        """Alle Blockierungen aller Personen (Wartung: blockierungen_leeren)."""
        with self._db.get_session() as s:
            return s.execute(
                select(func.count()).select_from(BlockierungZeile)
            ).scalar_one()

    def alle_loeschen(self) -> int:
        """Alle Blockierungen loeschen (Schalter laenger als drei Monate aus, LOESCHKONZEPT)."""
        with self._db.get_session() as s:
            return s.execute(delete(BlockierungZeile)).rowcount


_repository: Optional[BlockierungRepository] = None


def get_blockierung_repository() -> BlockierungRepository:
    global _repository
    if _repository is None:
        _repository = BlockierungRepository(get_app_database())
    return _repository
