"""
Repository fuer die Tabelle ``herkunft_pruefung``: das Ergebnis von "Herkunft pruefen"
je Herkunft mit Link (#759, services/herkunft_pruefen.py).
"""

import uuid
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Dict, Iterable, List, Optional, Tuple

from sqlalchemy import case, delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert

from domain import herkunft_einordnung
from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import HerkunftPruefungZeile
from utils.sicherer_abruf import Abrufergebnis


@dataclass(frozen=True)
class HerkunftPruefung:
    herkunft_id: uuid.UUID
    adresse: str
    ergebnis: str
    http_status: Optional[int]
    ziel: Optional[str]
    geprueft_am: datetime
    auffaellig_seit: Optional[datetime]
    # Beim Lesen abgeleitet, nicht gespeichert (domain/herkunft_einordnung.py)
    gruppe: str = herkunft_einordnung.KAPUTT


@dataclass(frozen=True)
class HerkunftPruefungStand:
    geprueft: int
    letzter_lauf: Optional[datetime]
    # Alle auffaelligen, auch ueber die Grenze der Liste hinaus
    auffaellig_gesamt: int
    auffaellig: List[HerkunftPruefung]
    # Zahl der auffaelligen je Gruppe, ueber alle (nicht nur die Liste)
    gruppen: Dict[str, int] = field(default_factory=dict)


@dataclass(frozen=True)
class ToteHerkunft:
    herkunft_id: uuid.UUID
    geprueft_am: datetime


class HerkunftPruefungRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        """``db``: eine AppDatabase; ohne Angabe die globale."""
        self.db = db if db is not None else get_app_database()

    def speichern(
        self,
        herkunft_id: uuid.UUID,
        adresse: str,
        ergebnis: str,
        http_status: Optional[int],
        ziel: Optional[str],
        geprueft_am: datetime,
        auffaellig: bool,
    ) -> None:
        """
        Ergebnis einer Herkunft festhalten. ``auffaellig_seit`` bleibt beim ersten
        auffaelligen Lauf stehen und faellt weg, sobald der Link wieder geht oder die
        Adresse sich geaendert hat.
        """
        with self.db.get_session() as session:
            einfuegen = pg_insert(HerkunftPruefungZeile).values(
                herkunft_id=herkunft_id,
                adresse=adresse,
                ergebnis=ergebnis,
                http_status=http_status,
                ziel=ziel,
                geprueft_am=geprueft_am,
                auffaellig_seit=geprueft_am if auffaellig else None,
            )
            alt = HerkunftPruefungZeile.__table__.c
            # Nur bei gleicher Adresse zaehlt der alte Zeitpunkt weiter
            seit = _seit_bei_gleicher_adresse(alt, einfuegen) if auffaellig else None
            # Fehltage beginnen von vorn, sobald der Link wieder geht oder ein anderer ist;
            # "nicht pruefbar" laesst sie stehen. Hochgezaehlt wird am Ende des Laufs.
            neu_beginnen = ergebnis in herkunft_einordnung.ERGEBNIS_GEHT
            gleich = alt.adresse == einfuegen.excluded.adresse
            session.execute(
                einfuegen.on_conflict_do_update(
                    index_elements=[HerkunftPruefungZeile.herkunft_id],
                    set_={
                        "adresse": einfuegen.excluded.adresse,
                        "ergebnis": einfuegen.excluded.ergebnis,
                        "http_status": einfuegen.excluded.http_status,
                        "ziel": einfuegen.excluded.ziel,
                        "geprueft_am": einfuegen.excluded.geprueft_am,
                        "auffaellig_seit": seit,
                        "fehltage": (
                            0 if neu_beginnen else case((gleich, alt.fehltage), else_=0)
                        ),
                        "letzter_fehltag": (
                            None
                            if neu_beginnen
                            else case((gleich, alt.letzter_fehltag), else_=None)
                        ),
                    },
                )
            )

    def fehltag_zaehlen(self, herkunft_ids: Iterable[uuid.UUID], tag: date) -> None:
        """Je Herkunft einen Fehltag mehr, hoechstens einen je Kalendertag."""
        ids = list(herkunft_ids)
        if not ids:
            return
        spalte = HerkunftPruefungZeile.letzter_fehltag
        with self.db.get_session() as session:
            session.execute(
                update(HerkunftPruefungZeile)
                .where(HerkunftPruefungZeile.herkunft_id.in_(ids))
                .where(or_(spalte.is_(None), spalte < tag))
                .values(
                    fehltage=HerkunftPruefungZeile.fehltage + 1, letzter_fehltag=tag
                )
                .execution_options(synchronize_session=False)
            )

    def fehltage_loeschen(self) -> int:
        """Zahl und Tag aller Fehltage loeschen (Schalter herkunft_zustand aus)."""
        zeile = HerkunftPruefungZeile
        with self.db.get_session() as session:
            return session.execute(
                update(zeile)
                .where(or_(zeile.fehltage != 0, zeile.letzter_fehltag.isnot(None)))
                .values(fehltage=0, letzter_fehltag=None)
                .execution_options(synchronize_session=False)
            ).rowcount

    def tote(
        self, herkunft_ids: Iterable[uuid.UUID], geprueft_ab: datetime
    ) -> List[ToteHerkunft]:
        """
        Die toten unter diesen Herkuenften (domain/herkunft_einordnung.py). Vor
        ``geprueft_ab`` gepruefte fehlen, damit kein ueberholter Stand oeffentlich bleibt.
        """
        ids = list(herkunft_ids)
        if not ids:
            return []
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(
                    HerkunftPruefungZeile.herkunft_id,
                    HerkunftPruefungZeile.ergebnis,
                    HerkunftPruefungZeile.fehltage,
                    HerkunftPruefungZeile.geprueft_am,
                )
                .where(HerkunftPruefungZeile.herkunft_id.in_(ids))
                .where(HerkunftPruefungZeile.geprueft_am >= geprueft_ab)
            ).all()
        return [
            ToteHerkunft(z.herkunft_id, z.geprueft_am)
            for z in zeilen
            if herkunft_einordnung.ist_tot(z.ergebnis, z.fehltage)
        ]

    def uebrige_loeschen(self, behalten: Iterable[uuid.UUID]) -> int:
        """Zeilen zu Herkuenften loeschen, die es nicht mehr gibt (nicht in ``behalten``)."""
        ids = list(behalten)
        with self.db.get_session() as session:
            abfrage = delete(HerkunftPruefungZeile)
            if ids:
                abfrage = abfrage.where(HerkunftPruefungZeile.herkunft_id.notin_(ids))
            return session.execute(abfrage).rowcount

    def stand(self, ok: str, hoechstens: int) -> HerkunftPruefungStand:
        """Wie viele geprueft sind, wann zuletzt, und die auffaelligen (laengste zuerst)."""
        with self.db.get_session() as session:
            geprueft, letzter, auffaellig_gesamt = session.execute(
                select(
                    func.count(HerkunftPruefungZeile.herkunft_id),
                    func.max(HerkunftPruefungZeile.geprueft_am),
                    func.count(HerkunftPruefungZeile.herkunft_id).filter(
                        HerkunftPruefungZeile.ergebnis != ok
                    ),
                )
            ).one()
            zeilen = (
                session.execute(
                    select(HerkunftPruefungZeile)
                    .where(HerkunftPruefungZeile.ergebnis != ok)
                    .order_by(
                        HerkunftPruefungZeile.auffaellig_seit.asc().nulls_last(),
                        HerkunftPruefungZeile.adresse,
                    )
                    .limit(hoechstens)
                )
                .scalars()
                .all()
            )
            return HerkunftPruefungStand(
                geprueft=geprueft or 0,
                letzter_lauf=letzter,
                auffaellig_gesamt=auffaellig_gesamt or 0,
                auffaellig=[
                    HerkunftPruefung(
                        herkunft_id=z.herkunft_id,
                        adresse=z.adresse,
                        ergebnis=z.ergebnis,
                        http_status=z.http_status,
                        ziel=z.ziel,
                        geprueft_am=z.geprueft_am,
                        auffaellig_seit=z.auffaellig_seit,
                        gruppe=herkunft_einordnung.gruppe(
                            z.ergebnis, z.http_status, z.adresse, z.ziel
                        ),
                    )
                    for z in zeilen
                ],
            )

    def geprueft_seit(
        self, ab: datetime
    ) -> Dict[uuid.UUID, Tuple[str, Abrufergebnis, datetime]]:
        """Adresse, Ergebnis und Zeitpunkt der seit ``ab`` geprueften Herkuenfte."""
        zeile = HerkunftPruefungZeile
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(
                    zeile.herkunft_id,
                    zeile.adresse,
                    zeile.ergebnis,
                    zeile.http_status,
                    zeile.ziel,
                    zeile.geprueft_am,
                ).where(zeile.geprueft_am >= ab)
            ).all()
        return {
            z.herkunft_id: (
                z.adresse,
                Abrufergebnis(z.ergebnis, z.http_status, z.ziel),
                z.geprueft_am,
            )
            for z in zeilen
        }


def _seit_bei_gleicher_adresse(alt, einfuegen):
    """auffaellig_seit beim Update: der alte Zeitpunkt, wenn es ihn gibt und die Adresse
    gleich blieb, sonst der dieses Laufs."""
    return case(
        (
            (alt.auffaellig_seit.isnot(None))
            & (alt.adresse == einfuegen.excluded.adresse),
            alt.auffaellig_seit,
        ),
        else_=einfuegen.excluded.geprueft_am,
    )


_repository: Optional[HerkunftPruefungRepository] = None


def get_herkunft_pruefung_repository() -> HerkunftPruefungRepository:
    """Die globale Instanz holen oder anlegen."""
    global _repository
    if _repository is None:
        _repository = HerkunftPruefungRepository()
    return _repository
