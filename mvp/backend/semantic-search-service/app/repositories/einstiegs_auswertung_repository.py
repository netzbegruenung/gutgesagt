"""
Lesende Abfragen der Einstiegs-Auswertung (services/einstiegs_auswertung_service.py):
Zeitpunkte je Konto, das ab einem Tag erstmals den Nutzungsbedingungen zugestimmt hat.
Die Kennungen bleiben in diesem Dienst; keine Antwort und kein Log traegt eine, und
nichts wird gespeichert.
"""

from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Dict, List, Optional, Sequence, Set, Tuple

from sqlalchemy import func, select

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import (
    Art9EinwilligungZeile,
    Art9OhneEinwilligungZeile,
    AuswertungWiderspruchZeile,
    Einwurf,
    HaeppchenGeuebtZeile,
    NutzungsbedingungenZustimmungZeile,
    Satz,
)


@dataclass
class Zeitpunkte:
    """Was die Datenbank je Konto weiss; alles nach Kennung."""

    zugestimmt: Dict[str, datetime] = field(default_factory=dict)
    # (Wortlaut, eingewilligt_am, widerrufen_am)
    art9: Dict[str, List[Tuple[str, datetime, Optional[datetime]]]] = field(
        default_factory=dict
    )
    # Einwuerfe (Anlage) und Saetze (letztes Speichern)
    eintraege: Dict[str, List[datetime]] = field(default_factory=dict)
    geuebt: Dict[str, Set[date]] = field(default_factory=dict)
    widerspruch: Set[str] = field(default_factory=set)
    # "Ohne Einwilligung weiter": Zeitpunkt der Entscheidung
    ohne: Dict[str, datetime] = field(default_factory=dict)


class EinstiegsAuswertungRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        # Erst beim ersten Zugriff, wie das DashboardRepository.
        self._db = db

    @property
    def db(self) -> AppDatabase:
        if self._db is None:
            self._db = get_app_database()
        return self._db

    def zeitpunkte(self, ab: datetime, ausgenommen: Sequence[str] = ()) -> Zeitpunkte:
        """Konten mit erster Zustimmung ab ``ab``, ohne ``ausgenommen``."""
        nb = NutzungsbedingungenZustimmungZeile
        erste = func.min(nb.zugestimmt_am)
        ohne = set(ausgenommen)
        daten = Zeitpunkte()
        with self.db.get_session() as s:
            daten.zugestimmt = {
                z.user_id: z.erste
                for z in s.execute(
                    select(nb.user_id, erste.label("erste"))
                    .group_by(nb.user_id)
                    .having(erste >= ab)
                )
                if z.user_id not in ohne
            }
            if not daten.zugestimmt:
                return daten
            konten = list(daten.zugestimmt)
            a = Art9EinwilligungZeile
            for z in s.execute(
                select(a.user_id, a.wortlaut, a.eingewilligt_am, a.widerrufen_am).where(
                    a.user_id.in_(konten)
                )
            ):
                daten.art9.setdefault(z.user_id, []).append(
                    (z.wortlaut, z.eingewilligt_am, z.widerrufen_am)
                )
            for kennung, zeit in (
                (Einwurf.submitted_by, Einwurf.created_at),
                (Satz.user_id, Satz.updated_at),
            ):
                for z in s.execute(
                    select(kennung.label("kennung"), zeit.label("zeit")).where(
                        kennung.in_(konten)
                    )
                ):
                    daten.eintraege.setdefault(z.kennung, []).append(z.zeit)
            h = HaeppchenGeuebtZeile
            for z in s.execute(select(h.user_id, h.woche).where(h.user_id.in_(konten))):
                daten.geuebt.setdefault(z.user_id, set()).add(z.woche)
            o = Art9OhneEinwilligungZeile
            daten.ohne = {
                z.user_id: z.entschieden_am
                for z in s.execute(
                    select(o.user_id, o.entschieden_am).where(o.user_id.in_(konten))
                )
            }
            w = AuswertungWiderspruchZeile
            daten.widerspruch = set(
                s.execute(select(w.user_id).where(w.user_id.in_(konten))).scalars()
            )
        return daten


_repository: Optional[EinstiegsAuswertungRepository] = None


def get_einstiegs_auswertung_repository() -> EinstiegsAuswertungRepository:
    global _repository
    if _repository is None:
        _repository = EinstiegsAuswertungRepository()
    return _repository
