"""
Repository fuer die Tabellen ``schalter`` und ``schalter_verlauf``: Admin-Werte der
Schalter und jede Aenderung daran (#708, GLOSSARY.md "Schalter"), dazu die intern-Liste
``schalter_intern`` (Anteils-Schalter, GLOSSARY.md "intern-Liste") und die
Widerspruchsliste ``schalter_widerspruch`` (Art. 21 DSGVO, GLOSSARY.md "Widerspruchsliste").
"""

from datetime import date, datetime
from typing import Dict, FrozenSet, List, Optional, Tuple

from sqlalchemy import delete, func, insert, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import (
    SchalterInternZeile,
    SchalterVerlaufZeile,
    SchalterWiderspruchZeile,
    SchalterZeile,
)
from services.schalter_service import AN, AUS, Stufenwert


class SchalterRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        """``db``: eine AppDatabase; ohne Angabe die globale."""
        self.db = db if db is not None else get_app_database()

    def admin_werte(self) -> Dict[str, bool]:
        """Alle gespeicherten Admin-Werte; ein Schalter ohne Zeile fehlt (gilt aus)."""
        with self.db.get_session() as session:
            zeilen = session.execute(select(SchalterZeile.name, SchalterZeile.an)).all()
            return {zeile.name: zeile.an for zeile in zeilen}

    def stufen(self) -> Dict[str, Stufenwert]:
        """Alle gespeicherten Stufen; ohne Stufe (Zeilen von vor den Stufen) gilt ``an``."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(
                    SchalterZeile.name,
                    SchalterZeile.an,
                    SchalterZeile.stufe,
                    SchalterZeile.salz,
                )
            ).all()
            return {
                z.name: Stufenwert(z.stufe or (AN if z.an else AUS), z.salz)
                for z in zeilen
            }

    def eingeschaltet_am(self, name: str) -> Optional[datetime]:
        """Wann ein Admin den Schalter zuletzt eingeschaltet hat; None, wenn er aus ist."""
        with self.db.get_session() as session:
            zeile = session.execute(
                select(SchalterZeile.an, SchalterZeile.geaendert_am).where(
                    SchalterZeile.name == name
                )
            ).first()
            if zeile is None or not zeile.an:
                return None
            return zeile.geaendert_am

    def setzen(self, name: str, an: bool, admin: str) -> None:
        """Admin-Wert an oder aus setzen (Stufe "an" bzw. "aus"), siehe ``stufe_setzen``."""
        self.stufe_setzen(name, AN if an else AUS, None, admin)

    def stufe_setzen(
        self, name: str, stufe: str, salz: Optional[str], admin: str
    ) -> None:
        """
        Stufe setzen und die Aenderung im Verlauf festhalten, in einer Transaktion.
        ``an`` steht genau bei der Stufe "an". Ist die Stufe schon so, bleibt die Zeile
        in ``schalter`` (samt Zeitpunkt) stehen; der Verlauf bekommt den Eintrag trotzdem.
        """
        an = stufe == AN
        with self.db.get_session() as session:
            einfuegen = pg_insert(SchalterZeile).values(
                name=name,
                an=an,
                stufe=stufe,
                salz=salz,
                geaendert_am=func.now(),
                geaendert_von=admin,
            )
            session.execute(
                einfuegen.on_conflict_do_update(
                    index_elements=[SchalterZeile.name],
                    set_={
                        "an": einfuegen.excluded.an,
                        "stufe": einfuegen.excluded.stufe,
                        "salz": einfuegen.excluded.salz,
                        "geaendert_am": einfuegen.excluded.geaendert_am,
                        "geaendert_von": einfuegen.excluded.geaendert_von,
                    },
                    # Nur bei einem Wechsel: Ein erneutes "an" verschiebt den Tag des
                    # Einschaltens nicht (eingeschaltet_am, Datenschutzerklaerung). Eine
                    # Zeile von vor den Stufen bekommt ihre Stufe beim naechsten Setzen.
                    where=(SchalterZeile.an != einfuegen.excluded.an)
                    | SchalterZeile.stufe.is_distinct_from(einfuegen.excluded.stufe)
                    | SchalterZeile.salz.is_distinct_from(einfuegen.excluded.salz),
                )
            )
            session.execute(
                insert(SchalterVerlaufZeile).values(
                    name=name,
                    an=an,
                    stufe=stufe,
                    geaendert_am=func.now(),
                    geaendert_von=admin,
                )
            )

    def intern_kennungen(self) -> FrozenSet[str]:
        """Die Kennungen der intern-Liste."""
        with self.db.get_session() as session:
            return frozenset(
                session.execute(select(SchalterInternZeile.kennung)).scalars()
            )

    def intern_liste(self) -> List[Tuple[str, datetime]]:
        """Die intern-Liste mit dem Zeitpunkt des Eintragens, aelteste zuerst."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(
                    SchalterInternZeile.kennung, SchalterInternZeile.eingetragen_am
                ).order_by(SchalterInternZeile.eingetragen_am)
            ).all()
            return [(z.kennung, z.eingetragen_am) for z in zeilen]

    def intern_eintragen(self, kennung: str, admin: str) -> bool:
        """Eintragen; False, wenn die Kennung schon auf der Liste steht."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                pg_insert(SchalterInternZeile)
                .values(
                    kennung=kennung, eingetragen_am=func.now(), eingetragen_von=admin
                )
                .on_conflict_do_nothing(index_elements=[SchalterInternZeile.kennung])
            )
            return ergebnis.rowcount > 0

    def intern_austragen(self, kennung: str) -> bool:
        """Austragen; False, wenn die Kennung nicht auf der Liste stand."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                delete(SchalterInternZeile).where(
                    SchalterInternZeile.kennung == kennung
                )
            )
            return ergebnis.rowcount > 0

    def widerspruch_kennungen(self) -> FrozenSet[str]:
        """Die Kennungen der Widerspruchsliste."""
        with self.db.get_session() as session:
            return frozenset(
                session.execute(select(SchalterWiderspruchZeile.kennung)).scalars()
            )

    def widerspruch_liste(self) -> List[Tuple[str, date]]:
        """Die Widerspruchsliste mit dem Tag des Eingangs, aelteste zuerst."""
        with self.db.get_session() as session:
            zeilen = session.execute(
                select(
                    SchalterWiderspruchZeile.kennung,
                    SchalterWiderspruchZeile.eingegangen_am,
                ).order_by(
                    SchalterWiderspruchZeile.eingegangen_am,
                    SchalterWiderspruchZeile.kennung,
                )
            ).all()
            return [(z.kennung, z.eingegangen_am) for z in zeilen]

    def widerspruch_eintragen(
        self, kennung: str, eingegangen_am: date, admin: str
    ) -> bool:
        """Eintragen; False, wenn die Kennung schon auf der Liste steht."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                pg_insert(SchalterWiderspruchZeile)
                .values(
                    kennung=kennung,
                    eingegangen_am=eingegangen_am,
                    eingetragen_am=func.now(),
                    eingetragen_von=admin,
                )
                .on_conflict_do_nothing(
                    index_elements=[SchalterWiderspruchZeile.kennung]
                )
            )
            return ergebnis.rowcount > 0

    def widerspruch_austragen(self, kennung: str) -> bool:
        """Austragen; False, wenn die Kennung nicht auf der Liste stand."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                delete(SchalterWiderspruchZeile).where(
                    SchalterWiderspruchZeile.kennung == kennung
                )
            )
            return ergebnis.rowcount > 0

    def verlauf_loeschen_vor(self, grenze: datetime) -> int:
        """Eintraege im Verlauf loeschen, die vor der Grenze geaendert wurden.

        Der aktuelle Stand in ``schalter`` bleibt (Frist: docs/LOESCHKONZEPT.md).
        """
        with self.db.get_session() as session:
            ergebnis = session.execute(
                delete(SchalterVerlaufZeile).where(
                    SchalterVerlaufZeile.geaendert_am < grenze
                )
            )
            return ergebnis.rowcount


_repository: Optional[SchalterRepository] = None


def get_schalter_repository() -> SchalterRepository:
    """Die globale Instanz holen oder anlegen."""
    global _repository
    if _repository is None:
        _repository = SchalterRepository()
    return _repository
