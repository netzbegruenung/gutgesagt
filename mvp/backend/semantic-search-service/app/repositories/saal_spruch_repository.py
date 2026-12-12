"""
Repository fuer die Tabelle ``saal_sprueche``: je Tag hoechstens ein Saal-Spruch, in der
Oberflaeche "Aktion", mit optionalem Anlass-Titel (services/saal_spruch_service.py).
"""

from datetime import date
from typing import Dict, Optional

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import SaalSpruchZeile
from services.saal_spruch_service import Inhalt


class SaalSpruchRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        self.db = db if db is not None else get_app_database()

    def fuer_tag(self, tag: date) -> Optional[Inhalt]:
        with self.db.get_session() as session:
            zeile = session.execute(
                select(SaalSpruchZeile.text, SaalSpruchZeile.anlass_titel).where(
                    SaalSpruchZeile.datum == tag
                )
            ).one_or_none()
            return None if zeile is None else Inhalt(zeile.text, zeile.anlass_titel)

    def ab(self, tag: date) -> Dict[date, Inhalt]:
        """Alle Sprueche ab diesem Tag (eingeschlossen), nach Datum."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(
                    SaalSpruchZeile.datum,
                    SaalSpruchZeile.text,
                    SaalSpruchZeile.anlass_titel,
                )
                .where(SaalSpruchZeile.datum >= tag)
                .order_by(SaalSpruchZeile.datum)
            ).all()
            return {z.datum: Inhalt(z.text, z.anlass_titel) for z in zeilen}

    def setzen(self, tag: date, text: str, anlass_titel: Optional[str] = None) -> None:
        """Legt den Saal-Spruch eines Tages an oder ersetzt ihn, Anlass-Titel eingeschlossen
        (None: ohne Anlass, auch wenn vorher einer da war)."""
        with self.db.get_session() as session:
            einfuegen = pg_insert(SaalSpruchZeile).values(
                datum=tag, text=text, anlass_titel=anlass_titel, geaendert_am=func.now()
            )
            session.execute(
                einfuegen.on_conflict_do_update(
                    index_elements=[SaalSpruchZeile.datum],
                    set_={
                        "text": einfuegen.excluded.text,
                        "anlass_titel": einfuegen.excluded.anlass_titel,
                        "geaendert_am": einfuegen.excluded.geaendert_am,
                    },
                )
            )

    def loeschen(self, tag: date) -> None:
        """Entfernt den Saal-Spruch eines Tages; ohne Spruch passiert nichts."""
        with self.db.get_session() as session:
            session.execute(delete(SaalSpruchZeile).where(SaalSpruchZeile.datum == tag))


_repository: Optional[SaalSpruchRepository] = None


def get_saal_spruch_repository() -> SaalSpruchRepository:
    global _repository
    if _repository is None:
        _repository = SaalSpruchRepository()
    return _repository
