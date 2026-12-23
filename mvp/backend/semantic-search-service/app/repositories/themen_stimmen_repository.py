"""
Repository fuer die Tabelle ``themen_stimmen`` (GLOSSARY.md "Themen gemeinsam
zuordnen"). Die Regeln stehen in domain/themen_stimmen.py; hier nur Speichern und Lesen.
Stimme und geltende Themen werden in einer Transaktion geschrieben, unter derselben
Sperre je Aussage wie die Zuordnung von Hand (aussage_themen_repository).
"""

import uuid
from datetime import date
from typing import Callable, List, Optional, Set

from sqlalchemy import delete, func, select

from domain.themen import Zuordnungsart
from domain.themen_stimmen import (
    GILT_AB,
    Punktezeile,
    Stimme,
    verbleibende_themen,
    zaehlen,
)
from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import (
    AussageThemaZeile,
    ThemenRedaktionLeerZeile,
    ThemenStimmeZeile,
)
from repositories.aussage_themen_repository import AussageThemenRepository

Entscheidung = Callable[
    [List[str], Optional[Zuordnungsart], List[Stimme]], Optional[List[str]]
]
"""(bisherige Themen, ihre Art, alle Stimmen) -> neue Themen oder None (bleibt)."""


class ThemenStimmenRepository:
    def __init__(self, db: AppDatabase):
        self._db = db

    def abstimmen(
        self,
        statement_id: uuid.UUID,
        user_id: str,
        themen: List[str],
        heute: date,
        entscheiden: Entscheidung,
    ) -> None:
        """
        Die Wahl des Kontos setzen (leer: zuruecknehmen) und die geltenden Themen
        nachziehen. Tag und erste Wahl bleiben die der ersten Stimme. Eine Ruecknahme
        ohne vorhandene Stimme schreibt nichts.
        """
        with self._db.get_session() as session:
            AussageThemenRepository._sperren(session, statement_id)
            zeile = session.get(ThemenStimmeZeile, (user_id, statement_id))
            bisher, art = self._zuordnung(session, statement_id)
            if zeile is not None:
                zeile.themen = list(themen)
            elif themen:
                session.add(
                    ThemenStimmeZeile(
                        user_id=user_id,
                        statement_id=statement_id,
                        themen=list(themen),
                        erste_themen=list(themen),
                        blind=not bisher,
                        tag=heute,
                    )
                )
            else:
                return
            session.flush()
            self._anwenden(session, statement_id, bisher, art, entscheiden)

    def konto_entfernen(
        self, user_id: str, entscheiden_fuer: Callable[[uuid.UUID], Entscheidung]
    ) -> int:
        """
        Alle Stimmen eines Kontos loeschen (gesperrtes Konto) und die Themen der
        betroffenen Aussagen aus den uebrigen Stimmen nachziehen; ihre Zahl.
        """
        with self._db.get_session() as session:
            gewaehlt = dict(
                session.execute(
                    select(
                        ThemenStimmeZeile.statement_id, ThemenStimmeZeile.themen
                    ).where(ThemenStimmeZeile.user_id == user_id)
                ).all()
            )
            betroffen = sorted(gewaehlt)
            for statement_id in betroffen:
                AussageThemenRepository._sperren(session, statement_id)
            anzahl = self.loeschen_fuer_person(user_id, session=session)
            for statement_id in betroffen:
                bisher, art = self._zuordnung(session, statement_id)
                entscheiden = entscheiden_fuer(statement_id)
                if art == Zuordnungsart.GEMEINSAM:
                    bleibt = verbleibende_themen(
                        bisher,
                        gewaehlt[statement_id],
                        self._stimmen(session, statement_id),
                    )
                    if bleibt != bisher:
                        neu = entscheiden(
                            bleibt, art, self._stimmen(session, statement_id)
                        )
                        self._ersetzen(
                            session, statement_id, bleibt if neu is None else neu
                        )
                        continue
                self._anwenden(session, statement_id, bisher, art, entscheiden)
            return anzahl

    def stimmen_von(self, statement_id: uuid.UUID) -> List[Stimme]:
        with self._db.get_session() as session:
            return self._stimmen(session, statement_id)

    def abgestimmt_von(self, user_id: str) -> Set[uuid.UUID]:
        """Die Aussagen, zu denen das Konto gerade eine Wahl hat."""
        return self._aussagen(ThemenStimmeZeile.user_id == user_id)

    def mit_stimmen(self) -> Set[uuid.UUID]:
        """Die Aussagen, zu denen irgendwer eine Wahl hat."""
        return self._aussagen()

    def gibt_eintraege(self) -> bool:
        """Ob irgendeine Wahl gespeichert ist (fuer die Datenschutzerklaerung)."""
        with self._db.get_session() as session:
            return bool(
                session.execute(select(ThemenStimmeZeile.statement_id).limit(1)).first()
            )

    def redaktionell_leer(self) -> Set[uuid.UUID]:
        """Die Aussagen, deren Themen die Redaktion alle entfernt hat."""
        with self._db.get_session() as session:
            return set(
                session.execute(select(ThemenRedaktionLeerZeile.statement_id)).scalars()
            )

    def punktezeilen(self, user_id: str, ab: date) -> List[Punktezeile]:
        """Die eigenen Stimmen ab dem Tag, mit den geltenden und bestaetigten Themen."""
        with self._db.get_session() as session:
            zeilen = (
                session.execute(
                    select(ThemenStimmeZeile).where(
                        ThemenStimmeZeile.user_id == user_id,
                        ThemenStimmeZeile.tag >= ab,
                    )
                )
                .scalars()
                .all()
            )
            geltend = {
                z.statement_id: self._bestaetigt(session, z.statement_id)
                for z in zeilen
            }
            return [
                Punktezeile(
                    z.tag,
                    tuple(z.erste_themen),
                    tuple(geltend[z.statement_id]),
                    z.blind,
                )
                for z in zeilen
            ]

    def loeschen_fuer_person(self, user_id: str, session=None) -> int:
        """Widerruf und Konto; die geltenden Themen bleiben ohne Kennung stehen."""
        anweisung = delete(ThemenStimmeZeile).where(
            ThemenStimmeZeile.user_id == user_id
        )
        if session is not None:
            return session.execute(anweisung).rowcount
        with self._db.get_session() as s:
            return s.execute(anweisung).rowcount

    def loeschen_vor(self, grenze) -> int:
        """Loeschfrist: Stimmen, deren erste Wahl vor der Grenze liegt."""
        tag = grenze.date() if hasattr(grenze, "date") else grenze
        with self._db.get_session() as session:
            return session.execute(
                delete(ThemenStimmeZeile).where(ThemenStimmeZeile.tag < tag)
            ).rowcount

    def _aussagen(self, *bedingungen) -> Set[uuid.UUID]:
        with self._db.get_session() as session:
            return set(
                session.execute(
                    select(ThemenStimmeZeile.statement_id)
                    .where(func.cardinality(ThemenStimmeZeile.themen) > 0, *bedingungen)
                    .distinct()
                ).scalars()
            )

    @staticmethod
    def _stimmen(session, statement_id) -> List[Stimme]:
        return [
            Stimme(user_id, tuple(themen))
            for user_id, themen in session.execute(
                select(ThemenStimmeZeile.user_id, ThemenStimmeZeile.themen).where(
                    ThemenStimmeZeile.statement_id == statement_id
                )
            )
        ]

    def _bestaetigt(self, session, statement_id) -> List[str]:
        """
        Aus Stimmen geltende Themen, und von der Redaktion gesetzte, die GILT_AB Konten
        ebenso gewaehlt haben: Bestaetigt die Redaktion, verschwindet kein Punkt.
        """
        bisher, art = self._zuordnung(session, statement_id)
        if art == Zuordnungsart.GEMEINSAM:
            return bisher
        if art != Zuordnungsart.REDAKTION:
            return []
        zahlen = zaehlen(self._stimmen(session, statement_id))
        return [t for t in bisher if zahlen.get(t, 0) >= GILT_AB]

    @staticmethod
    def _zuordnung(session, statement_id):
        zeilen = session.execute(
            select(AussageThemaZeile.thema, AussageThemaZeile.zuordnungsart).where(
                AussageThemaZeile.statement_id == statement_id
            )
        ).all()
        art = Zuordnungsart(zeilen[0][1]) if zeilen else None
        if art is None and session.get(ThemenRedaktionLeerZeile, statement_id):
            art = Zuordnungsart.REDAKTION
        return [thema for thema, _ in zeilen], art

    def _anwenden(self, session, statement_id, bisher, art, entscheiden) -> None:
        neu = entscheiden(bisher, art, self._stimmen(session, statement_id))
        if neu is None:
            return
        self._ersetzen(session, statement_id, neu)

    @staticmethod
    def _ersetzen(session, statement_id, neu) -> None:
        session.execute(
            delete(AussageThemaZeile).where(
                AussageThemaZeile.statement_id == statement_id
            )
        )
        AussageThemenRepository._einfuegen(
            session, statement_id, neu, Zuordnungsart.GEMEINSAM
        )


_repository: Optional[ThemenStimmenRepository] = None


def get_themen_stimmen_repository() -> ThemenStimmenRepository:
    global _repository
    if _repository is None:
        _repository = ThemenStimmenRepository(get_app_database())
    return _repository
