"""
Repository fuer Seitenaufrufe je Seite und Tag (#761, services/aufrufe_service.py).

``aufrufe_seiten``: je UTC-Tag und Seite die Zahl der Aufrufe, ohne Pseudonym, ohne
Adresse und ohne Kennung (Jura 09.12.2026: kein Besucher-Hash).
"""

from dataclasses import dataclass
from datetime import date, datetime
from typing import List, Optional

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import AufrufSeiteZeile


@dataclass(frozen=True)
class AufrufTag:
    tag: date
    aufrufe: int


class AufrufeRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        """``db``: eine AppDatabase; ohne Angabe die globale."""
        self.db = db if db is not None else get_app_database()

    def zaehlen(self, tag: date, seite: str) -> None:
        """Einen Aufruf zaehlen: neue Zeile oder eins mehr."""
        with self.db.get_session() as session:
            einfuegen = pg_insert(AufrufSeiteZeile).values(
                tag=tag, seite=seite, aufrufe=1
            )
            session.execute(
                einfuegen.on_conflict_do_update(
                    index_elements=[AufrufSeiteZeile.tag, AufrufSeiteZeile.seite],
                    set_={"aufrufe": AufrufSeiteZeile.aufrufe + 1},
                )
            )

    def heute(self, tag: date) -> AufrufTag:
        """Der laufende Tag bisher, ueber alle Seiten."""
        with self.db.get_session() as session:
            aufrufe = session.execute(
                select(func.coalesce(func.sum(AufrufSeiteZeile.aufrufe), 0)).where(
                    AufrufSeiteZeile.tag == tag
                )
            ).scalar_one()
            return AufrufTag(tag=tag, aufrufe=int(aufrufe))

    def tage(self, ab: date, vor: date) -> List[AufrufTag]:
        """Die Tage von ``ab`` bis vor ``vor`` ueber alle Seiten, neueste zuerst."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(AufrufSeiteZeile.tag, func.sum(AufrufSeiteZeile.aufrufe))
                .where(AufrufSeiteZeile.tag >= ab, AufrufSeiteZeile.tag < vor)
                .group_by(AufrufSeiteZeile.tag)
                .order_by(AufrufSeiteZeile.tag.desc())
            ).all()
            return [AufrufTag(tag=t, aufrufe=int(n)) for t, n in zeilen]

    def loeschen_vor(self, grenze: datetime) -> int:
        """Zeilen von Tagen vor ``grenze`` loeschen (Loeschfrist); Zahl der Zeilen."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                delete(AufrufSeiteZeile).where(AufrufSeiteZeile.tag < grenze.date())
            )
            return ergebnis.rowcount or 0


_repository: Optional[AufrufeRepository] = None


def get_aufrufe_repository() -> AufrufeRepository:
    """Die globale Instanz holen oder anlegen."""
    global _repository
    if _repository is None:
        _repository = AufrufeRepository()
    return _repository
