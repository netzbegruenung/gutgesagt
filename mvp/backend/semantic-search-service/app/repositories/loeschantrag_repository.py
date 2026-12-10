"""
Repository fuer die Tabelle ``loeschantraege``: Konto loeschen in der App
(GLOSSARY.md "Loeschantrag", docs/LOESCHKONZEPT.md "Konto loeschen in der App").

Die Person beantragt; ein Admin fuehrt binnen FRIST_TAGE den Ablauf des
Loeschkonzepts von Hand aus und vermerkt danach "Erledigt". Das setzt ``erledigt_am``
und nimmt die Kennung heraus: Der Nachweis (beantragt, Frist, erledigt) bleibt ohne
Person, bis die Loeschfristen ihn nach einem Jahr entfernen (Jura 10.12.2026).
"""

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import List, Optional

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import LoeschantragZeile

# Bis wann die Loeschung ausgefuehrt ist: ein Monat (Art. 12 Abs. 3 DSGVO), als
# feste Tagezahl, damit Frist und Anzeige nicht vom Kalendermonat abhaengen.
FRIST_TAGE = 30


@dataclass(frozen=True)
class Loeschantrag:
    id: uuid.UUID
    # None, sobald erledigt
    user_id: Optional[str]
    beantragt_am: datetime
    frist: datetime
    erledigt_am: Optional[datetime] = None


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
        """Alle offenen Antraege, die mit der fruehesten Frist zuerst."""
        with self.db.get_session() as session:
            zeilen = (
                session.execute(
                    select(LoeschantragZeile)
                    .where(LoeschantragZeile.erledigt_am.is_(None))
                    .order_by(LoeschantragZeile.frist, LoeschantragZeile.id)
                )
                .scalars()
                .all()
            )
            return [_antrag(z) for z in zeilen]

    def erledigen(self, antrag_id: uuid.UUID) -> bool:
        """
        Nach der Loeschung: ``erledigt_am`` setzen und die Kennung herausnehmen. Ein
        zweiter Klick (oder person_loeschen.sql davor) laesst den ersten Zeitpunkt
        stehen. False, wenn es den Antrag nicht gibt.
        """
        with self.db.get_session() as session:
            return (
                session.execute(
                    update(LoeschantragZeile)
                    .where(LoeschantragZeile.id == antrag_id)
                    .values(
                        user_id=None,
                        erledigt_am=func.coalesce(
                            LoeschantragZeile.erledigt_am, func.now()
                        ),
                    )
                ).rowcount
                > 0
            )

    def erledigte_loeschen_vor(self, grenze: datetime) -> int:
        """Nachweise erledigter Antraege loeschen, die vor ``grenze`` erledigt wurden."""
        with self.db.get_session() as session:
            return session.execute(
                delete(LoeschantragZeile).where(LoeschantragZeile.erledigt_am < grenze)
            ).rowcount

    def ueberfaellige_zaehlen(self, jetzt: datetime) -> int:
        """Antraege, deren Frist vor ``jetzt`` lag."""
        with self.db.get_session() as session:
            return session.execute(
                select(func.count())
                .select_from(LoeschantragZeile)
                .where(
                    LoeschantragZeile.erledigt_am.is_(None),
                    LoeschantragZeile.frist < jetzt,
                )
            ).scalar_one()


def _antrag(zeile: LoeschantragZeile) -> Loeschantrag:
    return Loeschantrag(
        id=zeile.id,
        user_id=zeile.user_id,
        beantragt_am=zeile.beantragt_am,
        frist=zeile.frist,
        erledigt_am=zeile.erledigt_am,
    )


_repository: Optional[LoeschantragRepository] = None


def get_loeschantrag_repository() -> LoeschantragRepository:
    global _repository
    if _repository is None:
        _repository = LoeschantragRepository()
    return _repository
