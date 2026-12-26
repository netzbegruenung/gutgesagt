"""
Repository fuer Einladungen (Tabelle einladungen, #429).

Was gespeichert wird und warum nicht mehr, steht in services/einladung_service.py.
"""

import uuid
from datetime import date
from typing import Callable, List, Optional, Tuple

from sqlalchemy import delete, desc, or_, select, text, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from domain.teams import TEAM_ART_GRUPPE
from infrastructure.database.connection import get_app_database
from infrastructure.database.models import (
    EinladungZeile,
    OffeneTeamEinladungZeile,
    TeamMitgliedschaftZeile,
    TeamNummerZeile,
)
from repositories.team_fortschritt_repository import TeamFortschrittRepository


def mit_nachweis():
    """
    Bedingung fuer jede Einloesung: Ein Team nach Gruppe braucht den Tag der
    Zustimmung. Das Schreiben haelt solche Links schon abgeschaltet
    (EinladungService); hier zaehlt es auch beim Lesen, falls eine Zeile auf einem
    anderen Weg (Handarbeit, Wiederherstellung) so in die Tabelle kam.
    """
    return or_(
        EinladungZeile.team_art.is_distinct_from(TEAM_ART_GRUPPE),
        EinladungZeile.team_zustimmung_am.isnot(None),
    )


