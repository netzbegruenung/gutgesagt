"""
PostgreSQL-Teil der Selbstbedienung beim Loeschablauf (GLOSSARY.md "Eigene Texte"):
Saetze und Einwuerfe der Person lesen, einzelne Saetze loeschen, die Reste eines ganz
geloeschten Textes aufraeumen, Bestaetigung, Admin-Zaehler und Vermerk.

Texte aus Qdrant liest und loescht services/eigene_inhalte_service.py.
"""

import uuid
from dataclasses import dataclass
from datetime import date, datetime
from typing import List, Optional

from sqlalchemy import and_, case, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert

from domain.models.einwurf import EinwurfStatus, status_ohne_saetze
from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import (
    AussageThemaZeile,
    Einwurf,
    HerkunftPruefungZeile,
    LoeschAdminZaehlerZeile,
    LoeschBestaetigungZeile,
    LoeschVermerkZeile,
    Satz,
    Sperre,
    StartseiteSperre,
    SucheRueckmeldungZeile,
    ThemenRedaktionLeerZeile,
    ThemenStimmeZeile,
)
from services.anzeigename_service import EHEMALIGE_PERSON_KENNUNG


@dataclass(frozen=True)
class EigenerSatz:
    id: uuid.UUID
    satz: str
    geaendert_am: datetime
    # Worauf der Satz antwortet: Hinweis oder Link des (fremden oder eigenen) Einwurfs
    einwurf: str
    startseite: bool


@dataclass(frozen=True)
class EigenerEinwurf:
    id: uuid.UUID
    content: Optional[str]
    url: Optional[str]
    image_url: Optional[str]
    created_at: datetime


@dataclass(frozen=True)
class Bestaetigung:
    user_id: str
    anlass: str
    fassung: Optional[str]
    bestaetigt_am: Optional[datetime]
    geloescht: int
    behalten: int
    stand: Optional[List[str]]


class EigeneInhalteRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        self.db = db if db is not None else get_app_database()

    # --- Saetze und Einwuerfe ---

    def saetze(self, user_id: str) -> List[EigenerSatz]:
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(Satz, Einwurf.content, Einwurf.url, Einwurf.image_url)
                .join(Einwurf, Einwurf.id == Satz.raw_input_id)
                .where(Satz.user_id == user_id)
                .order_by(Satz.updated_at.desc(), Satz.id)
            ).all()
            return [
                EigenerSatz(
                    id=satz.id,
                    satz=satz.sentence,
                    geaendert_am=satz.updated_at,
                    einwurf=content or url or image_url or "",
                    startseite=satz.startseite_freigabe_am is not None,
                )
                for satz, content, url, image_url in zeilen
            ]

    def einwuerfe(self, user_id: str) -> List[EigenerEinwurf]:
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(Einwurf)
                .where(Einwurf.submitted_by == user_id)
                .order_by(Einwurf.created_at.desc(), Einwurf.id)
            ).scalars()
            return [
                EigenerEinwurf(z.id, z.content, z.url, z.image_url, z.created_at)
                for z in zeilen
            ]

    def satz_von(self, satz_id: uuid.UUID) -> Optional[str]:
        """Die Kennung der Person, der der Satz gehoert; None ohne Satz."""
        with self.db.get_session() as session:
            return session.execute(
                select(Satz.user_id).where(Satz.id == satz_id)
            ).scalar_one_or_none()

    def satz_loeschen(self, satz_id: uuid.UUID, user_id: str) -> bool:
        """
        Den eigenen Satz ganz loeschen, samt Sperre fuer die Startseite; die Person
        steht danach auch nicht mehr als Destillierer am Einwurf. War es der letzte
        Satz, faellt der Einwurf zurueck wie beim Leeren eines Satzes.
        """
        with self.db.get_session() as session:
            zeile = session.execute(
                select(Satz.raw_input_id).where(
                    Satz.id == satz_id, Satz.user_id == user_id
                )
            ).first()
            if zeile is None:
                return False
            einwurf = session.execute(
                select(Einwurf)
                .where(Einwurf.id == zeile.raw_input_id)
                .with_for_update()
            ).scalar_one()
            session.execute(delete(Satz).where(Satz.id == satz_id))
            session.execute(
                delete(StartseiteSperre).where(
                    StartseiteSperre.raw_input_id == einwurf.id,
                    StartseiteSperre.user_id == user_id,
                )
            )
            andere = session.execute(
                select(Satz.id).where(Satz.raw_input_id == einwurf.id).limit(1)
            ).first()
            aktuell = EinwurfStatus(einwurf.status)
            if andere is None and status_ohne_saetze(aktuell) != aktuell:
                einwurf.status = status_ohne_saetze(aktuell).value
                einwurf.destilled_by = None
            elif einwurf.destilled_by == user_id:
                einwurf.destilled_by = f"{EHEMALIGE_PERSON_KENNUNG}-{uuid.uuid4()}"
            return True

    # --- Reste eines ganz geloeschten Textes ---

    def beitrag_reste(self, content_id: uuid.UUID) -> None:
        """An Sperren des Textes Autor und Widerspruch (eigener Wortlaut) leeren."""
        with self.db.get_session() as session:
            session.execute(
                update(Sperre)
                .where(Sperre.content_id == content_id)
                .values(autor=None, widerspruch=None)
            )

    def aussage_reste(self, statement_id: uuid.UUID) -> None:
        """Kopien des Wortlauts und Zeilen, die nur an der Aussage haengen."""
        with self.db.get_session() as session:
            # Nur der kopierte Wortlaut: Die Rueckmeldung ist die einer anderen Person
            session.execute(
                update(SucheRueckmeldungZeile)
                .where(SucheRueckmeldungZeile.aussage_id == str(statement_id))
                .values(aussage_text=None)
            )
            for zeile in (
                AussageThemaZeile,
                ThemenRedaktionLeerZeile,
                ThemenStimmeZeile,
            ):
                session.execute(delete(zeile).where(zeile.statement_id == statement_id))

    def herkunft_reste(self, herkunft_id: uuid.UUID) -> None:
        with self.db.get_session() as session:
            session.execute(
                delete(HerkunftPruefungZeile).where(
                    HerkunftPruefungZeile.herkunft_id == herkunft_id
                )
            )

    # --- Bestaetigung, Zaehler, Vermerk ---

    def bestaetigung(self, user_id: str, anlass: str) -> Optional[Bestaetigung]:
        with self.db.get_session() as session:
            z = session.get(LoeschBestaetigungZeile, (user_id, anlass))
            if z is None:
                return None
            return Bestaetigung(
                z.user_id,
                z.anlass,
                z.fassung,
                z.bestaetigt_am,
                z.geloescht,
                z.behalten,
                z.stand,
            )

    def merken(
        self,
        user_id: str,
        anlass: str,
        geloescht: int,
        fassung: Optional[str] = None,
        bestaetigt_am: Optional[datetime] = None,
        behalten: int = 0,
        stand: Optional[List[str]] = None,
    ) -> None:
        """
        Die Zeile anlegen oder ersetzen; ``geloescht`` zaehlt dazu. Ohne
        ``bestaetigt_am`` (teilweise gescheitert) gilt keine Zustimmung mehr.
        """
        werte = dict(
            fassung=fassung,
            bestaetigt_am=bestaetigt_am,
            behalten=behalten,
            stand=stand,
        )
        anweisung = insert(LoeschBestaetigungZeile).values(
            user_id=user_id, anlass=anlass, geloescht=geloescht, **werte
        )
        # Nach einem ausgefuehrten Auftrag (bestaetigt, Stand geleert) beginnt die
        # Zaehlung neu
        abgeschlossen = and_(
            LoeschBestaetigungZeile.bestaetigt_am.is_not(None),
            LoeschBestaetigungZeile.stand.is_(None),
        )
        with self.db.get_session() as session:
            session.execute(
                anweisung.on_conflict_do_update(
                    index_elements=["user_id", "anlass"],
                    set_=dict(
                        werte,
                        geloescht=case(
                            (abgeschlossen, geloescht),
                            else_=LoeschBestaetigungZeile.geloescht + geloescht,
                        ),
                    ),
                )
            )

    def bestaetigung_loeschen(self, user_id: str, anlass: str) -> None:
        with self.db.get_session() as session:
            session.execute(
                delete(LoeschBestaetigungZeile).where(
                    LoeschBestaetigungZeile.user_id == user_id,
                    LoeschBestaetigungZeile.anlass == anlass,
                )
            )

    def stand_leeren(self, user_id: str, anlass: str) -> None:
        with self.db.get_session() as session:
            session.execute(
                update(LoeschBestaetigungZeile)
                .where(
                    LoeschBestaetigungZeile.user_id == user_id,
                    LoeschBestaetigungZeile.anlass == anlass,
                )
                .values(stand=None)
            )

    def admin_zaehlen(self, auftrag_id: uuid.UUID) -> None:
        anweisung = insert(LoeschAdminZaehlerZeile).values(
            auftrag_id=auftrag_id, geloescht=1
        )
        with self.db.get_session() as session:
            session.execute(
                anweisung.on_conflict_do_update(
                    index_elements=["auftrag_id"],
                    set_=dict(geloescht=LoeschAdminZaehlerZeile.geloescht + 1),
                )
            )

    def admin_zahl(self, auftrag_id: uuid.UUID) -> int:
        with self.db.get_session() as session:
            z = session.get(LoeschAdminZaehlerZeile, auftrag_id)
            return 0 if z is None else z.geloescht

    def vermerken(
        self, anlass: str, art: str, geloescht: int, auftrag_id: uuid.UUID
    ) -> None:
        with self.db.get_session() as session:
            session.add(
                LoeschVermerkZeile(
                    tag=func.current_date(),
                    anlass=anlass,
                    art=art,
                    geloescht=geloescht,
                )
            )
            session.execute(
                delete(LoeschAdminZaehlerZeile).where(
                    LoeschAdminZaehlerZeile.auftrag_id == auftrag_id
                )
            )

    def vermerke_loeschen_vor(self, grenze: date) -> int:
        with self.db.get_session() as session:
            return session.execute(
                delete(LoeschVermerkZeile).where(LoeschVermerkZeile.tag < grenze)
            ).rowcount


_repository: Optional[EigeneInhalteRepository] = None


def get_eigene_inhalte_repository() -> EigeneInhalteRepository:
    global _repository
    if _repository is None:
        _repository = EigeneInhalteRepository()
    return _repository
