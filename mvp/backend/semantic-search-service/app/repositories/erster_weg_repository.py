"""
Repository fuer den ersten Weg je Kampagnenwort und Tag (``erster_weg_je_tag``): je Wort,
UTC-Tag und erstem Schritt nur eine Zahl. Jeder Aufruf von ``zaehlen`` erhoeht sie um
eins; mehr wird nicht gespeichert (services/erster_weg_service.py).
"""

from datetime import date, datetime
from typing import List, Optional, Tuple

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import ErsterWegJeTag


class ErsterWegRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        """``db``: eine AppDatabase; ohne Angabe die globale."""
        self.db = db if db is not None else get_app_database()

    def zaehlen(self, k: str, schritt: str, tag: date) -> None:
        """Die Zahl fuer Wort, Schritt und Tag um eins erhoehen; sicher bei Gleichzeitigkeit."""
        anweisung = insert(ErsterWegJeTag).values(
            k=k, tag=tag, schritt=schritt, anzahl=1
        )
        with self.db.get_session() as session:
            session.execute(
                anweisung.on_conflict_do_update(
                    index_elements=["k", "tag", "schritt"],
                    set_={"anzahl": ErsterWegJeTag.anzahl + 1},
                )
            )

    def summen(self, von: date) -> List[Tuple[str, str, int]]:
        """(Wort, Schritt, Summe) ueber die Tage ab ``von``, nach Wort und Schritt."""
        summe = func.sum(ErsterWegJeTag.anzahl)
        with self.db.get_session() as session:
            return [
                (zeile.k, zeile.schritt, int(zeile.summe))
                for zeile in session.execute(
                    select(
                        ErsterWegJeTag.k,
                        ErsterWegJeTag.schritt,
                        summe.label("summe"),
                    )
                    .where(ErsterWegJeTag.tag >= von)
                    .group_by(ErsterWegJeTag.k, ErsterWegJeTag.schritt)
                    .order_by(ErsterWegJeTag.k, ErsterWegJeTag.schritt)
                )
            ]

    def loeschen_vor(self, grenze: datetime) -> int:
        """Zeilen von Tagen vor ``grenze`` loeschen (Loeschfrist); Zahl der Zeilen."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                delete(ErsterWegJeTag).where(ErsterWegJeTag.tag < grenze.date())
            )
            return ergebnis.rowcount or 0


_repository: Optional[ErsterWegRepository] = None


def get_erster_weg_repository() -> ErsterWegRepository:
    global _repository
    if _repository is None:
        _repository = ErsterWegRepository()
    return _repository
