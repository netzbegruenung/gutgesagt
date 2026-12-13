"""
Lesende Summen fuer das Admin-Dashboard der Bilanz (services/dashboard_service.py).

Liest nur, was ohnehin gespeichert ist, und gibt nur Zahlen heraus, nie Kennungen:

- Eintritte je Team und Tag aus team_mitgliedschaften (Teamname, Saison, Tag des
  Beitritts, Anzahl);
- verschiedene Personen je Woche, die ein Kontern-Haeppchen geuebt haben, und wie
  viele davon in mindestens zwei Wochen eines Zeitraums, aus haeppchen_geuebt; Konten
  mit Widerspruch (auswertung_widerspruch, Art. 21 Abs. 6 DSGVO) zaehlen nicht mit.

Fristen und Loeschwege der Tabellen gelten unveraendert (docs/LOESCHKONZEPT.md).
"""

from datetime import date
from typing import Dict, Optional, Tuple

from sqlalchemy import func, select

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import (
    AuswertungWiderspruchZeile,
    HaeppchenGeuebtZeile,
    TeamMitgliedschaftZeile,
)


def _ohne_widerspruch():
    """Bedingung: die Zeile gehoert keinem Konto mit Widerspruch gegen die Auswertung."""
    return HaeppchenGeuebtZeile.user_id.not_in(
        select(AuswertungWiderspruchZeile.user_id)
    )


class DashboardRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        # Erst beim ersten Zugriff, wie das TeamRepository.
        self._db = db

    @property
    def db(self) -> AppDatabase:
        if self._db is None:
            self._db = get_app_database()
        return self._db

    def eintritte_je_team_und_tag(
        self, erster: date, letzter: date
    ) -> Dict[Tuple[str, str], Dict[date, int]]:
        """(Teamname, Saison) -> {Tag: Eintritte}, beide Grenzen eingeschlossen.

        Nur bestehende Mitgliedschaften: Wer das Team verlassen hat, fehlt (die Zeile
        ist geloescht).
        """
        abfrage = (
            select(
                TeamMitgliedschaftZeile.team_name,
                TeamMitgliedschaftZeile.saison,
                TeamMitgliedschaftZeile.eingetreten_am,
                func.count(),
            )
            .where(
                TeamMitgliedschaftZeile.eingetreten_am >= erster,
                TeamMitgliedschaftZeile.eingetreten_am <= letzter,
            )
            .group_by(
                TeamMitgliedschaftZeile.team_name,
                TeamMitgliedschaftZeile.saison,
                TeamMitgliedschaftZeile.eingetreten_am,
            )
        )
        ergebnis: Dict[Tuple[str, str], Dict[date, int]] = {}
        with self.db.get_session() as session:
            for name, saison, tag, anzahl in session.execute(abfrage).all():
                ergebnis.setdefault((name, saison), {})[tag] = int(anzahl)
        return ergebnis

    def haeppchen_personen_je_woche(self, erste: date, letzte: date) -> Dict[date, int]:
        """{Montag: verschiedene Personen, die in der Woche geuebt haben}; Wochen ohne fehlen."""
        abfrage = (
            select(
                HaeppchenGeuebtZeile.woche,
                func.count(func.distinct(HaeppchenGeuebtZeile.user_id)),
            )
            .where(
                HaeppchenGeuebtZeile.woche >= erste,
                HaeppchenGeuebtZeile.woche <= letzte,
                _ohne_widerspruch(),
            )
            .group_by(HaeppchenGeuebtZeile.woche)
        )
        with self.db.get_session() as session:
            return {w: int(n) for w, n in session.execute(abfrage).all()}

    def haeppchen_mehrfach(self, erste: date, letzte: date) -> int:
        """Wie viele Personen in mindestens zwei verschiedenen Wochen des Zeitraums geuebt haben."""
        je_person = (
            select(HaeppchenGeuebtZeile.user_id)
            .where(
                HaeppchenGeuebtZeile.woche >= erste,
                HaeppchenGeuebtZeile.woche <= letzte,
                _ohne_widerspruch(),
            )
            .group_by(HaeppchenGeuebtZeile.user_id)
            .having(func.count(func.distinct(HaeppchenGeuebtZeile.woche)) >= 2)
            .subquery()
        )
        with self.db.get_session() as session:
            return int(
                session.execute(select(func.count()).select_from(je_person)).scalar()
                or 0
            )


_repository: Optional[DashboardRepository] = None


def get_dashboard_repository() -> DashboardRepository:
    global _repository
    if _repository is None:
        _repository = DashboardRepository()
    return _repository
