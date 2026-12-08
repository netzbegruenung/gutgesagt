"""
Wochenzaehler der geuebten Kontern-Haeppchen (#935, Tabelle ``haeppchen_wochen``): je
Woche und Art nur eine Zahl. Keine Kennung, kein Tipp, keine Richtigkeit, keine Adresse.
"""

from datetime import date
from typing import Dict, Optional

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import HaeppchenWoche


class HaeppchenZaehlerRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        """``db``: eine AppDatabase; ohne Angabe die globale."""
        self.db = db if db is not None else get_app_database()

    def zaehlen(self, woche: date, art: str) -> None:
        """Die Zahl fuer Woche und Art um eins erhoehen; sicher bei Gleichzeitigkeit."""
        anweisung = insert(HaeppchenWoche).values(woche=woche, art=art, geuebt=1)
        with self.db.get_session() as session:
            session.execute(
                anweisung.on_conflict_do_update(
                    index_elements=["woche", "art"],
                    set_={"geuebt": HaeppchenWoche.geuebt + 1},
                )
            )

    def wochen(self, von: date, bis: date) -> Dict[date, int]:
        """Summe ueber alle Arten je Woche von ``von`` bis ``bis``; nur Wochen mit Zahl."""
        with self.db.get_session() as session:
            return {
                zeile.woche: int(zeile.summe)
                for zeile in session.execute(
                    select(
                        HaeppchenWoche.woche,
                        func.sum(HaeppchenWoche.geuebt).label("summe"),
                    )
                    .where(HaeppchenWoche.woche >= von, HaeppchenWoche.woche <= bis)
                    .group_by(HaeppchenWoche.woche)
                )
            }


_repository: Optional[HaeppchenZaehlerRepository] = None


def get_haeppchen_zaehler_repository() -> HaeppchenZaehlerRepository:
    global _repository
    if _repository is None:
        _repository = HaeppchenZaehlerRepository()
    return _repository
