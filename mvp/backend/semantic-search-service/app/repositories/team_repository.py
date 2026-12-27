"""
Repository fuer Teams: Mitgliedschaften (team_mitgliedschaften), den Zaehler der
Nummern (team_nummern), die Einwilligung "Team öffentlich am Namen zeigen"
(team_oeffentlich) und das Umbenennen eines Teams (``umbenennen``). Was gespeichert
wird und warum nicht mehr: services/team_service.py.
"""

import uuid
from dataclasses import dataclass
from datetime import date, datetime
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

from sqlalchemy import delete, func, or_, select, text, tuple_, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError

from infrastructure.database.connection import AppDatabase, get_app_database
from repositories import duell_einstellungen
from repositories.duell_einstellungen import DuellEinstellung  # noqa: F401 (API, Tests)
from repositories.einladung_repository import mit_nachweis
from domain.teams import (
    TEAM_ART_ANLASS,
    TEAM_ART_GRUPPE,
    gruppe_im_namen,
    schreibkorrektur,
)
from infrastructure.database.models import (
    EinladungZeile,
    OffeneTeamEinladungZeile,
    TeamDuellEinstellungZeile,
    TeamDuellWocheZeile,
    TeamDuellZeile,
    TeamMitgliedschaftZeile,
    TeamNummerZeile,
    TeamOeffentlichZeile,
    TeamQuestZeile,
    TeamStundeZeile,
    TeamUmbenennungZeile,
    TeamWocheZeile,
)

# Alle Tabellen, in denen der Teamname mit der Saison ein Team bezeichnet (ausser den
# Einladungen, deren Saison ``team_saison`` heisst). Wer eine neue anlegt, nimmt sie
# hier auf, sonst bleibt sie beim Umbenennen unter dem alten Namen stehen.
TEAM_TABELLEN = (
    TeamMitgliedschaftZeile,
    TeamNummerZeile,
    TeamWocheZeile,
    TeamStundeZeile,
    TeamQuestZeile,
    TeamDuellWocheZeile,
    TeamDuellEinstellungZeile,
)


class NichtEinloesbar(Exception):
    """Die Einladung zaehlt nicht mehr (abgeschaltet, abgelaufen, aufgebraucht, Team geaendert)."""


class TeamNichtGefunden(LookupError):
    """Unter diesem Namen gibt es in der Saison weder einen Teamlink noch Mitglieder."""


class NichtsZuAendern(ValueError):
    """Derselbe Name, dieselbe Teamart und (bei Gruppe) derselbe Tag der Zustimmung."""


class NeutralerNameNoetig(ValueError):
    """Nach einem Widerruf (Gruppe -> Anlass) braucht das Team einen neuen Namen."""


class GruppeNichtImNamen(ValueError):
    """Anlass -> Gruppe: Der Gruppenname steht nicht im bisherigen Namen."""


class SchreibweiseBestaetigen(ValueError):
    """Gruppe -> Gruppe als Schreibkorrektur: ohne Bestaetigung "nur Schreibweise"."""


class AndereGruppe(ValueError):
    """Ein Team nach Gruppe in einen anderen Gruppennamen: braucht neue Einwilligungen."""


class TeamNameVergeben(Exception):
    """Ein Team mit dem neuen Namen gibt es in der Saison schon."""


@dataclass(frozen=True)
class Umbenennung:
    """Ergebnis einer Umbenennung, ohne Personenbezug."""

    art_vorher: str
    mitglieder: int


class _SchonDabei(Exception):
    """Gleichzeitig beigetreten: Die Transaktion wird zurueckgerollt."""


@dataclass(frozen=True)
class Mitgliedschaft:
    id: uuid.UUID
    team_name: str
    team_motiv: Optional[str]
    saison: str
    nummer: int
    eingetreten_am: date
    # Einmaliger Hinweis nach der Umbenennung in ein Team nach Gruppe (``umbenennen``)
    umbenennung_hinweis: bool = False

    @classmethod
    def aus_zeile(cls, z) -> "Mitgliedschaft":
        return cls(
            id=z.id,
            team_name=z.team_name,
            team_motiv=z.team_motiv,
            saison=z.saison,
            nummer=z.nummer,
            eingetreten_am=z.eingetreten_am,
            umbenennung_hinweis=bool(z.umbenennung_hinweis),
        )


@dataclass(frozen=True)
class OeffentlichAntwort:
    zeigen: bool
    einwilligung_kennung: str
    beantwortet_am: datetime


class TeamRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        # Erst beim ersten Zugriff: Ohne wirksamen Schalter fragt der Dienst die
        # Datenbank nie.
        self._db = db

    @property
    def db(self) -> AppDatabase:
        if self._db is None:
            self._db = get_app_database()
        return self._db

    # --- Lesen ---------------------------------------------------------------

    def mitgliedschaft(
        self, konto: str, team_name: str, saison: str
    ) -> Optional[Mitgliedschaft]:
        with self.db.get_session() as session:
            return self._mitgliedschaft(session, konto, team_name, saison)

    @staticmethod
    def _mitgliedschaft(session, konto, team_name, saison) -> Optional[Mitgliedschaft]:
        zeile = session.execute(
            select(TeamMitgliedschaftZeile).where(
                TeamMitgliedschaftZeile.konto_kennung == konto,
                TeamMitgliedschaftZeile.team_name == team_name,
                TeamMitgliedschaftZeile.saison == saison,
            )
        ).scalar_one_or_none()
        return Mitgliedschaft.aus_zeile(zeile) if zeile is not None else None

    def mitglieder_je_team(
        self, teams: Iterable[Tuple[str, str]]
    ) -> Dict[Tuple[str, str], int]:
        """(Name, Saison) -> Zahl der Mitglieder; nur Zahlen, nie Kennungen."""
        teams = list(set(teams))
        if not teams:
            return {}
        abfrage = (
            select(
                TeamMitgliedschaftZeile.team_name,
                TeamMitgliedschaftZeile.saison,
                func.count(),
            )
            .where(
                tuple_(
                    TeamMitgliedschaftZeile.team_name, TeamMitgliedschaftZeile.saison
                ).in_(teams)
            )
            .group_by(TeamMitgliedschaftZeile.team_name, TeamMitgliedschaftZeile.saison)
        )
        with self.db.get_session() as session:
            gezaehlt = {(n, s): z for n, s, z in session.execute(abfrage).all()}
        return {t: gezaehlt.get(t, 0) for t in teams}

    def letzte_nummer(self, team_name: str, saison: str) -> int:
        with self.db.get_session() as session:
            wert = session.execute(
                select(TeamNummerZeile.letzte_nummer).where(
                    TeamNummerZeile.team_name == team_name,
                    TeamNummerZeile.saison == saison,
                )
            ).scalar_one_or_none()
            return wert or 0

    def meine(self, konto: str) -> List[Mitgliedschaft]:
        """Alle Mitgliedschaften der Person, neueste Saison und neuester Beitritt zuerst."""
        abfrage = (
            select(TeamMitgliedschaftZeile)
            .where(TeamMitgliedschaftZeile.konto_kennung == konto)
            .order_by(
                TeamMitgliedschaftZeile.saison.desc(),
                TeamMitgliedschaftZeile.eingetreten_am.desc(),
                TeamMitgliedschaftZeile.team_name,
            )
        )
        with self.db.get_session() as session:
            return [
                Mitgliedschaft.aus_zeile(z)
                for z in session.execute(abfrage).scalars().all()
            ]

    # --- Beitreten und verlassen ---------------------------------------------

    def beitreten(
        self,
        konto: str,
        team_name: str,
        team_motiv: Optional[str],
        saison: str,
        einwilligung_kennung: str,
        zeitpunkt: datetime,
        heute: date,
        code: Optional[str] = None,
    ) -> Tuple[Mitgliedschaft, bool]:
        """
        Legt die Mitgliedschaft mit der naechsten Nummer an, in einer Transaktion.
        Mit ``code`` zaehlt dieselbe Transaktion die Einloesung (nur, solange die
        Einladung aktiv ist und noch zu diesem Team gehoert; sonst NichtEinloesbar).
        Gibt es fuer Konto und ``code`` eine offene Team-Einladung (GLOSSARY.md), ist die
        Einloesung schon gezaehlt: Die Transaktion loescht die Zeile, statt zu zaehlen,
        und Ablauf und Zaehler der Einladung zaehlen nicht mehr. Die Einladung muss es
        noch geben, eingeschaltet und zu diesem Team gehoerig (sonst NichtEinloesbar, die
        Zeile bleibt).
        Ist die Person schon im Team, wird nichts gezaehlt und eine offene Zeile zu
        diesem Code geloescht: ``(vorhandene Mitgliedschaft, False)``. Gleichzeitige
        Beitritte derselben Person laufen auf den eindeutigen Schluessel und zaehlen
        hoechstens einmal. Zaehlt die Einladung nicht mehr, weil ein gleichzeitiger
        Beitritt derselben Person die letzte Einloesung oder die Zeile genommen hat, ist
        das ebenfalls "schon dabei".
        """
        try:
            with self.db.get_session() as session:
                vorhanden = self._mitgliedschaft(session, konto, team_name, saison)
                if vorhanden is not None:
                    if code is not None:
                        self._offene_verbrauchen(session, konto, code, heute)
                    return vorhanden, False
                if code is not None:
                    if self._offene_verbrauchen(session, konto, code, heute):
                        gilt = self._link_gilt(session, code, team_name, saison)
                    else:
                        gilt = self._einloesung_zaehlen(
                            session, code, team_name, saison, heute
                        )
                    if not gilt:
                        raise NichtEinloesbar()
                nummer = self._naechste_nummer(session, team_name, saison)
                eingefuegt = session.execute(
                    pg_insert(TeamMitgliedschaftZeile)
                    .values(
                        id=uuid.uuid4(),
                        konto_kennung=konto,
                        team_name=team_name,
                        team_motiv=team_motiv,
                        saison=saison,
                        nummer=nummer,
                        eingetreten_am=heute,
                        einwilligung_kennung=einwilligung_kennung,
                        einwilligung_zeitpunkt=zeitpunkt,
                    )
                    .on_conflict_do_nothing(
                        constraint="uq_team_mitgliedschaften_konto_team_saison"
                    )
                    .returning(TeamMitgliedschaftZeile.id)
                ).scalar_one_or_none()
                if eingefuegt is None:
                    # Rollt Zaehler, Einloesung und offene Zeile dieser Transaktion zurueck.
                    raise _SchonDabei()
                return (
                    Mitgliedschaft(
                        id=eingefuegt,
                        team_name=team_name,
                        team_motiv=team_motiv,
                        saison=saison,
                        nummer=nummer,
                        eingetreten_am=heute,
                    ),
                    True,
                )
        except (_SchonDabei, NichtEinloesbar):
            # Die Transaktion ist zurueckgerollt: nichts gezaehlt, keine offene Zeile
            # geloescht. Neu gelesen, was inzwischen feststeht.
            vorhanden = self.mitgliedschaft(konto, team_name, saison)
            if vorhanden is None:
                raise NichtEinloesbar()
            return vorhanden, False

    @staticmethod
    def _einloesung_zaehlen(session, code, team_name, saison, heute) -> bool:
        ergebnis = session.execute(
            update(EinladungZeile)
            .where(
                EinladungZeile.code == code,
                EinladungZeile.team_name == team_name,
                EinladungZeile.team_saison == saison,
                EinladungZeile.abgeschaltet.is_(False),
                mit_nachweis(),
                EinladungZeile.gueltig_bis >= heute,
                EinladungZeile.einloesungen < EinladungZeile.erlaubte_einloesungen,
            )
            .values(einloesungen=EinladungZeile.einloesungen + 1)
        )
        return ergebnis.rowcount == 1

    @staticmethod
    def _offene_verbrauchen(session, konto: str, code: str, heute: date) -> bool:
        """Loescht die offene Einladung; True, wenn sie noch galt."""
        gueltig_bis = session.execute(
            delete(OffeneTeamEinladungZeile)
            .where(
                OffeneTeamEinladungZeile.konto_kennung == konto,
                OffeneTeamEinladungZeile.code == code,
            )
            .returning(OffeneTeamEinladungZeile.gueltig_bis)
        ).scalar_one_or_none()
        return gueltig_bis is not None and gueltig_bis >= heute

    @staticmethod
    def _link_gilt(session, code, team_name: str, saison: str) -> bool:
        """
        Die Einladung zur offenen Zeile: noch da, eingeschaltet und zu diesem Team. Die Zeile
        bleibt bis zum Ende gesperrt (FOR SHARE), damit niemand unter einem Namen
        landet, den ein Admin gerade umbenennt (``umbenennen`` sperrt FOR UPDATE).
        """
        return (
            session.execute(
                select(EinladungZeile.id)
                .where(
                    EinladungZeile.code == code,
                    EinladungZeile.team_name == team_name,
                    EinladungZeile.team_saison == saison,
                    EinladungZeile.abgeschaltet.is_(False),
                    mit_nachweis(),
                )
                .with_for_update(read=True)
            ).first()
            is not None
        )

    @staticmethod
    def _naechste_nummer(session, team_name: str, saison: str) -> int:
        """Zaehlt den Zaehler des Teams hoch; die Zeile bleibt bis zum Ende gesperrt."""
        einfuegen = pg_insert(TeamNummerZeile).values(
            team_name=team_name, saison=saison, letzte_nummer=1
        )
        return session.execute(
            einfuegen.on_conflict_do_update(
                index_elements=[TeamNummerZeile.team_name, TeamNummerZeile.saison],
                set_={"letzte_nummer": TeamNummerZeile.letzte_nummer + 1},
            ).returning(TeamNummerZeile.letzte_nummer)
        ).scalar_one()

    def verlassen(self, konto: str, mitgliedschaft_id: uuid.UUID) -> bool:
        """Loescht die Mitgliedschaft sofort; nur die eigene. Die Nummer bleibt vergeben."""
        with self.db.get_session() as session:
            ergebnis = session.execute(
                delete(TeamMitgliedschaftZeile).where(
                    TeamMitgliedschaftZeile.id == mitgliedschaft_id,
                    TeamMitgliedschaftZeile.konto_kennung == konto,
                )
            )
            return ergebnis.rowcount == 1

    def umbenennung_hinweis_gesehen(
        self, konto: str, mitgliedschaft_id: uuid.UUID
    ) -> None:
        """Den einmaligen Hinweis nach einer Umbenennung loeschen; nur an der eigenen."""
        with self.db.get_session() as session:
            session.execute(
                update(TeamMitgliedschaftZeile)
                .where(
                    TeamMitgliedschaftZeile.id == mitgliedschaft_id,
                    TeamMitgliedschaftZeile.konto_kennung == konto,
                    TeamMitgliedschaftZeile.umbenennung_hinweis.is_(True),
                )
                .values(umbenennung_hinweis=False)
            )

    # --- Umbenennen ----------------------------------------------------------

    def umbenennen(
        self,
        saison: str,
        alt: str,
        neu: str,
        art: str,
        zustimmung_am: Optional[date],
        zeitpunkt: datetime,
        nur_schreibweise: bool = False,
    ) -> Umbenennung:
        """
        Benennt das Team (``alt``, ``saison``) in ``neu`` um, in einer Transaktion: alle
        Teamlinks des Teams (Name, Teamart und Tag der Zustimmung), alle Mitgliedschaften,
        der Zaehler der Nummern, Wochen- und Stundenzaehler und Quests. Nummern,
        Beitrittstage und Einwilligungen bleiben. Andere Saisons bleiben unberuehrt.

        Wird das Team dabei ein Team nach Gruppe unter einem anderen Namen oder aus einem
        Team nach Anlass, bekommen alle Mitglieder den einmaligen Hinweis; wird es ein
        Team nach Anlass, faellt ein noch offener Hinweis weg (er naennte die Gruppe).
        Dazu ein Nachweis in team_umbenennungen ohne Personendaten.

        NichtsZuAendern: Name, Teamart und Tag der Zustimmung bleiben gleich.
        NeutralerNameNoetig: Gruppe -> Anlass ohne neuen Namen (Widerruf).
        GruppeNichtImNamen: Anlass -> Gruppe, aber der neue Name steht normalisiert nicht
        als ganze Woerter im bisherigen (die Mitglieder stimmten nur diesem Namen zu).
        AndereGruppe: Gruppe -> Gruppe unter anderem Namen, mehr als eine
        Schreibkorrektur (normalisiert hoechstens 2 Zeichen; GLOSSARY.md "Team").
        SchreibweiseBestaetigen: Schreibkorrektur ohne ``nur_schreibweise``. Bei einer
        Schreibkorrektur sehen die Mitglieder keinen neuen Hinweis.
        TeamNichtGefunden: kein Teamlink und keine Mitgliedschaft unter ``alt``.
        TeamNameVergeben: ``neu`` gibt es in der Saison schon (irgendwo).
        """
        with self.db.get_session() as session:
            # Beide Namen der Saison sperren, in fester Reihenfolge: Zwei Umbenennungen auf
            # denselben neuen Namen oder desselben Teams laufen nacheinander.
            for name in sorted({alt, neu}):
                session.execute(
                    text("SELECT pg_advisory_xact_lock(hashtext(:schluessel))"),
                    {"schluessel": f"team-umbenennen|{saison}|{name}"},
                )
            try:
                return self._umbenennen(
                    session,
                    saison,
                    alt,
                    neu,
                    art,
                    zustimmung_am,
                    zeitpunkt,
                    nur_schreibweise,
                )
            except IntegrityError:
                # Ein Rennen mit einem Beitritt oder Link unter dem neuen Namen
                raise TeamNameVergeben(neu)

    def _umbenennen(
        self, session, saison, alt, neu, art, zustimmung_am, zeitpunkt, nur_schreibweise
    ) -> Umbenennung:
        # Die Teamlinks des Teams sperren: Eine gleichzeitige Einloesung ueber einen
        # dieser Links wartet und zaehlt danach nicht mehr fuer den alten Namen.
        links = (
            session.execute(
                select(EinladungZeile)
                .where(
                    EinladungZeile.team_name == alt,
                    EinladungZeile.team_saison == saison,
                )
                .with_for_update()
            )
            .scalars()
            .all()
        )
        mitglieder = session.execute(
            select(func.count()).where(
                TeamMitgliedschaftZeile.team_name == alt,
                TeamMitgliedschaftZeile.saison == saison,
            )
        ).scalar_one()
        if not links and not mitglieder:
            raise TeamNichtGefunden(alt)
        if neu != alt and self._name_vergeben(session, neu, saison):
            raise TeamNameVergeben(neu)
        # Ein Team nach Gruppe, wenn einer seiner Links so angelegt ist; ohne Links
        # wie bisherige_art (die letzte Umbenennung auf diesen Namen)
        if links:
            art_vorher = (
                TEAM_ART_GRUPPE
                if any(z.team_art == TEAM_ART_GRUPPE for z in links)
                else TEAM_ART_ANLASS
            )
        else:
            art_vorher = self._bisherige_art(session, alt, saison) or TEAM_ART_ANLASS
        if (
            neu == alt
            and art == art_vorher
            and (
                art == TEAM_ART_ANLASS
                or all(z.team_zustimmung_am == zustimmung_am for z in links)
            )
        ):
            raise NichtsZuAendern()
        if art_vorher == TEAM_ART_GRUPPE and art == TEAM_ART_ANLASS and neu == alt:
            raise NeutralerNameNoetig()
        if art_vorher == TEAM_ART_ANLASS and art == TEAM_ART_GRUPPE:
            if not gruppe_im_namen(neu, alt):
                raise GruppeNichtImNamen()
        if art_vorher == TEAM_ART_GRUPPE and art == TEAM_ART_GRUPPE and neu != alt:
            if not schreibkorrektur(alt, neu):
                raise AndereGruppe()
            if not nur_schreibweise:
                raise SchreibweiseBestaetigen()
        # Geerbtes "nicht ins Duell" vorher festschreiben: das umbenannte Team behaelt
        # es, und Saisons, die von dieser erben, verlieren es nicht
        duell_einstellungen.festschreiben(session, alt)
        session.execute(
            update(EinladungZeile)
            .where(
                EinladungZeile.team_name == alt,
                EinladungZeile.team_saison == saison,
            )
            .values(
                team_name=neu,
                team_art=art,
                team_zustimmung_am=(zustimmung_am if art == TEAM_ART_GRUPPE else None),
            )
        )
        for tabelle in TEAM_TABELLEN:
            session.execute(
                update(tabelle)
                .where(tabelle.team_name == alt, tabelle.saison == saison)
                .values(team_name=neu)
            )
        # Duell der Woche: der Name als Partner und in den Duellen (ohne Spalte team_name)
        session.execute(
            update(TeamDuellWocheZeile)
            .where(
                TeamDuellWocheZeile.partner == alt,
                TeamDuellWocheZeile.saison == saison,
            )
            .values(partner=neu)
        )
        for spalte in ("team_a", "team_b"):
            session.execute(
                update(TeamDuellZeile)
                .where(
                    getattr(TeamDuellZeile, spalte) == alt,
                    TeamDuellZeile.saison == saison,
                )
                .values(**{spalte: neu})
            )
        if art == TEAM_ART_GRUPPE:
            if art_vorher != TEAM_ART_GRUPPE:
                hinweis = True
            else:
                # Schreibkorrektur oder nur der Tag der Zustimmung: nichts Neues zu sagen
                hinweis = None
        else:
            hinweis = False
        if hinweis is not None:
            session.execute(
                update(TeamMitgliedschaftZeile)
                .where(
                    TeamMitgliedschaftZeile.team_name == neu,
                    TeamMitgliedschaftZeile.saison == saison,
                )
                .values(umbenennung_hinweis=hinweis)
            )
        if art == TEAM_ART_ANLASS and art_vorher == TEAM_ART_GRUPPE:
            # Kein Nachweis soll das neutrale Team mit dem Gruppennamen verbinden:
            # Eine fruehere Zeile, die den Gruppennamen als neuen Namen traegt, nennt
            # danach den neutralen.
            session.execute(
                update(TeamUmbenennungZeile)
                .where(
                    TeamUmbenennungZeile.saison == saison,
                    TeamUmbenennungZeile.neuer_name == alt,
                )
                .values(neuer_name=neu)
            )
        session.add(
            TeamUmbenennungZeile(
                id=uuid.uuid4(),
                umbenannt_am=zeitpunkt,
                saison=saison,
                neuer_name=neu,
                art_vorher=art_vorher,
                art_nachher=art,
                mitglieder=mitglieder,
            )
        )
        session.flush()
        return Umbenennung(art_vorher=art_vorher, mitglieder=mitglieder)

    def bisherige_art(self, name: str, saison: str, session=None) -> Optional[str]:
        """
        Die Teamart eines Teams, das es unter diesem Namen in dieser Saison schon gibt:
        "gruppe", wenn einer seiner Links so angelegt ist (wie beim Umbenennen); ohne
        Links die Art nach der letzten Umbenennung auf diesen Namen; sonst "anlass",
        wenn es Links oder Mitglieder hat; None fuer ein neues Team.

        Mit ``session`` (die des Schreibenden) sperrt es vorher den Namen wie
        ``umbenennen``: Pruefen und Schreiben laufen dann nicht neben einer Umbenennung
        auf diesen Namen oder einem gleichzeitigen Link nach Gruppe.
        """
        if session is not None:
            self._sperren(session, name, saison)
            return self._bisherige_art(session, name, saison)
        with self.db.get_session() as eigene:
            return self._bisherige_art(eigene, name, saison)

    def teamart_konflikt(
        self,
        session,
        neu: Optional[Tuple[str, str, str]],
        link_id: Optional[uuid.UUID] = None,
    ) -> Optional[Tuple[str, str]]:
        """
        Prueft in der schreibenden Transaktion (``session``), ob ein Link mit dem Team
        ``neu`` (Name, Saison, Art; None: ohne Team) die Teamart eines bestehenden Teams
        still aendern wuerde. ``link_id``: der Link, der sein Team wechselt (Team setzen).

        Sperrt vorher den alten und den neuen Teamnamen wie ``umbenennen`` (sortiert).
        Gibt (Art des Konflikts, Teamname) zurueck oder None. Arten:
        "gruppe_ueber_anlass", "anlass_ueber_gruppe", "letzter_gruppenlink" (der letzte
        Link eines Teams nach Gruppe mit Mitgliedern ginge weg: Danach stuende die
        Teamart nirgends mehr).
        """
        alt = None
        if link_id is not None:
            zeile = session.execute(
                select(
                    EinladungZeile.team_name,
                    EinladungZeile.team_saison,
                    EinladungZeile.team_art,
                ).where(EinladungZeile.id == link_id)
            ).first()
            if zeile is not None and zeile.team_name:
                alt = (zeile.team_name, zeile.team_saison, zeile.team_art)
        for name, saison in sorted({(t[0], t[1]) for t in (alt, neu) if t}):
            self._sperren(session, name, saison)
        if neu is not None:
            bisher = self._bisherige_art(session, neu[0], neu[1])
            if neu[2] == TEAM_ART_GRUPPE and bisher == TEAM_ART_ANLASS:
                return ("gruppe_ueber_anlass", neu[0])
            if neu[2] != TEAM_ART_GRUPPE and bisher == TEAM_ART_GRUPPE:
                return ("anlass_ueber_gruppe", neu[0])
        if (
            alt is not None
            and alt[2] == TEAM_ART_GRUPPE
            and (neu is None or neu[:2] != alt[:2])
        ):
            weitere = session.execute(
                select(EinladungZeile.id)
                .where(
                    EinladungZeile.team_name == alt[0],
                    EinladungZeile.team_saison == alt[1],
                    EinladungZeile.id != link_id,
                )
                .limit(1)
            ).first()
            mitglieder = session.execute(
                select(TeamMitgliedschaftZeile.id)
                .where(
                    TeamMitgliedschaftZeile.team_name == alt[0],
                    TeamMitgliedschaftZeile.saison == alt[1],
                )
                .limit(1)
            ).first()
            if weitere is None and mitglieder is not None:
                return ("letzter_gruppenlink", alt[0])
        return None

    @staticmethod
    def _sperren(session, name: str, saison: str) -> None:
        session.execute(
            text("SELECT pg_advisory_xact_lock(hashtext(:schluessel))"),
            {"schluessel": f"team-umbenennen|{saison}|{name}"},
        )

    @classmethod
    def _bisherige_art(cls, session, name: str, saison: str) -> Optional[str]:
        arten = set(
            session.execute(
                select(EinladungZeile.team_art).where(
                    EinladungZeile.team_name == name,
                    EinladungZeile.team_saison == saison,
                )
            ).scalars()
        )
        if TEAM_ART_GRUPPE in arten:
            return TEAM_ART_GRUPPE
        if arten:
            return TEAM_ART_ANLASS
        if not cls._name_vergeben(session, name, saison):
            return None
        # Nur noch Mitglieder: Die Teamart steht an keinem Link mehr, aber eine
        # Umbenennung in ein Team nach Gruppe haelt sie fest.
        zuletzt = session.execute(
            select(TeamUmbenennungZeile.art_nachher)
            .where(
                TeamUmbenennungZeile.saison == saison,
                TeamUmbenennungZeile.neuer_name == name,
            )
            .order_by(TeamUmbenennungZeile.umbenannt_am.desc())
            .limit(1)
        ).scalar_one_or_none()
        return zuletzt or TEAM_ART_ANLASS

    @staticmethod
    def _name_vergeben(session, name: str, saison: str) -> bool:
        if session.execute(
            select(EinladungZeile.id)
            .where(
                EinladungZeile.team_name == name, EinladungZeile.team_saison == saison
            )
            .limit(1)
        ).first():
            return True
        return any(
            session.execute(
                select(tabelle.team_name)
                .where(tabelle.team_name == name, tabelle.saison == saison)
                .limit(1)
            ).first()
            for tabelle in TEAM_TABELLEN
        )

    def konten_loeschen(self, kennungen: Sequence[str]) -> int:
        """
        Loescht alle Mitgliedschaften, offenen Team-Einladungen und die Antwort auf "Team
        öffentlich am Namen zeigen" dieser Konten, etwa nachdem die Loeschfrist nie benutzte Konten aus dem
        Realm entfernt hat. Gibt die Zahl der geloeschten Mitgliedschaften zurueck.
        """
        if not kennungen:
            return 0
        menge = set(kennungen)
        with self.db.get_session() as session:
            anzahl = session.execute(
                delete(TeamMitgliedschaftZeile).where(
                    TeamMitgliedschaftZeile.konto_kennung.in_(menge)
                )
            ).rowcount
            for tabelle in (TeamOeffentlichZeile, OffeneTeamEinladungZeile):
                session.execute(delete(tabelle).where(tabelle.konto_kennung.in_(menge)))
            return anzahl

    # --- Oeffentlich am Namen ------------------------------------------------

    def oeffentlich_lesen(self, konto: str) -> Optional[OeffentlichAntwort]:
        with self.db.get_session() as session:
            zeile = session.get(TeamOeffentlichZeile, konto)
            if zeile is None:
                return None
            return OeffentlichAntwort(
                zeigen=zeile.zeigen,
                einwilligung_kennung=zeile.einwilligung_kennung,
                beantwortet_am=zeile.beantwortet_am,
            )

    def oeffentlich_setzen(
        self, konto: str, zeigen: bool, einwilligung_kennung: str, zeitpunkt: datetime
    ) -> None:
        with self.db.get_session() as session:
            einfuegen = pg_insert(TeamOeffentlichZeile).values(
                konto_kennung=konto,
                zeigen=zeigen,
                einwilligung_kennung=einwilligung_kennung,
                beantwortet_am=zeitpunkt,
            )
            session.execute(
                einfuegen.on_conflict_do_update(
                    index_elements=[TeamOeffentlichZeile.konto_kennung],
                    set_={
                        "zeigen": einfuegen.excluded.zeigen,
                        "einwilligung_kennung": einfuegen.excluded.einwilligung_kennung,
                        "beantwortet_am": einfuegen.excluded.beantwortet_am,
                    },
                )
            )

    def oeffentliche_teams(
        self, kennungen: Sequence[str], saison: str
    ) -> Dict[str, List[Tuple[str, Optional[str]]]]:
        """
        Kennung -> [(Teamname, Motiv)] der Saison, nur fuer Personen, die "Team
        öffentlich am Namen zeigen" zugestimmt haben; neuester Beitritt zuerst.
        """
        if not kennungen:
            return {}
        abfrage = (
            select(
                TeamMitgliedschaftZeile.konto_kennung,
                TeamMitgliedschaftZeile.team_name,
                TeamMitgliedschaftZeile.team_motiv,
            )
            .join(
                TeamOeffentlichZeile,
                TeamOeffentlichZeile.konto_kennung
                == TeamMitgliedschaftZeile.konto_kennung,
            )
            .where(
                TeamOeffentlichZeile.zeigen.is_(True),
                TeamMitgliedschaftZeile.saison == saison,
                TeamMitgliedschaftZeile.konto_kennung.in_(set(kennungen)),
            )
            .order_by(
                TeamMitgliedschaftZeile.eingetreten_am.desc(),
                TeamMitgliedschaftZeile.nummer,
                TeamMitgliedschaftZeile.team_name,
            )
        )
        ergebnis: Dict[str, List[Tuple[str, Optional[str]]]] = {}
        with self.db.get_session() as session:
            for kennung, name, motiv in session.execute(abfrage).all():
                ergebnis.setdefault(kennung, []).append((name, motiv))
        return ergebnis

    # --- Duell der Woche: Admin-Einstellungen je Team -------------------------

    def duell_einstellungen(
        self, teams: Iterable[Tuple[str, str]]
    ) -> Dict[Tuple[str, str], DuellEinstellung]:
        """
        (Name, Saison) -> Einstellung; Teams ohne Einstellung fehlen (im Duell, keine
        Info). Ohne eigene Zeile in der Saison gilt die der juengsten frueheren Saison
        desselben Namens (repositories/duell_einstellungen.py): Der Widerspruch einer
        Gruppe gilt ueber die Saison hinaus (Entscheidung 10.12.2026).
        """
        teams = list(set(teams))
        if not teams:
            return {}
        with self.db.get_session() as session:
            zeilen = duell_einstellungen.zeilen(session, {n for n, _ in teams})
            beginn_je = duell_einstellungen.beginne(session)
        ergebnis = {}
        for name, saison in teams:
            einstellung = duell_einstellungen.wirksam(
                zeilen.get(name, {}), saison, beginn_je
            )
            if einstellung is not None:
                ergebnis[(name, saison)] = einstellung
        return ergebnis

    def duell_einstellung_setzen(
        self,
        name: str,
        saison: str,
        nicht_im_duell: Optional[bool],
        info_am: Optional[date],
        ab_woche: date,
    ) -> DuellEinstellung:
        """
        Setzt "nicht ins Duell" und/oder den Tag der Info (None: unveraendert, auch ein
        aus einer frueheren Saison geerbter Wert bleibt). Mit ``nicht_im_duell`` true
        verlaesst das Team das Duell sofort, auch in Saisons, die es erben: seine Zeilen und Duelle ab ``ab_woche``
        (Montag der laufenden Woche) gehen, und beim gepaarten Team steht ab dann kein
        Partner mehr (es spielt gegen die eigene Bestmarke). Fruehere Wochen bleiben.
        TeamNichtGefunden: kein Teamlink und keine Mitgliedschaft.
        """
        with self.db.get_session() as session:
            self._sperren(session, name, saison)
            if not self._team_da(session, name, saison):
                raise TeamNichtGefunden(name)
            beginn_je = duell_einstellungen.beginne(session)
            bisher = (
                duell_einstellungen.wirksam(
                    duell_einstellungen.zeilen(session, [name]).get(name, {}),
                    saison,
                    beginn_je,
                )
                or DuellEinstellung()
            )
            werte = {
                "nicht_im_duell": (
                    bisher.nicht_im_duell if nicht_im_duell is None else nicht_im_duell
                ),
                "info_am": bisher.info_am if info_am is None else info_am,
            }
            if nicht_im_duell is not None or info_am is not None:
                einfuegen = pg_insert(TeamDuellEinstellungZeile).values(
                    team_name=name, saison=saison, **werte
                )
                session.execute(
                    einfuegen.on_conflict_do_update(
                        index_elements=[
                            TeamDuellEinstellungZeile.team_name,
                            TeamDuellEinstellungZeile.saison,
                        ],
                        set_={k: getattr(einfuegen.excluded, k) for k in werte},
                    )
                )
            if nicht_im_duell:
                # Auch in Saisons, die das Haekchen jetzt erben (etwa die laufende, wenn
                # es in einer frueheren gesetzt wird), endet das Duell sofort
                jetzt = duell_einstellungen.zeilen(session, [name]).get(name, {})
                for s in duell_einstellungen.team_saisons(session, name) | {saison}:
                    e = duell_einstellungen.wirksam(jetzt, s, beginn_je)
                    if e is not None and e.nicht_im_duell:
                        self._duell_verlassen(session, name, s, ab_woche)
            zeile = session.get(TeamDuellEinstellungZeile, (name, saison))
            if zeile is None:
                return bisher
            return DuellEinstellung(bool(zeile.nicht_im_duell), zeile.info_am)

    @staticmethod
    def _duell_verlassen(session, name: str, saison: str, ab_woche: date) -> None:
        session.execute(
            delete(TeamDuellWocheZeile).where(
                TeamDuellWocheZeile.team_name == name,
                TeamDuellWocheZeile.saison == saison,
                TeamDuellWocheZeile.woche >= ab_woche,
            )
        )
        session.execute(
            update(TeamDuellWocheZeile)
            .where(
                TeamDuellWocheZeile.partner == name,
                TeamDuellWocheZeile.saison == saison,
                TeamDuellWocheZeile.woche >= ab_woche,
            )
            .values(partner=None)
        )
        session.execute(
            delete(TeamDuellZeile).where(
                TeamDuellZeile.saison == saison,
                TeamDuellZeile.woche >= ab_woche,
                or_(TeamDuellZeile.team_a == name, TeamDuellZeile.team_b == name),
            )
        )

    @staticmethod
    def _team_da(session, name: str, saison: str) -> bool:
        if session.execute(
            select(EinladungZeile.id)
            .where(
                EinladungZeile.team_name == name, EinladungZeile.team_saison == saison
            )
            .limit(1)
        ).first():
            return True
        return (
            session.execute(
                select(TeamMitgliedschaftZeile.id)
                .where(
                    TeamMitgliedschaftZeile.team_name == name,
                    TeamMitgliedschaftZeile.saison == saison,
                )
                .limit(1)
            ).first()
            is not None
        )


_repository: Optional[TeamRepository] = None


def get_team_repository() -> TeamRepository:
    global _repository
    if _repository is None:
        _repository = TeamRepository()
    return _repository
