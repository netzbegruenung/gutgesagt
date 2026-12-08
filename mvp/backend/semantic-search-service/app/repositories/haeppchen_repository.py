"""
Repository fuer die Tabelle ``haeppchen``: je Woche und Art hoechstens ein
Kontern-Haeppchen (services/haeppchen_service.py).
"""

from datetime import date
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import HaeppchenZeile


class HaeppchenRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        self.db = db if db is not None else get_app_database()

    def fuer_woche(self, woche: date) -> Dict[str, Dict[str, Any]]:
        """Art -> Inhalt der Woche."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(HaeppchenZeile.art, HaeppchenZeile.inhalt).where(
                    HaeppchenZeile.woche == woche
                )
            ).all()
            return {zeile.art: zeile.inhalt for zeile in zeilen}

    def ab(self, woche: date) -> List[Tuple[date, str, Dict[str, Any]]]:
        """Alle Haeppchen ab dieser Woche (eingeschlossen), nach Woche."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(HaeppchenZeile.woche, HaeppchenZeile.art, HaeppchenZeile.inhalt)
                .where(HaeppchenZeile.woche >= woche)
                .order_by(HaeppchenZeile.woche)
            ).all()
            return [(z.woche, z.art, z.inhalt) for z in zeilen]

    def inhalte_bis(self, woche: date) -> List[Dict[str, Any]]:
        """Die Inhalte aller Wochen bis einschliesslich dieser (wenige Zeilen je Jahr)."""
        with self.db.get_session() as session:
            return list(
                session.execute(
                    select(HaeppchenZeile.inhalt).where(HaeppchenZeile.woche <= woche)
                ).scalars()
            )

    def setzen(self, woche: date, art: str, inhalt: Dict[str, Any]) -> None:
        """Legt das Haeppchen fuer Woche und Art an oder ersetzt es."""
        with self.db.get_session() as session:
            einfuegen = pg_insert(HaeppchenZeile).values(
                woche=woche, art=art, inhalt=inhalt, geaendert_am=func.now()
            )
            session.execute(
                einfuegen.on_conflict_do_update(
                    index_elements=[HaeppchenZeile.woche, HaeppchenZeile.art],
                    set_={
                        "inhalt": einfuegen.excluded.inhalt,
                        "geaendert_am": einfuegen.excluded.geaendert_am,
                    },
                )
            )

    def loeschen(self, woche: date, art: str) -> None:
        """Entfernt das Haeppchen; ohne Haeppchen passiert nichts."""
        with self.db.get_session() as session:
            session.execute(
                delete(HaeppchenZeile).where(
                    HaeppchenZeile.woche == woche, HaeppchenZeile.art == art
                )
            )


_repository: Optional[HaeppchenRepository] = None


def get_haeppchen_repository() -> HaeppchenRepository:
    global _repository
    if _repository is None:
        _repository = HaeppchenRepository()
    return _repository
