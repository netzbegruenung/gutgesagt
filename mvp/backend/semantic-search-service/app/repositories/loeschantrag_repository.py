"""
Repository fuer die Tabelle ``loeschantraege``: Konto loeschen in der App
(GLOSSARY.md "Loeschantrag", docs/LOESCHKONZEPT.md "Konto loeschen in der App").

Die Person beantragt; ein Admin fuehrt binnen FRIST_TAGE den Ablauf des
Loeschkonzepts von Hand aus und vermerkt danach "Erledigt". Das setzt ``erledigt_am``
und nimmt die Kennung heraus: Der Nachweis (beantragt, Frist, erledigt) bleibt ohne
Person, bis die Loeschfristen ihn nach einem Jahr entfernen (Jura 10.12.2026).

Zieht die Person den Antrag zurueck (per Mail, "Doch nicht?"), vermerkt ein Admin
"Zurueckgezogen": Dann bleibt nur der Tag des Rueckzugs, ohne Kennung und ohne die
Tage des Antrags (Jura 10.12.2026), ebenso ein Jahr.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import List, Optional

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import LoeschantragZeile

# Bis wann die Loeschung ausgefuehrt ist: intern 30 Tage, aber nie spaeter als ein
# Kalendermonat (Art. 12 Abs. 3 DSGVO; DSE "unverzueglich, spaetestens nach einem Monat").
FRIST_TAGE = 30


@dataclass(frozen=True)
class Loeschantrag:
    id: uuid.UUID
    # None, sobald erledigt
    user_id: Optional[str]
    # None nur im Nachweis eines zurueckgezogenen Antrags
    beantragt_am: Optional[datetime]
    frist: Optional[datetime]
    erledigt_am: Optional[datetime] = None
    zurueckgezogen_am: Optional[datetime] = None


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
                    frist=func.least(
                        func.now() + timedelta(days=FRIST_TAGE),
                        func.now() + func.make_interval(0, 1),
                    ),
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
                    .where(*_OFFEN)
                    .order_by(LoeschantragZeile.frist, LoeschantragZeile.id)
                )
                .scalars()
                .all()
            )
            return [_antrag(z) for z in zeilen]

    def erledigen(self, antrag_id: uuid.UUID) -> bool:
        """
        Nach der Loeschung: ``erledigt_am`` setzen und die Kennung herausnehmen. Der
        Nachweis bekommt eine neue ID und nur noch Tage statt Zeitpunkten: Das Log
        verbindet die alte ID mit dem Pseudonym der Person. False, wenn es den offenen
        Antrag nicht (mehr) gibt.
        """
        with self.db.get_session() as session:
            return (
                session.execute(
                    update(LoeschantragZeile)
                    .where(LoeschantragZeile.id == antrag_id, *_OFFEN)
                    .values(**_NACHWEIS)
                ).rowcount
                > 0
            )

    def zurueckziehen(self, antrag_id: uuid.UUID) -> bool:
        """
        Die Person hat den Antrag zurueckgezogen: Es bleibt nur "zurueckgezogen am
        <Tag>" mit neuer ID, ohne Kennung, ohne beantragt am und Frist (Jura 10.12.2026).
        False, wenn es den offenen Antrag nicht (mehr) gibt.
        """
        with self.db.get_session() as session:
            return (
                session.execute(
                    update(LoeschantragZeile)
                    .where(LoeschantragZeile.id == antrag_id, *_OFFEN)
                    .values(**_RUECKZUG)
                ).rowcount
                > 0
            )

    def erledigte_loeschen_vor(self, grenze: datetime) -> int:
        """
        Nachweise loeschen, die vor ``grenze`` erledigt oder zurueckgezogen wurden.
        """
        with self.db.get_session() as session:
            return session.execute(
                delete(LoeschantragZeile).where(
                    or_(
                        LoeschantragZeile.erledigt_am < grenze,
                        LoeschantragZeile.zurueckgezogen_am < grenze,
                    )
                )
            ).rowcount

    def ueberfaellige_zaehlen(self, jetzt: datetime) -> int:
        """Antraege, deren Frist vor ``jetzt`` lag."""
        with self.db.get_session() as session:
            return session.execute(
                select(func.count())
                .select_from(LoeschantragZeile)
                .where(*_OFFEN, LoeschantragZeile.frist < jetzt)
            ).scalar_one()


# Offen: weder erledigt noch zurueckgezogen
_OFFEN = (
    LoeschantragZeile.erledigt_am.is_(None),
    LoeschantragZeile.zurueckgezogen_am.is_(None),
)

# Was vom erledigten Antrag bleibt (auch person_loeschen.sql): neue ID, keine
# Kennung, nur die Tage.
_NACHWEIS = dict(
    id=func.gen_random_uuid(),
    user_id=None,
    beantragt_am=func.date_trunc("day", LoeschantragZeile.beantragt_am),
    frist=func.date_trunc("day", LoeschantragZeile.frist),
    erledigt_am=func.date_trunc("day", func.now()),
)

# Was vom zurueckgezogenen Antrag bleibt: nur der Tag des Rueckzugs.
_RUECKZUG = dict(
    id=func.gen_random_uuid(),
    user_id=None,
    beantragt_am=None,
    frist=None,
    zurueckgezogen_am=func.date_trunc("day", func.now()),
)


def _antrag(zeile: LoeschantragZeile) -> Loeschantrag:
    return Loeschantrag(
        id=zeile.id,
        user_id=zeile.user_id,
        beantragt_am=zeile.beantragt_am,
        frist=zeile.frist,
        erledigt_am=zeile.erledigt_am,
        zurueckgezogen_am=zeile.zurueckgezogen_am,
    )


_repository: Optional[LoeschantragRepository] = None


def get_loeschantrag_repository() -> LoeschantragRepository:
    global _repository
    if _repository is None:
        _repository = LoeschantragRepository()
    return _repository