class EinladungRepository:
    # Festgeschrieben wird beim Verlassen von get_session (connection.py), nicht hier.
    def __init__(self):
        self.db = get_app_database()

    def anlegen(
        self,
        code: str,
        notiz: str,
        erlaubte_einloesungen: int,
        gueltig_bis: date,
        angelegt_am: date,
        team_name: Optional[str] = None,
        team_motiv: Optional[str] = None,
        team_saison: Optional[str] = None,
        team_saison_id: Optional[uuid.UUID] = None,
        team_art: Optional[str] = None,
        team_zustimmung_am: Optional[date] = None,
        abgeschaltet: bool = False,
        vorher: Optional[Callable[[Session], None]] = None,
    ) -> EinladungZeile:
        """``vorher`` laeuft zuerst in derselben Transaktion (Sperre und Pruefung)."""
        with self.db.get_session() as session:
            if vorher is not None:
                vorher(session)
            zeile = EinladungZeile(
                code=code,
                notiz=notiz,
                erlaubte_einloesungen=erlaubte_einloesungen,
                einloesungen=0,
                gueltig_bis=gueltig_bis,
                abgeschaltet=abgeschaltet,
                angelegt_am=angelegt_am,
                team_name=team_name,
                team_motiv=team_motiv,
                team_saison=team_saison,
                team_saison_id=team_saison_id,
                team_art=team_art,
                team_zustimmung_am=team_zustimmung_am,
            )
            session.add(zeile)
            session.flush()
            session.refresh(zeile)
            session.expunge(zeile)
            return zeile

    def alle(self) -> List[EinladungZeile]:
        """Die neuesten zuerst; am selben Tag in fester Reihenfolge."""
        abfrage = select(EinladungZeile).order_by(
            desc(EinladungZeile.angelegt_am), EinladungZeile.id
        )
        with self.db.get_session() as session:
            zeilen = session.execute(abfrage).scalars().all()
            session.expunge_all()
            return list(zeilen)

    def nach_code(self, code: str) -> Optional[EinladungZeile]:
        with self.db.get_session() as session:
            zeile = session.execute(
                select(EinladungZeile).where(EinladungZeile.code == code)
            ).scalar_one_or_none()
            if zeile is not None:
                session.expunge(zeile)
            return zeile

    def offener_teamlink(
        self, team_name: str, saison: str, heute: date
    ) -> Optional[Tuple[str, int]]:
        """
        Code und Restplaetze eines aktiven Teamlinks dieses Teams (gleicher Name, gleiche
        Saison): nicht abgeschaltet, nicht abgelaufen, nicht aufgebraucht. Bei mehreren
        der mit den meisten Restplaetzen, dann der am laengsten gueltige. Keine Notiz,
        keine Zaehler, keine anderen Links.
        """
        rest = EinladungZeile.erlaubte_einloesungen - EinladungZeile.einloesungen
        abfrage = (
            select(EinladungZeile.code, rest)
            .where(
                EinladungZeile.team_name == team_name,
                EinladungZeile.team_saison == saison,
                EinladungZeile.abgeschaltet.is_(False),
                mit_nachweis(),
                EinladungZeile.gueltig_bis >= heute,
                EinladungZeile.einloesungen < EinladungZeile.erlaubte_einloesungen,
            )
            .order_by(desc(rest), desc(EinladungZeile.gueltig_bis), EinladungZeile.id)
            .limit(1)
        )
        with self.db.get_session() as session:
            zeile = session.execute(abfrage).first()
            return (zeile[0], int(zeile[1])) if zeile is not None else None

    def schalten(
        self, einladung_id: uuid.UUID, abgeschaltet: bool
    ) -> Optional[EinladungZeile]:
        return self.aendern(einladung_id, abgeschaltet=abgeschaltet)

    # Was aendern() setzen darf; Code, Notiz und Zaehler bleiben.
    AENDERBAR = (
        "abgeschaltet",
        "erlaubte_einloesungen",
        "gueltig_bis",
        "team_name",
        "team_motiv",
        "team_saison",
        "team_saison_id",
        "team_art",
        "team_zustimmung_am",
    )

    def aendern(
        self,
        einladung_id: uuid.UUID,
        pruefen: Optional[Callable[[EinladungZeile], None]] = None,
        vorher: Optional[Callable[[Session], None]] = None,
        **werte,
    ) -> Optional[EinladungZeile]:
        """
        ``pruefen`` sieht die Zeile vor dem Aendern und bricht mit einer Ausnahme ab. Die
        Zeile ist dabei gesperrt (FOR UPDATE): Eine gleichzeitige Einloesung wartet, damit
        die Grenze "nicht unter die schon eingeloesten" auch dann haelt. ``vorher`` laeuft
        in derselben Transaktion noch vor dieser Sperre (wie beim Umbenennen erst die
        Sperre des Teamnamens, dann die Zeilen).
        """
        unbekannt = set(werte) - set(self.AENDERBAR)
        if unbekannt:
            raise ValueError(f"Not changeable: {sorted(unbekannt)}")
        with self.db.get_session() as session:
            if vorher is not None:
                vorher(session)
            zeile = session.get(EinladungZeile, einladung_id, with_for_update=True)
            if zeile is None:
                return None
            if pruefen is not None:
                pruefen(zeile)
            for spalte, wert in werte.items():
                setattr(zeile, spalte, wert)
            session.flush()
            session.refresh(zeile)
            session.expunge(zeile)
            return zeile

    def loeschen(self, einladung_id: uuid.UUID) -> Optional[bool]:
        """
        Loescht eine Einladung, die noch nie eingeloest wurde: True; eingeloest False
        (der Zaehler bleibt); unbekannt None. Die Zeile ist dabei gesperrt, damit keine
        gleichzeitige Einloesung dazwischenkommt. Bei einem Teamlink sperrt es vorher den
        Teamnamen wie "Team umbenennen" (erst Name, dann Zeile, wie dort).
        """
        with self.db.get_session() as session:
            vorab = session.get(EinladungZeile, einladung_id)
            if vorab is not None and vorab.team_name:
                session.execute(
                    text("SELECT pg_advisory_xact_lock(hashtext(:schluessel))"),
                    {
                        "schluessel": (
                            f"team-umbenennen|{vorab.team_saison}|{vorab.team_name}"
                        )
                    },
                )
                session.expire(vorab)
            zeile = session.execute(
                select(EinladungZeile)
                .where(EinladungZeile.id == einladung_id)
                .with_for_update()
            ).scalar_one_or_none()
            if zeile is None:
                return None
            if zeile.einloesungen > 0:
                return False
            team = (zeile.team_name, zeile.team_saison)
            session.delete(zeile)
            session.flush()
            if team[0] and not self._team_da(session, *team):
                # Der letzte Link eines Teams ohne Mitglieder: Das Team verschwindet,
                # seine Wochen- und Stundenzaehler, Quests und der Nummernzaehler gehen
                # mit, damit der Name nicht stehen bleibt (docs/LOESCHKONZEPT.md). Ein
                # neues Team gleichen Namens zaehlt wieder ab 1; eine alte Nummer haelt
                # niemand mehr.
                TeamFortschrittRepository(self.db).team_loeschen(*team, session=session)
                session.execute(
                    delete(TeamNummerZeile).where(
                        TeamNummerZeile.team_name == team[0],
                        TeamNummerZeile.saison == team[1],
                    )
                )
            return True

    @staticmethod
    def _team_da(session, team_name: str, saison: str) -> bool:
        for tabelle, spalte in (
            (EinladungZeile, EinladungZeile.team_saison),
            (TeamMitgliedschaftZeile, TeamMitgliedschaftZeile.saison),
        ):
            if session.execute(
                select(tabelle.id)
                .where(tabelle.team_name == team_name, spalte == saison)
                .limit(1)
            ).first():
                return True
        return False

    def einloesung_zaehlen(self, code: str, heute: date) -> bool:
        """
        Zaehlt eine Einloesung, wenn die Einladung noch aktiv ist. In einer einzigen
        UPDATE-Anweisung, damit zwei gleichzeitige Anfragen die letzte erlaubte
        Einloesung nicht beide bekommen.
        """
        with self.db.get_session() as session:
            ergebnis = session.execute(
                update(EinladungZeile)
                .where(
                    EinladungZeile.code == code,
                    EinladungZeile.abgeschaltet.is_(False),
                    mit_nachweis(),
                    EinladungZeile.gueltig_bis >= heute,
                    EinladungZeile.einloesungen < EinladungZeile.erlaubte_einloesungen,
                )
                .values(einloesungen=EinladungZeile.einloesungen + 1)
            )
            return ergebnis.rowcount == 1

    def einloesung_zuruecknehmen(self, code: str) -> None:
        """Nimmt eine gezaehlte Einloesung zurueck, wenn Keycloak scheiterte."""
        with self.db.get_session() as session:
            session.execute(
                update(EinladungZeile)
                .where(
                    EinladungZeile.code == code,
                    EinladungZeile.einloesungen > 0,
                )
                .values(einloesungen=EinladungZeile.einloesungen - 1)
            )

    # --- Offene Team-Einladungen (GLOSSARY.md) ----------------------------------

    def offene_einladung_anlegen(
        self, konto: str, code: str, gueltig_bis: date
    ) -> None:
        """Je Konto und Code eine Zeile; dieselbe noch einmal erneuert den Tag."""
        einfuegen = pg_insert(OffeneTeamEinladungZeile).values(
            konto_kennung=konto, code=code, gueltig_bis=gueltig_bis
        )
        with self.db.get_session() as session:
            session.execute(
                einfuegen.on_conflict_do_update(
                    index_elements=[
                        OffeneTeamEinladungZeile.konto_kennung,
                        OffeneTeamEinladungZeile.code,
                    ],
                    set_={"gueltig_bis": gueltig_bis},
                )
            )

    def offene_codes(self, konto: str, heute: date) -> List[str]:
        """Codes der offenen Einladungen des Kontos, die naechste Frist zuerst."""
        abfrage = (
            select(OffeneTeamEinladungZeile.code)
            .where(
                OffeneTeamEinladungZeile.konto_kennung == konto,
                OffeneTeamEinladungZeile.gueltig_bis >= heute,
            )
            .order_by(
                OffeneTeamEinladungZeile.gueltig_bis, OffeneTeamEinladungZeile.code
            )
        )
        with self.db.get_session() as session:
            return list(session.execute(abfrage).scalars().all())

    def offene_einladung_loeschen(self, konto: str, code: str) -> None:
        with self.db.get_session() as session:
            session.execute(
                delete(OffeneTeamEinladungZeile).where(
                    OffeneTeamEinladungZeile.konto_kennung == konto,
                    OffeneTeamEinladungZeile.code == code,
                )
            )

    def offene_einladungen_loeschen_vor(self, heute: date) -> int:
        """Fuer die Loeschfristen: Zeilen, deren letzter Tag vor ``heute`` liegt."""
        with self.db.get_session() as session:
            return session.execute(
                delete(OffeneTeamEinladungZeile).where(
                    OffeneTeamEinladungZeile.gueltig_bis < heute
                )
            ).rowcount


_repository: Optional[EinladungRepository] = None


def get_einladung_repository() -> EinladungRepository:
    global _repository
    if _repository is None:
        _repository = EinladungRepository()
    return _repository
