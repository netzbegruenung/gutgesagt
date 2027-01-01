"""
Tabelle ``uebung_einreichungen``: eingereichte Uebungen und ihre Warteschlange
(services/uebung_einreichung_service.py).
"""

import uuid
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Sequence

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import HaeppchenZeile, UebungEinreichungZeile
from repositories.spickzettel_repository import spickzettel_loeschen_fuer_haeppchen

_Z = UebungEinreichungZeile


@dataclass(frozen=True)
class Einreichung:
    id: str
    user_id: str
    art: str
    inhalt: Dict[str, Any]
    status: str
    grund: Optional[str]
    eingereicht_am: datetime
    entschieden_am: Optional[datetime]
    vorgezogen: bool
    woche: Optional[date]


def _einreichung(z: UebungEinreichungZeile) -> Einreichung:
    return Einreichung(
        id=z.id,
        user_id=z.user_id,
        art=z.art,
        inhalt=z.inhalt,
        status=z.status,
        grund=z.grund,
        eingereicht_am=z.eingereicht_am,
        entschieden_am=z.entschieden_am,
        vorgezogen=z.vorgezogen,
        woche=z.woche,
    )


class UebungEinreichungRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        self.db = db if db is not None else get_app_database()

    def anlegen(
        self,
        user_id: str,
        art: str,
        inhalt: Dict[str, Any],
        cc0_wortlaut: Optional[str],
        hoechstens_offen: int,
    ) -> Optional[str]:
        """Die neue Kennung; None, wenn schon ``hoechstens_offen`` auf die Redaktion warten."""
        with self.db.get_session() as session:
            # Je Person nacheinander: sonst zaehlen zwei gleichzeitige Anfragen dasselbe
            session.execute(
                select(func.pg_advisory_xact_lock(func.hashtext("uebung:" + user_id)))
            )
            offen = session.execute(
                select(func.count())
                .select_from(_Z)
                .where(_Z.user_id == user_id, _Z.status == "offen")
            ).scalar_one()
            if offen >= hoechstens_offen:
                return None
            kennung = str(uuid.uuid4())
            session.add(
                _Z(
                    id=kennung,
                    user_id=user_id,
                    art=art,
                    inhalt=inhalt,
                    cc0_wortlaut=cc0_wortlaut,
                    status="offen",
                    eingereicht_am=datetime.now(timezone.utc),
                )
            )
            return kennung

    def holen(self, kennung: str) -> Optional[Einreichung]:
        with self.db.get_session() as session:
            zeile = session.get(_Z, kennung)
            return None if zeile is None else _einreichung(zeile)

    def von(self, user_id: str) -> List[Einreichung]:
        """Die eigenen, neueste zuerst."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(_Z)
                .where(_Z.user_id == user_id)
                .order_by(_Z.eingereicht_am.desc())
            ).scalars()
            return [_einreichung(z) for z in zeilen]

    def mit_status(
        self, status: str, hoechstens: int = 100, ab: int = 0
    ) -> List[Einreichung]:
        """
        Offene: aelteste zuerst. Freigegebene: in der Reihenfolge der Warteschlange.
        Erschienene: neueste zuerst. ``ab`` ueberspringt so viele (Nachladen).
        """
        reihenfolge = {
            "offen": (_Z.eingereicht_am,),
            "freigegeben": (_Z.vorgezogen.desc(), _Z.entschieden_am),
        }.get(status, (_Z.woche.desc().nulls_last(), _Z.entschieden_am.desc()))
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(_Z)
                .where(_Z.status == status)
                .order_by(*reihenfolge, _Z.id)
                .offset(ab)
                .limit(hoechstens)
            ).scalars()
            return [_einreichung(z) for z in zeilen]

    def anzahl_je_status(self) -> Dict[str, int]:
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(_Z.status, func.count()).group_by(_Z.status)
            )
            return {status: anzahl for status, anzahl in zeilen}

    def aendern(self, kennung: str, von: Sequence[str], **werte: Any) -> bool:
        """Nur, solange der Status noch einer aus ``von`` ist (sonst False)."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                update(_Z).where(_Z.id == kennung, _Z.status.in_(von)).values(**werte)
            )
            return ergebnis.rowcount == 1

    def zurueckziehen(self, kennung: str, **werte: Any) -> bool:
        """
        Freigegeben oder erschienen wieder heraus, in einer Transaktion: Die gesperrte Zeile
        kann derweil nicht nachruecken, und das Haeppchen geht mit (samt Spickzettel im
        Konto), auch wenn Admins es korrigiert haben. Ein gepflegtes, das inzwischen an seiner
        Stelle steht, bleibt. False, wenn der Status nicht passt.
        """
        with self.db.get_session() as session:
            zeile = session.execute(
                select(_Z).where(_Z.id == kennung).with_for_update()
            ).scalar_one_or_none()
            if zeile is None or zeile.status not in ("freigegeben", "erschienen"):
                return False
            if zeile.status == "erschienen" and zeile.woche is not None:
                wo = (
                    HaeppchenZeile.woche == zeile.woche,
                    HaeppchenZeile.art == zeile.art,
                )
                eingereicht = session.execute(
                    select(HaeppchenZeile.eingereicht).where(*wo).with_for_update()
                ).scalar_one_or_none()
                if eingereicht:
                    spickzettel_loeschen_fuer_haeppchen(session, zeile.woche, zeile.art)
                    session.execute(delete(HaeppchenZeile).where(*wo))
            for feld, wert in werte.items():
                setattr(zeile, feld, wert)
            return True

    def zuruecknehmen(self, kennung: str, user_id: str) -> bool:
        """Die eigene loeschen, solange sie nicht erschienen ist."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                delete(_Z).where(
                    _Z.id == kennung, _Z.user_id == user_id, _Z.status != "erschienen"
                )
            )
            return ergebnis.rowcount == 1

    def loeschen_ganz(self, kennung: str, user_id: str) -> bool:
        """
        "Ganz loeschen" beim Loeschablauf: die eigene Einreichung und, ist sie
        erschienen, auch das Haeppchen aus ihr (samt Spickzettel im Konto). False,
        wenn es die eigene nicht gibt.
        """
        with self.db.get_session() as session:
            zeile = session.execute(
                select(_Z)
                .where(_Z.id == kennung, _Z.user_id == user_id)
                .with_for_update()
            ).scalar_one_or_none()
            if zeile is None:
                return False
            if zeile.status == "erschienen" and zeile.woche is not None:
                wo = (
                    HaeppchenZeile.woche == zeile.woche,
                    HaeppchenZeile.art == zeile.art,
                )
                eingereicht = session.execute(
                    select(HaeppchenZeile.eingereicht).where(*wo).with_for_update()
                ).scalar_one_or_none()
                if eingereicht:
                    spickzettel_loeschen_fuer_haeppchen(session, zeile.woche, zeile.art)
                    session.execute(delete(HaeppchenZeile).where(*wo))
            session.delete(zeile)
            return True

    def loeschen_nicht_erschienene(self, user_id: str, session=None) -> None:
        """
        Beim Widerruf: alle Einreichungen ausser den erschienenen. Die braucht die
        Person noch, um beim Loeschablauf ueber sie zu entscheiden; sie gehen mit dem
        Ausfuehren des Loeschauftrags.
        """
        anweisung = delete(_Z).where(_Z.user_id == user_id, _Z.status != "erschienen")
        if session is not None:
            session.execute(anweisung)
            return
        with self.db.get_session() as eigene:
            eigene.execute(anweisung)

    def nachruecken(
        self, woche: date, arten: Sequence[str], freigegeben_vor: datetime
    ) -> int:
        """
        Die Warteschlange: je Art ohne Haeppchen in ``woche`` die naechste vor
        ``freigegeben_vor`` freigegebene Uebung als freigegebenes Haeppchen anlegen (ohne
        Kennung der Person). Ein vorhandenes Haeppchen, auch ein Entwurf, bleibt stehen.
        Die Zahl der neu erschienenen.
        """
        neu = 0
        with self.db.get_session() as session:
            belegt = set(
                session.execute(
                    select(HaeppchenZeile.art).where(HaeppchenZeile.woche == woche)
                ).scalars()
            )
            for art in arten:
                if art in belegt:
                    continue
                zeile = session.execute(
                    select(_Z)
                    .where(
                        _Z.status == "freigegeben",
                        _Z.art == art,
                        _Z.entschieden_am < freigegeben_vor,
                    )
                    .order_by(_Z.vorgezogen.desc(), _Z.entschieden_am)
                    .limit(1)
                    .with_for_update(skip_locked=True)
                ).scalar_one_or_none()
                if zeile is None:
                    continue
                angelegt = session.execute(
                    pg_insert(HaeppchenZeile)
                    .values(
                        woche=woche,
                        art=art,
                        inhalt=zeile.inhalt,
                        geaendert_am=func.now(),
                        freigegeben=True,
                        eingereicht=True,
                    )
                    .on_conflict_do_nothing(
                        index_elements=[HaeppchenZeile.woche, HaeppchenZeile.art]
                    )
                )
                if angelegt.rowcount == 1:
                    zeile.status = "erschienen"
                    zeile.woche = woche
                    neu += 1
        return neu

    def freigabezeiten(self, user_id: str) -> List[datetime]:
        """Wann die eigenen freigegebenen (auch erschienenen) Uebungen freigegeben wurden."""
        with self.db.get_session() as session:
            return list(
                session.execute(
                    select(_Z.entschieden_am).where(
                        _Z.user_id == user_id,
                        _Z.status.in_(("freigegeben", "erschienen")),
                    )
                ).scalars()
            )

    def loeschen_fuer_person(self, user_id: str, session=None) -> None:
        """Alle Einreichungen der Person; das erschienene Haeppchen bleibt ohne Kennung."""
        anweisung = delete(_Z).where(_Z.user_id == user_id)
        if session is not None:
            session.execute(anweisung)
            return
        with self.db.get_session() as eigene:
            eigene.execute(anweisung)

    def abgelehnte_loeschen_vor(self, grenze: datetime) -> int:
        with self.db.get_session() as session:
            return session.execute(
                delete(_Z).where(_Z.status == "abgelehnt", _Z.entschieden_am < grenze)
            ).rowcount

    def gibt_es(self) -> bool:
        with self.db.get_session() as session:
            return session.execute(select(_Z.id).limit(1)).first() is not None


_repository: Optional[UebungEinreichungRepository] = None


def get_uebung_einreichung_repository() -> UebungEinreichungRepository:
    global _repository
    if _repository is None:
        _repository = UebungEinreichungRepository()
    return _repository
