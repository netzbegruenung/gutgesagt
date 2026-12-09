"""
Repository fuer die Tabelle ``loeschantraege``: Konto loeschen in der App
(GLOSSARY.md "Loeschantrag", docs/LOESCHKONZEPT.md "Konto loeschen in der App").

Die Person beantragt; ein Admin fuehrt binnen FRIST_TAGE den Ablauf des
Loeschkonzepts von Hand aus und vermerkt danach "Erledigt". Das loescht die Zeile:
Ein Nachweis mit der Kennung bliebe sonst von der geloeschten Person stehen.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import List, Optional

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import LoeschantragZeile

# Bis wann die Loeschung ausgefuehrt ist: ein Monat (Art. 12 Abs. 3 DSGVO), als
# feste Tagezahl, damit Frist und Anzeige nicht vom Kalendermonat abhaengen.
FRIST_TAGE = 30


@dataclass(frozen=True)
class Loeschantrag:
    id: uuid.UUID
    user_id: str
    beantragt_am: datetime
    frist: datetime


class LoeschantragRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        """``db``: eine AppDatabase; ohne Angabe die globale."""
        self.db = db if db is not None else get_app_database()

    def beantragen(self, user_id: str) -> Loeschantrag:
        """
        Den Antrag anlegen, Frist FRIST_TAGE ab jetzt, und ihn zurueckgeben. Gibt es
        schon einen, bleibt es bei ihm, mit seiner Frist (ein zweiter Klick, zwei Tabs).
        """
        with self.db.get_session() as session:
            session.execute(
                insert(LoeschantragZeile)
                .values(
                    id=uuid.uuid4(),
                    user_id=user_id,
                    beantragt_am=func.now(),
                    frist=func.now() + timedelta(days=FRIST_TAGE),
                )
                .on_conflict_do_nothing(index_elements=["user_id"])
            )
            zeile = session.execute(
                select(LoeschantragZeile).where(LoeschantragZeile.user_id == user_id)
            ).scalar_one()
            return _antrag(zeile)

    def stand(self, user_id: str) -> Optional[Loeschantrag]:
        """Der Antrag der Person, sonst None."""
        with self.db.get_session() as session:
            zeile = session.execute(
                select(LoeschantragZeile).where(LoeschantragZeile.user_id == user_id)
            ).scalar_one_or_none()
            return _antrag(zeile) if zeile is not None else None

    def offene(self) -> List[Loeschantrag]:
        """Alle Antraege, die mit der fruehesten Frist zuerst."""
        with self.db.get_session() as session:
            zeilen = (
                session.execute(
                    select(LoeschantragZeile).order_by(
                        LoeschantragZeile.frist, LoeschantragZeile.id
                    )
                )
                .scalars()
                .all()
            )
            return [_antrag(z) for z in zeilen]

    def erledigen(self, antrag_id: uuid.UUID) -> bool:
        """Den Antrag nach der Loeschung entfernen; False, wenn es ihn nicht (mehr) gibt."""
        with self.db.get_session() as session:
            return (
                session.execute(
                    delete(LoeschantragZeile).where(LoeschantragZeile.id == antrag_id)
                ).rowcount
                > 0
            )

    def ueberfaellige_zaehlen(self, jetzt: datetime) -> int:
        """Antraege, deren Frist vor ``jetzt`` lag."""
        with self.db.get_session() as session:
            return session.execute(
                select(func.count())
                .select_from(LoeschantragZeile)
                .where(LoeschantragZeile.frist < jetzt)
            ).scalar_one()


def _antrag(zeile: LoeschantragZeile) -> Loeschantrag:
    return Loeschantrag(
        id=zeile.id,
        user_id=zeile.user_id,
        beantragt_am=zeile.beantragt_am,
        frist=zeile.frist,
    )


_repository: Optional[LoeschantragRepository] = None


def get_loeschantrag_repository() -> LoeschantragRepository:
    global _repository
    if _repository is None:
        _repository = LoeschantragRepository()
    return _repository
