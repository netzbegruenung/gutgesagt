"""
Repository fuer die Tabelle ``spickzettel``: der Spickzettel im Konto (Schalter
``spickzettel_konto``, GLOSSARY.md "Spickzettel", ADR 0007 Ergaenzung 10.12.2026). Je
Kennung und Haeppchen (Woche, Art) eine Zeile mit dem Tag; kein Text.
"""

from dataclasses import dataclass
from datetime import date
from typing import Any, Dict, Iterable, List, Optional, Tuple

from sqlalchemy import and_, delete, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import HaeppchenZeile, SpickzettelZeile


@dataclass(frozen=True)
class SpickzettelEintrag:
    woche: date
    art: str
    tag: date
    # Roher Inhalt des freigegebenen Haeppchens (Regel, Antworten, Masche)
    inhalt: Dict[str, Any]


class SpickzettelRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        self.db = db if db is not None else get_app_database()

    def liste(self, user_id: str) -> List[SpickzettelEintrag]:
        """
        Die Eintraege der Kennung zu freigegebenen Haeppchen, zuletzt hineingekommen zuerst.
        Ein Haeppchen, das gerade wieder Entwurf ist, fehlt, bis es wieder freigegeben ist.
        """
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(
                    SpickzettelZeile.woche,
                    SpickzettelZeile.art,
                    SpickzettelZeile.tag,
                    HaeppchenZeile.inhalt,
                )
                .join(
                    HaeppchenZeile,
                    and_(
                        HaeppchenZeile.woche == SpickzettelZeile.woche,
                        HaeppchenZeile.art == SpickzettelZeile.art,
                    ),
                )
                .where(
                    SpickzettelZeile.user_id == user_id,
                    HaeppchenZeile.freigegeben.is_(True),
                )
                .order_by(SpickzettelZeile.tag.desc(), SpickzettelZeile.woche.desc())
            ).all()
            return [SpickzettelEintrag(z.woche, z.art, z.tag, z.inhalt) for z in zeilen]

    def eintragen(
        self,
        user_id: str,
        haeppchen: Iterable[Tuple[date, str]],
        bis: date,
        tag: date,
    ) -> List[Tuple[date, str]]:
        """
        Legt die Haeppchen (Woche, Art) in den Spickzettel, soweit es sie freigegeben bis
        zur Woche ``bis`` gibt; schon vorhandene bleiben mit ihrem Tag. Gibt die
        Haeppchen zurueck, die es gibt (neu oder schon drin).
        """
        paare = list(dict.fromkeys(haeppchen))
        if not paare:
            return []
        with self.db.get_session() as session:
            gibt = session.execute(
                select(HaeppchenZeile.woche, HaeppchenZeile.art).where(
                    HaeppchenZeile.freigegeben.is_(True),
                    HaeppchenZeile.woche <= bis,
                    or_(
                        *(
                            and_(HaeppchenZeile.woche == w, HaeppchenZeile.art == a)
                            for w, a in paare
                        )
                    ),
                )
            ).all()
            gefunden = [(z.woche, z.art) for z in gibt]
            if gefunden:
                session.execute(
                    pg_insert(SpickzettelZeile)
                    .values(
                        [
                            {"user_id": user_id, "woche": w, "art": a, "tag": tag}
                            for w, a in gefunden
                        ]
                    )
                    .on_conflict_do_nothing(
                        index_elements=[
                            SpickzettelZeile.user_id,
                            SpickzettelZeile.woche,
                            SpickzettelZeile.art,
                        ]
                    )
                )
            return gefunden

    def entfernen(self, user_id: str, woche: date, art: str) -> bool:
        """Einen Eintrag entfernen; False, wenn er nicht drin war."""
        with self.db.get_session() as session:
            return (
                session.execute(
                    delete(SpickzettelZeile).where(
                        SpickzettelZeile.user_id == user_id,
                        SpickzettelZeile.woche == woche,
                        SpickzettelZeile.art == art,
                    )
                ).rowcount
                > 0
            )

    def loeschen_fuer_person(self, user_id: str, session=None) -> int:
        """
        Der ganze Spickzettel einer Person (Widerruf der Art.-9-Einwilligung). Mit
        ``session`` in deren Transaktion, sonst in einer eigenen.
        """
        abfrage = delete(SpickzettelZeile).where(SpickzettelZeile.user_id == user_id)
        if session is not None:
            return session.execute(abfrage).rowcount
        with self.db.get_session() as eigene:
            return eigene.execute(abfrage).rowcount

    def gibt_eintraege(self) -> bool:
        """Ob irgendein Spickzettel Eintraege hat (fuer den Absatz der Datenschutzerklaerung)."""
        with self.db.get_session() as session:
            return bool(
                session.execute(select(SpickzettelZeile.user_id).limit(1)).first()
            )


def spickzettel_loeschen_fuer_haeppchen(session, woche: date, art: str) -> int:
    """Alle Eintraege zu einem Haeppchen, das ein Admin entfernt (in dessen Transaktion)."""
    return session.execute(
        delete(SpickzettelZeile).where(
            SpickzettelZeile.woche == woche, SpickzettelZeile.art == art
        )
    ).rowcount


_repository: Optional[SpickzettelRepository] = None


def get_spickzettel_repository() -> SpickzettelRepository:
    global _repository
    if _repository is None:
        _repository = SpickzettelRepository()
    return _repository
