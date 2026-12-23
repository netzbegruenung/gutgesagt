"""
Wochenzaehler der geuebten Kontern-Haeppchen (#935, Tabelle ``haeppchen_wochen``): je
Woche und Art nur eine Zahl. Keine Kennung, kein Tipp, keine Richtigkeit, keine Adresse.
"""

from datetime import date, datetime
from typing import Dict, Optional

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import HaeppchenTag, HaeppchenWoche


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

    def zaehlen_tag(self, tag: date, art: str) -> None:
        """Dasselbe je Tag (Schalter mehr_auswertung)."""
        anweisung = insert(HaeppchenTag).values(tag=tag, art=art, geuebt=1)
        with self.db.get_session() as session:
            session.execute(
                anweisung.on_conflict_do_update(
                    index_elements=["tag", "art"],
                    set_={"geuebt": HaeppchenTag.geuebt + 1},
                )
            )

    def tage(self, von: date) -> Dict[date, int]:
        """Summe ueber alle Arten je Tag ab ``von``; nur Tage mit Zahl."""
        with self.db.get_session() as session:
            return {
                zeile.tag: int(zeile.summe)
                for zeile in session.execute(
                    select(
                        HaeppchenTag.tag, func.sum(HaeppchenTag.geuebt).label("summe")
                    )
                    .where(HaeppchenTag.tag >= von)
                    .group_by(HaeppchenTag.tag)
                )
            }

    def tage_loeschen_vor(self, grenze: datetime) -> int:
        """Tageszeilen vor ``grenze`` loeschen (Loeschfrist); Zahl der Zeilen."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                delete(HaeppchenTag).where(HaeppchenTag.tag < grenze.date())
            )
            return ergebnis.rowcount or 0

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
