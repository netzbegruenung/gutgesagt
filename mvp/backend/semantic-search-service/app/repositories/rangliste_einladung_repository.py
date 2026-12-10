"""
Repository fuer die Tabelle ``rangliste_einladung``: ob die Einladungskarte zur Rangliste
einer Person schon gezeigt wurde (Schalter ``rangliste_einladung_karte``, 10.12.2026).
"""

from typing import Optional

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import RanglisteEinladungZeile


class RanglisteEinladungRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        self.db = db if db is not None else get_app_database()

    def schon_gezeigt(self, user_id: str) -> bool:
        """
        Ob die Karte der Person schon einmal gezeigt wurde, in irgendeiner Saison: Heute
        kommt sie nur einmal (Sebastian 10.12.2026).
        """
        with self.db.get_session() as session:
            return (
                session.execute(
                    select(RanglisteEinladungZeile.user_id)
                    .where(RanglisteEinladungZeile.user_id == user_id)
                    .limit(1)
                ).first()
                is not None
            )

    def merken(self, user_id: str, saison: str) -> bool:
        """Vermerkt die Karte als gezeigt; True, wenn es fuer die Saison neu ist."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                pg_insert(RanglisteEinladungZeile)
                .values(user_id=user_id, saison=saison)
                .on_conflict_do_nothing(
                    index_elements=[
                        RanglisteEinladungZeile.user_id,
                        RanglisteEinladungZeile.saison,
                    ]
                )
            )
            return bool(ergebnis.rowcount)


_repository: Optional[RanglisteEinladungRepository] = None


def get_rangliste_einladung_repository() -> RanglisteEinladungRepository:
    global _repository
    if _repository is None:
        _repository = RanglisteEinladungRepository()
    return _repository


def rangliste_einladung_repository_setzen(
    repository: Optional[RanglisteEinladungRepository],
) -> None:
    """Fuer Tests: ein eigenes Repository einsetzen (None setzt zurueck)."""
    global _repository
    _repository = repository
