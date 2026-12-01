"""
Repository fuer Suchrueckmeldungen (Tabelle suche_rueckmeldung).

Was gespeichert wird und warum nicht mehr, steht in services/suche_rueckmeldung_service.py.
"""

import uuid
from datetime import date
from typing import List, Optional

from sqlalchemy import delete, desc, select

from infrastructure.database.connection import get_app_database
from infrastructure.database.models import SucheRueckmeldungZeile


class SucheRueckmeldungRepository:
    def __init__(self):
        self.db = get_app_database()

    def anlegen(self, **werte) -> None:
        with self.db.get_session() as session:
            session.add(SucheRueckmeldungZeile(**werte))
            session.commit()

    def neueste(
        self, limit: int, erledigt: Optional[bool] = None
    ) -> List[SucheRueckmeldungZeile]:
        """Das Neueste zuerst, am selben Tag in fester Reihenfolge; optional nur offen/erledigt."""
        abfrage = select(SucheRueckmeldungZeile)
        if erledigt is not None:
            abfrage = abfrage.where(SucheRueckmeldungZeile.erledigt.is_(erledigt))
        abfrage = abfrage.order_by(
            desc(SucheRueckmeldungZeile.eingegangen_am), SucheRueckmeldungZeile.id
        ).limit(limit)
        with self.db.get_session() as session:
            zeilen = session.execute(abfrage).scalars().all()
            session.expunge_all()
            return list(zeilen)

    def erledigt_setzen(
        self, rueckmeldung_id: uuid.UUID, erledigt: bool
    ) -> Optional[SucheRueckmeldungZeile]:
        """Setzt oder nimmt erledigt zurueck; None, wenn es die Zeile nicht gibt."""
        with self.db.get_session() as session:
            zeile = session.get(SucheRueckmeldungZeile, rueckmeldung_id)
            if zeile is None:
                return None
            zeile.erledigt = erledigt
            session.flush()
            session.refresh(zeile)
            session.expunge(zeile)
            return zeile

    def loeschen(self, rueckmeldung_id: uuid.UUID) -> bool:
        """Loescht eine Zeile ganz; False, wenn es sie nicht gibt."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                delete(SucheRueckmeldungZeile).where(
                    SucheRueckmeldungZeile.id == rueckmeldung_id
                )
            )
            session.commit()
            return ergebnis.rowcount > 0

    def loeschen_vor(self, tag: date) -> int:
        """Alle Rueckmeldungen vor dem Tag loeschen; liefert die Zahl der Zeilen."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                delete(SucheRueckmeldungZeile).where(
                    SucheRueckmeldungZeile.eingegangen_am < tag
                )
            )
            session.commit()
            return ergebnis.rowcount


_repository: Optional[SucheRueckmeldungRepository] = None


def get_suche_rueckmeldung_repository() -> SucheRueckmeldungRepository:
    global _repository
    if _repository is None:
        _repository = SucheRueckmeldungRepository()
    return _repository
