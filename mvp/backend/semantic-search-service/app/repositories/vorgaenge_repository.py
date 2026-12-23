"""
Repository der Vorgangszaehler (``vorgaenge_je_tag``): je UTC-Tag, Vorgang und Stufe nur
eine Zahl (services/vorgaenge_service.py).
"""

from datetime import date, datetime
from typing import List, Optional, Tuple

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import VorgangJeTag


class VorgaengeRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        # Erst beim ersten Zugriff, wie das DashboardRepository.
        self._db = db

    @property
    def db(self) -> AppDatabase:
        if self._db is None:
            self._db = get_app_database()
        return self._db

    def zaehlen(self, tag: date, vorgang: str, stufe: str) -> None:
        """Die Zahl um eins erhoehen; sicher bei Gleichzeitigkeit."""
        anweisung = insert(VorgangJeTag).values(
            tag=tag, vorgang=vorgang, stufe=stufe, anzahl=1
        )
        with self.db.get_session() as session:
            session.execute(
                anweisung.on_conflict_do_update(
                    index_elements=["tag", "vorgang", "stufe"],
                    set_={"anzahl": VorgangJeTag.anzahl + 1},
                )
            )

    def ab(self, von: date) -> List[Tuple[date, str, str, int]]:
        """(Tag, Vorgang, Stufe, Zahl) aller Tage ab ``von``."""
        with self.db.get_session() as session:
            return [
                (z.tag, z.vorgang, z.stufe, z.anzahl)
                for z in session.execute(
                    select(
                        VorgangJeTag.tag,
                        VorgangJeTag.vorgang,
                        VorgangJeTag.stufe,
                        VorgangJeTag.anzahl,
                    ).where(VorgangJeTag.tag >= von)
                )
            ]

    def loeschen_vor(self, grenze: datetime) -> int:
        """Zeilen von Tagen vor ``grenze`` loeschen (Loeschfrist); Zahl der Zeilen."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                delete(VorgangJeTag).where(VorgangJeTag.tag < grenze.date())
            )
            return ergebnis.rowcount or 0


_repository: Optional[VorgaengeRepository] = None


def get_vorgaenge_repository() -> VorgaengeRepository:
    global _repository
    if _repository is None:
        _repository = VorgaengeRepository()
    return _repository
