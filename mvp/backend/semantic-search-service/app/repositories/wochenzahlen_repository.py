"""
Lesende Zahlen je Zeitraum fuer die Wochenzahlen der Admins
(services/wochenzahlen_service.py): wie viele Einwuerfe und Saetze es gibt. Gezaehlt
werden Eintraege, nie Konten; Kennungen dienen nur dazu, die Startkonten auszunehmen, das
Ergebnis traegt keine, und nichts wird gespeichert.
"""

from datetime import datetime
from typing import Iterable, Optional

from sqlalchemy import func, or_, select

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import Einwurf, Satz


class WochenzahlenRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        # Erst beim ersten Zugriff, wie das DashboardRepository.
        self._db = db

    @property
    def db(self) -> AppDatabase:
        if self._db is None:
            self._db = get_app_database()
        return self._db

    def einwuerfe(
        self, von: datetime, bis: datetime, ausgenommen: Iterable[str] = ()
    ) -> int:
        """Einwuerfe, angelegt ab ``von`` und vor ``bis``."""
        return self._zaehlen(
            Einwurf.created_at, Einwurf.submitted_by, von, bis, ausgenommen
        )

    def saetze(
        self, von: datetime, bis: datetime, ausgenommen: Iterable[str] = ()
    ) -> int:
        """Saetze mit letzter Aenderung ab ``von`` und vor ``bis``; ein Anlagedatum
        traegt die Tabelle nicht."""
        return self._zaehlen(Satz.updated_at, Satz.user_id, von, bis, ausgenommen)

    def _zaehlen(
        self,
        zeit,
        kennung,
        von: datetime,
        bis: datetime,
        ausgenommen: Iterable[str],
    ) -> int:
        abfrage = select(func.count()).where(zeit >= von, zeit < bis)
        ausgenommen = list(ausgenommen)
        if ausgenommen:
            # Ein Einwurf ohne Kennung bleibt gezaehlt (NOT IN allein liesse ihn weg).
            abfrage = abfrage.where(or_(kennung.is_(None), kennung.not_in(ausgenommen)))
        with self.db.get_session() as session:
            return int(session.execute(abfrage).scalar() or 0)


_repository: Optional[WochenzahlenRepository] = None


def get_wochenzahlen_repository() -> WochenzahlenRepository:
    global _repository
    if _repository is None:
        _repository = WochenzahlenRepository()
    return _repository
