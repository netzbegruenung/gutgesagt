"""
Repository fuer die Tabelle ``gesehene_nutzung``: der Stand fuer die Rueckmeldung beim
Anmelden (#349).
"""

from typing import Optional

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import GeseheneNutzung


class GeseheneNutzungRepository:
    """Zuletzt gezeigte Nutzung je Kennung."""

    def __init__(self, db: Optional[AppDatabase] = None):
        """``db``: eine AppDatabase; ohne Angabe die globale."""
        self.db = db if db is not None else get_app_database()

    def schon_besucht(self, user_id: str) -> bool:
        """
        Ob es fuer die Kennung schon einen Stand gibt, also schon einen Besuch: Die
        Zeile entsteht beim ersten Besuch. Liest nur und speichert nichts; die Startseite
        laesst damit "Seit deinem letzten Besuch" beim allerersten Besuch weg (Review
        Spielgefuehl 25.11.).
        """
        with self.db.get_session() as session:
            return (
                session.execute(
                    select(GeseheneNutzung.user_id).where(
                        GeseheneNutzung.user_id == user_id
                    )
                ).first()
                is not None
            )

    def neu_seit_letztem_besuch(self, user_id: str, nutzung_jetzt: int) -> int:
        """
        Wie viele Nutzungen seit dem zuletzt gezeigten Stand dazugekommen sind;
        danach gilt ``nutzung_jetzt`` als gezeigt.

        Ohne Zeile ist der Stand 0: Alles bisher war noch nie Thema einer Rueckmeldung.

        Der Stand sinkt nie. Liegt die Nutzung darunter (ein Beitrag ist gesperrt oder
        geloescht, oder ein langsamerer Aufruf bringt eine aeltere Zahl), ist der
        Zuwachs 0 und der hoehere Stand bleibt. Sonst meldete der naechste Besuch nach
        dem Entsperren alte Nutzung als neu; dafuer bleiben nach einer Loeschung bis zu
        deren Menge neue Nutzungen unerwaehnt.

        Erst die Zeile anlegen, dann sperren: ``FOR UPDATE`` sperrt nur eine Zeile, die
        es gibt. So wartet auch beim ersten Besuch ein zweiter, gleichzeitiger auf den
        ersten, sieht dessen Stand und meldet nichts doppelt.
        """
        with self.db.get_session() as session:
            session.execute(
                insert(GeseheneNutzung)
                .values(user_id=user_id, nutzung=0)
                .on_conflict_do_nothing(index_elements=[GeseheneNutzung.user_id])
            )
            gesehen = session.execute(
                select(GeseheneNutzung.nutzung)
                .where(GeseheneNutzung.user_id == user_id)
                .with_for_update()
            ).scalar_one()
            if nutzung_jetzt <= gesehen:
                return 0
            session.execute(
                update(GeseheneNutzung)
                .where(GeseheneNutzung.user_id == user_id)
                .values(nutzung=nutzung_jetzt)
            )
            return nutzung_jetzt - gesehen

    def einwurf_stand(self, user_id: str) -> Optional[int]:
        """Der zuletzt gezeigte Stand der Einwuerfe, nur gelesen; None ohne Stand."""
        with self.db.get_session() as session:
            return session.execute(
                select(GeseheneNutzung.einwuerfe).where(
                    GeseheneNutzung.user_id == user_id
                )
            ).scalar_one_or_none()

    def neue_einwuerfe_seit_letztem_besuch(
        self, user_id: str, einwuerfe_jetzt: int
    ) -> int:
        """
        Wie viele Einwuerfe anderer seit dem zuletzt gezeigten Stand dazugekommen sind;
        danach gilt ``einwuerfe_jetzt`` als gesehen ("Seit deinem letzten Besuch").

        Ohne Stand (neue Zeile oder NULL nach der Migration) ist nichts neu: Der
        Stand wird gesetzt, und die Antwort ist 0. Sonst stuende beim ersten Mal der
        ganze Fangkorb als neu da.

        Wie bei der Nutzung sinkt der Stand nie, und die Antwort ist nie negativ.
        Werden Einwuerfe geloescht (nach 365 Tagen ohne Arbeit, mit einem Konto), faellt
        die Zahl darunter; dann bleiben bis zu deren Menge neue Einwuerfe unerwaehnt.
        """
        with self.db.get_session() as session:
            session.execute(
                insert(GeseheneNutzung)
                .values(user_id=user_id, nutzung=0, einwuerfe=None)
                .on_conflict_do_nothing(index_elements=[GeseheneNutzung.user_id])
            )
            gesehen = session.execute(
                select(GeseheneNutzung.einwuerfe)
                .where(GeseheneNutzung.user_id == user_id)
                .with_for_update()
            ).scalar_one()
            if gesehen is not None and einwuerfe_jetzt <= gesehen:
                return 0
            session.execute(
                update(GeseheneNutzung)
                .where(GeseheneNutzung.user_id == user_id)
                .values(einwuerfe=einwuerfe_jetzt)
            )
            return 0 if gesehen is None else einwuerfe_jetzt - gesehen

    def neues_echo_seit_letztem_besuch(self, user_id: str, echo_jetzt: int) -> int:
        """
        Wie oft die eigenen Beitraege seit dem zuletzt gezeigten Stand als oeffentlich
        gepostet gemeldet wurden (Wirkungs-Echo, #790); danach gilt ``echo_jetzt`` als
        gezeigt.

        Ohne Stand (neue Zeile oder NULL nach der Migration) ist der Stand 0 wie bei
        der Nutzung: Die Summe zaehlt erst seit dem Schalter, nichts davon war schon
        Thema. Wie bei der Nutzung sinkt der Stand nie, und die Antwort ist nie negativ
        (ein geloeschter Beitrag nimmt seine Summe mit).
        """
        with self.db.get_session() as session:
            session.execute(
                insert(GeseheneNutzung)
                .values(user_id=user_id, nutzung=0, echo=None)
                .on_conflict_do_nothing(index_elements=[GeseheneNutzung.user_id])
            )
            gesehen = (
                session.execute(
                    select(GeseheneNutzung.echo)
                    .where(GeseheneNutzung.user_id == user_id)
                    .with_for_update()
                ).scalar_one()
                or 0
            )
            if echo_jetzt <= gesehen:
                return 0
            session.execute(
                update(GeseheneNutzung)
                .where(GeseheneNutzung.user_id == user_id)
                .values(echo=echo_jetzt)
            )
            return echo_jetzt - gesehen

    def neues_danke_seit_letztem_besuch(self, user_id: str, danke_jetzt: int) -> int:
        """
        Wie oft sich andere seit dem zuletzt gezeigten Stand fuer die eigenen Beitraege
        bedankt haben (#791, Rundgang 28.11. Fund 8); danach gilt ``danke_jetzt`` als
        gezeigt.

        Ohne Stand (neue Zeile oder NULL nach der Migration) ist nichts neu, wie bei den
        Einwuerfen: Die Danke vor der Spalte nennt schon "Meine Beitraege", die Kachel
        soll sie nicht auf einmal als neu melden. Der Stand sinkt nie, die Antwort ist
        nie negativ (ein geloeschter Beitrag nimmt seine Summe mit).
        """
        with self.db.get_session() as session:
            session.execute(
                insert(GeseheneNutzung)
                .values(user_id=user_id, nutzung=0, danke=None)
                .on_conflict_do_nothing(index_elements=[GeseheneNutzung.user_id])
            )
            gesehen = session.execute(
                select(GeseheneNutzung.danke)
                .where(GeseheneNutzung.user_id == user_id)
                .with_for_update()
            ).scalar_one()
            if gesehen is not None and danke_jetzt <= gesehen:
                return 0
            session.execute(
                update(GeseheneNutzung)
                .where(GeseheneNutzung.user_id == user_id)
                .values(danke=danke_jetzt)
            )
            return 0 if gesehen is None else danke_jetzt - gesehen

    def zuruecksetzen(self, user_id: str) -> bool:
        """
        Den gezeigten Stand der Person verwerfen ("Mein Konto wie neu ansehen", Admin):
        Die Zeile verschwindet, der naechste Besuch gilt wieder als der erste. Beitraege,
        Punkte, Teams und Einwilligungen liegen in anderen Tabellen und bleiben.

        Gibt zurueck, ob es eine Zeile gab; ein zweiter Aufruf aendert nichts.
        """
        with self.db.get_session() as session:
            geloescht = session.execute(
                delete(GeseheneNutzung).where(GeseheneNutzung.user_id == user_id)
            ).rowcount
            return geloescht > 0


_repository: Optional[GeseheneNutzungRepository] = None


def get_gesehene_nutzung_repository() -> GeseheneNutzungRepository:
    """Die globale Instanz holen oder anlegen."""
    global _repository
    if _repository is None:
        _repository = GeseheneNutzungRepository()
    return _repository
