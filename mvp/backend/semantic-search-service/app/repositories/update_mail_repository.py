"""
Repository fuer die Update-Mail (domain/update_mail.py): die Einwilligung
"Neuigkeiten per Mail" je Kennung (``update_mail_einwilligung``) und das Protokoll der
Versaende (``update_mail_versand``: nur Zeitpunkt, Betreff, Anzahlen).

Adressen stehen in keiner der beiden Tabellen; der Versand liest sie aus dem Realm.
"""

from dataclasses import dataclass
from datetime import datetime
from typing import List, Optional, Set
from uuid import UUID

from sqlalchemy import delete, func, insert, select, text, update

from domain.update_mail import GELTENDE_WORTLAUTE
from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import (
    UpdateMailEinwilligungZeile,
    UpdateMailVersandZeile,
)


@dataclass(frozen=True)
class UpdateMailAntwort:
    eingewilligt: bool
    wortlaut: str
    beantwortet_am: datetime

    @property
    def gilt(self) -> bool:
        """Eingewilligt, und zu einem Wortlaut, der noch gilt."""
        return self.eingewilligt and self.wortlaut in GELTENDE_WORTLAUTE


@dataclass(frozen=True)
class Versand:
    versendet_am: datetime
    betreff: str
    anzahl: int
    fehlgeschlagen: int
    laeuft: bool


def _juengste():
    """Je Kennung die juengste Antwort (row_number 1)."""
    return select(
        UpdateMailEinwilligungZeile.user_id,
        UpdateMailEinwilligungZeile.eingewilligt,
        UpdateMailEinwilligungZeile.wortlaut,
        UpdateMailEinwilligungZeile.beantwortet_am,
        func.row_number()
        .over(
            partition_by=UpdateMailEinwilligungZeile.user_id,
            order_by=(
                UpdateMailEinwilligungZeile.beantwortet_am.desc(),
                UpdateMailEinwilligungZeile.id.desc(),
            ),
        )
        .label("rang"),
    ).subquery()


class UpdateMailRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        """``db``: eine AppDatabase; ohne Angabe die globale."""
        self.db = db if db is not None else get_app_database()

    # -- Einwilligung -----------------------------------------------------------

    def lesen(self, user_id: str) -> Optional[UpdateMailAntwort]:
        """Die juengste Antwort der Kennung, oder None, wenn sie nie geantwortet hat."""
        with self.db.get_session() as session:
            zeile = session.execute(
                select(
                    UpdateMailEinwilligungZeile.eingewilligt,
                    UpdateMailEinwilligungZeile.wortlaut,
                    UpdateMailEinwilligungZeile.beantwortet_am,
                )
                .where(UpdateMailEinwilligungZeile.user_id == user_id)
                .order_by(
                    UpdateMailEinwilligungZeile.beantwortet_am.desc(),
                    UpdateMailEinwilligungZeile.id.desc(),
                )
                .limit(1)
            ).first()
            if zeile is None:
                return None
            return UpdateMailAntwort(
                eingewilligt=zeile.eingewilligt,
                wortlaut=zeile.wortlaut,
                beantwortet_am=zeile.beantwortet_am,
            )

    def antworten(
        self,
        user_id: str,
        eingewilligt: bool,
        wortlaut: str,
        weg: str,
        email_bestaetigt: Optional[bool] = None,
    ) -> None:
        """
        Eine neue Zeile; fruehere bleiben als Nachweis stehen. Ist die juengste Antwort
        schon dieselbe zum selben Wortlaut, bleibt es bei ihr.
        """
        juengste = self.lesen(user_id)
        if (
            juengste is not None
            and juengste.eingewilligt == eingewilligt
            and juengste.wortlaut == wortlaut
        ):
            return
        with self.db.get_session() as session:
            session.execute(
                insert(UpdateMailEinwilligungZeile).values(
                    user_id=user_id,
                    eingewilligt=eingewilligt,
                    wortlaut=wortlaut,
                    beantwortet_am=func.now(),
                    weg=weg,
                    email_bestaetigt=email_bestaetigt,
                )
            )

    def eingewilligte(self) -> List[str]:
        """Alle Kennungen, deren juengste Antwort ein Ja zu einem geltenden Wortlaut ist."""
        juengste = _juengste()
        abfrage = (
            select(juengste.c.user_id)
            .where(
                juengste.c.rang == 1,
                juengste.c.eingewilligt.is_(True),
                juengste.c.wortlaut.in_(sorted(GELTENDE_WORTLAUTE)),
            )
            .order_by(juengste.c.user_id)
        )
        with self.db.get_session() as session:
            return list(session.execute(abfrage).scalars())

    def beantwortete(self) -> Set[str]:
        """Alle Kennungen mit irgendeiner Antwort (zum Erkennen eines alten Abmeldelinks)."""
        with self.db.get_session() as session:
            return set(
                session.execute(
                    select(UpdateMailEinwilligungZeile.user_id).distinct()
                ).scalars()
            )

    def nachweise_loeschen_vor(self, grenze: datetime) -> int:
        """
        Alle Zeilen der Kennungen, deren juengste Antwort ein Nein von vor ``grenze``
        ist (Nachweis nach dem Widerruf, NACHWEIS_JAHRE). Gibt die Zahl der Zeilen.
        """
        juengste = _juengste()
        alte_nein = select(juengste.c.user_id).where(
            juengste.c.rang == 1,
            juengste.c.eingewilligt.is_(False),
            juengste.c.beantwortet_am < grenze,
        )
        with self.db.get_session() as session:
            ergebnis = session.execute(
                delete(UpdateMailEinwilligungZeile).where(
                    UpdateMailEinwilligungZeile.user_id.in_(alte_nein)
                )
            )
            return ergebnis.rowcount or 0

    # -- Versand ----------------------------------------------------------------

    def letzter_versand(self) -> Optional[Versand]:
        with self.db.get_session() as session:
            zeile = session.execute(
                select(UpdateMailVersandZeile)
                .order_by(UpdateMailVersandZeile.versendet_am.desc())
                .limit(1)
            ).scalar_one_or_none()
            if zeile is None:
                return None
            return Versand(
                versendet_am=zeile.versendet_am,
                betreff=zeile.betreff,
                anzahl=zeile.anzahl,
                fehlgeschlagen=zeile.fehlgeschlagen,
                laeuft=zeile.laeuft,
            )

    def versand_beginnen(
        self, betreff: str, mindestabstand_tage: int
    ) -> Optional[UUID]:
        """
        Legt den Versand an, wenn der letzte mindestens ``mindestabstand_tage`` zurueck
        liegt; sonst None. Die Tabelle ist dabei gesperrt: Zwei gleichzeitige Klicks
        ergeben hoechstens einen Versand.
        """
        with self.db.get_session() as session:
            session.execute(
                text("LOCK TABLE update_mail_versand IN SHARE ROW EXCLUSIVE MODE")
            )
            zu_frueh = session.execute(
                select(func.count())
                .select_from(UpdateMailVersandZeile)
                .where(
                    UpdateMailVersandZeile.versendet_am
                    > func.now() - text(f"interval '{int(mindestabstand_tage)} days'")
                )
            ).scalar()
            if zu_frueh:
                return None
            return session.execute(
                insert(UpdateMailVersandZeile)
                .values(
                    versendet_am=func.now(),
                    betreff=betreff,
                    anzahl=0,
                    fehlgeschlagen=0,
                    laeuft=True,
                )
                .returning(UpdateMailVersandZeile.id)
            ).scalar_one()

    def versand_abschliessen(
        self, versand_id: UUID, anzahl: int, fehlgeschlagen: int
    ) -> None:
        with self.db.get_session() as session:
            session.execute(
                update(UpdateMailVersandZeile)
                .where(UpdateMailVersandZeile.id == versand_id)
                .values(anzahl=anzahl, fehlgeschlagen=fehlgeschlagen, laeuft=False)
            )


_repository: Optional[UpdateMailRepository] = None


def get_update_mail_repository() -> UpdateMailRepository:
    """Die globale Instanz holen oder anlegen."""
    global _repository
    if _repository is None:
        _repository = UpdateMailRepository()
    return _repository
