"""
Repository fuer die Tabelle ``haeppchen``: je Woche und Art hoechstens ein
Kontern-Haeppchen (services/haeppchen_service.py).
"""

from datetime import date
from typing import Any, Dict, List, Optional, Set, Tuple

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import HaeppchenZeile, UebungEinreichungZeile
from services.haeppchen_service import inhalt_gleich


class HaeppchenRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        self.db = db if db is not None else get_app_database()

    def fuer_woche(self, woche: date) -> Dict[str, Dict[str, Any]]:
        """Art -> Inhalt der freigegebenen Haeppchen der Woche."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(HaeppchenZeile.art, HaeppchenZeile.inhalt).where(
                    HaeppchenZeile.woche == woche, HaeppchenZeile.freigegeben.is_(True)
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
        """Die freigegebenen Inhalte aller Wochen bis einschliesslich dieser, neueste zuerst."""
        with self.db.get_session() as session:
            return list(
                session.execute(
                    select(HaeppchenZeile.inhalt)
                    .where(
                        HaeppchenZeile.woche <= woche,
                        HaeppchenZeile.freigegeben.is_(True),
                    )
                    .order_by(HaeppchenZeile.woche.desc())
                ).scalars()
            )

    def freigegebene_bis(self, woche: date) -> List[Tuple[date, str, Dict[str, Any]]]:
        """(Woche, Art, Inhalt) der Freigegebenen bis einschliesslich dieser Woche, neueste zuerst."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(HaeppchenZeile.woche, HaeppchenZeile.art, HaeppchenZeile.inhalt)
                .where(
                    HaeppchenZeile.woche <= woche,
                    HaeppchenZeile.freigegeben.is_(True),
                )
                .order_by(HaeppchenZeile.woche.desc(), HaeppchenZeile.art)
            ).all()
            return [(z.woche, z.art, z.inhalt) for z in zeilen]

    def eingereichte_bis(self, woche: date) -> Set[Tuple[date, str]]:
        """(Woche, Art) der aus Einreichungen nachgerueckten bis einschliesslich dieser Woche."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(HaeppchenZeile.woche, HaeppchenZeile.art).where(
                    HaeppchenZeile.woche <= woche, HaeppchenZeile.eingereicht.is_(True)
                )
            ).all()
            return {(z.woche, z.art) for z in zeilen}

    def alle_inhalte(self) -> List[Dict[str, Any]]:
        """Die Inhalte aller Haeppchen, auch Entwuerfe (welche aus dem Vorrat gelaufen sind)."""
        with self.db.get_session() as session:
            return list(session.execute(select(HaeppchenZeile.inhalt)).scalars())

    def freigegebene_ab(self, woche: date) -> Set[Tuple[date, str]]:
        """(Woche, Art) der freigegebenen Haeppchen ab dieser Woche (Admin-Liste)."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(HaeppchenZeile.woche, HaeppchenZeile.art).where(
                    HaeppchenZeile.woche >= woche, HaeppchenZeile.freigegeben.is_(True)
                )
            ).all()
            return {(z.woche, z.art) for z in zeilen}

    def freigeben(
        self, woche: date, art: str, gesehen: Optional[Dict[str, Any]] = None
    ) -> Optional[bool]:
        """
        Gibt das Haeppchen frei. None, wenn es keines gibt; False, wenn ``gesehen``
        nicht mehr dem gespeicherten Inhalt entspricht (inzwischen geaendert).
        """
        with self.db.get_session() as session:
            inhalt = session.execute(
                select(HaeppchenZeile.inhalt)
                .where(HaeppchenZeile.woche == woche, HaeppchenZeile.art == art)
                .with_for_update()
            ).scalar_one_or_none()
            if inhalt is None:
                return None
            if gesehen is not None and not inhalt_gleich(gesehen, inhalt):
                return False
            session.execute(
                update(HaeppchenZeile)
                .where(HaeppchenZeile.woche == woche, HaeppchenZeile.art == art)
                .values(freigegeben=True)
            )
            return True

    def setzen(self, woche: date, art: str, inhalt: Dict[str, Any]) -> None:
        """Legt das Haeppchen als Entwurf an oder ersetzt es; ersetzt wird es wieder Entwurf."""
        with self.db.get_session() as session:
            einfuegen = pg_insert(HaeppchenZeile).values(
                woche=woche,
                art=art,
                inhalt=inhalt,
                geaendert_am=func.now(),
                freigegeben=False,
            )
            session.execute(
                einfuegen.on_conflict_do_update(
                    index_elements=[HaeppchenZeile.woche, HaeppchenZeile.art],
                    set_={
                        "inhalt": einfuegen.excluded.inhalt,
                        "geaendert_am": einfuegen.excluded.geaendert_am,
                        "freigegeben": False,
                    },
                )
            )

    def anlegen(self, woche: date, art: str, inhalt: Dict[str, Any]) -> bool:
        """Legt das Haeppchen als Entwurf an, nur wenn es fuer Woche und Art noch keines gibt.

        True, wenn angelegt; False, wenn schon eines da ist (das bleibt unveraendert).
        """
        with self.db.get_session() as session:
            ergebnis = session.execute(
                pg_insert(HaeppchenZeile)
                .values(
                    woche=woche,
                    art=art,
                    inhalt=inhalt,
                    geaendert_am=func.now(),
                    freigegeben=False,
                )
                .on_conflict_do_nothing(
                    index_elements=[HaeppchenZeile.woche, HaeppchenZeile.art]
                )
            )
            return ergebnis.rowcount == 1

    def loeschen(self, woche: date, art: str) -> None:
        """
        Entfernt das Haeppchen; ohne Haeppchen passiert nichts. Die Eintraege im Spickzettel
        im Konto gehen in derselben Transaktion mit (Jura 10.12.2026). Eine Einreichung, die
        dort erschienen war, verliert ihre Woche: Sonst naehme ihr Zurueckziehen spaeter ein
        anderes Haeppchen mit, das an diese Stelle nachgerueckt ist.
        """
        from repositories.spickzettel_repository import (
            spickzettel_loeschen_fuer_haeppchen,
        )

        with self.db.get_session() as session:
            spickzettel_loeschen_fuer_haeppchen(session, woche, art)
            session.execute(
                delete(HaeppchenZeile).where(
                    HaeppchenZeile.woche == woche, HaeppchenZeile.art == art
                )
            )
            session.execute(
                update(UebungEinreichungZeile)
                .where(
                    UebungEinreichungZeile.woche == woche,
                    UebungEinreichungZeile.art == art,
                )
                .values(woche=None)
            )


_repository: Optional[HaeppchenRepository] = None


def get_haeppchen_repository() -> HaeppchenRepository:
    global _repository
    if _repository is None:
        _repository = HaeppchenRepository()
    return _repository
