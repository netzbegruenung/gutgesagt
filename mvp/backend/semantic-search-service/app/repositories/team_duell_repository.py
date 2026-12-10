"""
Repository fuer das Duell der Woche (services/team_duell_service.py): die
Duell-Einwilligung an der eigenen Mitgliedschaft, der Duellwert je Team und Woche
(team_duell_wochen) und die Duelle mit ihrer gemeinsamen Liste (team_duelle).

Keine Methode schreibt eine Kennung in die Duell-Tabellen, und keine gibt fremde
Kennungen heraus: Mitgliedschaften werden nur fuer die eigene Kennung gelesen oder je
Team gezaehlt.
"""

import uuid
from dataclasses import dataclass
from datetime import date, datetime
from typing import Collection, Dict, Iterable, List, Optional, Sequence, Set, Tuple

from sqlalchemy import delete, exists, func, or_, select, text, update
from sqlalchemy.orm import aliased
from sqlalchemy.dialects.postgresql import insert as pg_insert

from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import (
    TeamDuellEinstellungZeile,
    TeamDuellWocheZeile,
    TeamDuellZeile,
    TeamMitgliedschaftZeile,
)

TeamSchluessel = Tuple[str, str]

# Fuer pg_advisory_xact_lock: nur ein Prozess paart eine Woche
_SPERRE_PAAREN = 0x6475656C6C  # "duell"


@dataclass(frozen=True)
class DuellWoche:
    """Ein Team in einer Woche: Mitglieder am Montag, Summe, Partner (None: Bestmarke)."""

    team_name: str
    woche: date
    mitglieder: int
    punkte: int
    partner: Optional[str]


@dataclass(frozen=True)
class Duell:
    team_a: str
    team_b: str
    woche: date
    thema: Optional[str]
    liste: Tuple[str, ...]
    zu: Tuple[str, ...]

    def partner_von(self, team: str) -> str:
        return self.team_b if team == self.team_a else self.team_a


@dataclass(frozen=True)
class DuellAntwort:
    """Die eigene Mitgliedschaft mit der Antwort auf die Duell-Frage."""

    mitgliedschaft_id: uuid.UUID
    team_name: str
    saison: str
    antwort: Optional[bool]
    kennung: Optional[str]


class TeamDuellRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        # Erst beim ersten Zugriff: Ohne wirksamen Schalter fragt der Dienst nie.
        self._db = db

    @property
    def db(self) -> AppDatabase:
        if self._db is None:
            self._db = get_app_database()
        return self._db

    # --- Einwilligung (nur die eigene) -----------------------------------------

    def eigene_antworten(
        self, konto: str, team_kennungen: Collection[str]
    ) -> List[DuellAntwort]:
        """Die eigenen Mitgliedschaften mit deckender Team-Einwilligung und Duell-Antwort."""
        abfrage = select(
            TeamMitgliedschaftZeile.id,
            TeamMitgliedschaftZeile.team_name,
            TeamMitgliedschaftZeile.saison,
            TeamMitgliedschaftZeile.duell_antwort,
            TeamMitgliedschaftZeile.duell_kennung,
        ).where(
            TeamMitgliedschaftZeile.konto_kennung == konto,
            TeamMitgliedschaftZeile.einwilligung_kennung.in_(list(team_kennungen)),
        )
        with self.db.get_session() as session:
            return [DuellAntwort(*zeile) for zeile in session.execute(abfrage).all()]

    def gespeicherte_ja(self, konto: str) -> List[DuellAntwort]:
        """
        Die eigenen Mitgliedschaften mit gespeichertem Ja zum Duell, aller Saisons und
        unabhaengig von Team-Einwilligung, Schalter und "nicht ins Duell": fuer den
        Widerruf jederzeit (Art. 7 Abs. 3 DSGVO).
        """
        abfrage = select(
            TeamMitgliedschaftZeile.id,
            TeamMitgliedschaftZeile.team_name,
            TeamMitgliedschaftZeile.saison,
            TeamMitgliedschaftZeile.duell_antwort,
            TeamMitgliedschaftZeile.duell_kennung,
        ).where(
            TeamMitgliedschaftZeile.konto_kennung == konto,
            TeamMitgliedschaftZeile.duell_antwort.is_(True),
        )
        with self.db.get_session() as session:
            return [DuellAntwort(*zeile) for zeile in session.execute(abfrage).all()]

    def antworten(
        self,
        konto: str,
        mitgliedschaft_id: uuid.UUID,
        ja: bool,
        kennung: Optional[str],
        zeitpunkt: Optional[datetime],
    ) -> Optional[TeamSchluessel]:
        """
        Die Duell-Antwort an der eigenen Mitgliedschaft setzen. Kennung und Zeitpunkt
        schreibt nur ein Ja; ein Nein oder Zuruecknehmen laesst die des letzten Ja als
        Nachweis stehen (Art. 7 Abs. 1 DSGVO, wie team_oeffentlich), solange die
        Mitgliedschaft besteht. Gibt das Team zurueck, None ohne eigene Mitgliedschaft
        mit dieser ID.
        """
        werte = {"duell_antwort": ja}
        if ja:
            werte.update(duell_kennung=kennung, duell_zeitpunkt=zeitpunkt)
        with self.db.get_session() as session:
            zeile = session.execute(
                update(TeamMitgliedschaftZeile)
                .where(
                    TeamMitgliedschaftZeile.id == mitgliedschaft_id,
                    TeamMitgliedschaftZeile.konto_kennung == konto,
                )
                .values(**werte)
                .returning(
                    TeamMitgliedschaftZeile.team_name, TeamMitgliedschaftZeile.saison
                )
            ).first()
            return (zeile[0], zeile[1]) if zeile else None

    def duell_teams(
        self,
        konto: str,
        saison: str,
        team_kennungen: Collection[str],
        duell_kennungen: Collection[str],
        vor: Optional[datetime] = None,
    ) -> List[str]:
        """
        Die Teams der Saison, in denen die Person dem Duell zugestimmt hat; mit ``vor``
        nur Zustimmungen davor (wer in der Woche einwilligt, zaehlt ab der naechsten).
        """
        abfrage = select(TeamMitgliedschaftZeile.team_name).where(
            TeamMitgliedschaftZeile.konto_kennung == konto,
            TeamMitgliedschaftZeile.saison == saison,
            TeamMitgliedschaftZeile.einwilligung_kennung.in_(list(team_kennungen)),
            TeamMitgliedschaftZeile.duell_antwort.is_(True),
            TeamMitgliedschaftZeile.duell_kennung.in_(list(duell_kennungen)),
        )
        if vor is not None:
            abfrage = abfrage.where(TeamMitgliedschaftZeile.duell_zeitpunkt < vor)
        with self.db.get_session() as session:
            return [n for (n,) in session.execute(abfrage).all()]

    def alle_teams(self, konto: str, saison: str) -> Set[str]:
        """Alle Teams der Person in der Saison, gleich mit welcher Einwilligung."""
        abfrage = select(TeamMitgliedschaftZeile.team_name).where(
            TeamMitgliedschaftZeile.konto_kennung == konto,
            TeamMitgliedschaftZeile.saison == saison,
        )
        with self.db.get_session() as session:
            return {n for (n,) in session.execute(abfrage).all()}

    def einwilligende_der_saison(
        self,
        saison: str,
        team_kennungen: Collection[str],
        duell_kennungen: Collection[str],
        vor: Optional[datetime] = None,
    ) -> Dict[str, int]:
        """
        Je Team der Saison die Zahl der Mitglieder mit Duell-Einwilligung (mit ``vor``
        nur davor); nur Zahlen. Teams mit "nicht ins Duell" fehlen.
        """
        bedingungen = [
            TeamMitgliedschaftZeile.saison == saison,
            TeamMitgliedschaftZeile.team_name.not_in(self._nicht_im_duell(saison)),
            TeamMitgliedschaftZeile.einwilligung_kennung.in_(list(team_kennungen)),
            TeamMitgliedschaftZeile.duell_antwort.is_(True),
            TeamMitgliedschaftZeile.duell_kennung.in_(list(duell_kennungen)),
        ]
        if vor is not None:
            bedingungen.append(TeamMitgliedschaftZeile.duell_zeitpunkt < vor)
        abfrage = (
            select(TeamMitgliedschaftZeile.team_name, func.count())
            .where(*bedingungen)
            .group_by(TeamMitgliedschaftZeile.team_name)
        )
        with self.db.get_session() as session:
            return dict(session.execute(abfrage).all())

    @staticmethod
    def _nicht_im_duell(saison: str):
        """
        Die Namen mit "nicht ins Duell" in der Saison: die eigene Zeile der Saison, ohne
        sie eine Zeile desselben Namens aus einer anderen Saison (der Widerspruch gilt
        ueber die Saison hinaus, wie TeamRepository.duell_einstellungen).
        """
        e = TeamDuellEinstellungZeile
        eigene = aliased(TeamDuellEinstellungZeile)
        return select(e.team_name).where(
            e.nicht_im_duell.is_(True),
            or_(
                e.saison == saison,
                ~exists().where(
                    eigene.team_name == e.team_name, eigene.saison == saison
                ),
            ),
        )

    def nicht_im_duell(self, saison: str) -> Set[str]:
        """Die Teams der Saison, die ein Admin auf "nicht ins Duell" gesetzt hat."""
        with self.db.get_session() as session:
            return {n for (n,) in session.execute(self._nicht_im_duell(saison)).all()}

    def motive(self, saison: str, teams: Iterable[str]) -> Dict[str, Optional[str]]:
        """Das Motiv je Team (aus irgendeiner Mitgliedschaft); keine Personen."""
        teams = list(set(teams))
        if not teams:
            return {}
        abfrage = (
            select(
                TeamMitgliedschaftZeile.team_name,
                func.max(TeamMitgliedschaftZeile.team_motiv),
            )
            .where(
                TeamMitgliedschaftZeile.saison == saison,
                TeamMitgliedschaftZeile.team_name.in_(teams),
            )
            .group_by(TeamMitgliedschaftZeile.team_name)
        )
        with self.db.get_session() as session:
            return dict(session.execute(abfrage).all())

    # --- Woche anlegen ---------------------------------------------------------

    def woche_angelegt(self, saison: str, woche: date) -> bool:
        with self.db.get_session() as session:
            return (
                session.execute(
                    select(TeamDuellWocheZeile.team_name)
                    .where(
                        TeamDuellWocheZeile.saison == saison,
                        TeamDuellWocheZeile.woche == woche,
                    )
                    .limit(1)
                ).first()
                is not None
            )

    def woche_anlegen(
        self,
        saison: str,
        woche: date,
        zeilen: Sequence[Tuple[str, int, Optional[str]]],
        duelle: Sequence[Tuple[str, str, Optional[str], Sequence[str]]],
    ) -> bool:
        """
        Die Paarung einer Woche in einer Transaktion anlegen: ``zeilen`` je Team (Name,
        Mitglieder, Partner), ``duelle`` je Paar (Team A, Team B, Thema, Liste). Unter
        einer Sperre; ist die Woche schon angelegt (anderer Prozess), aendert sich nichts
        und das Ergebnis ist False. Teams mit "nicht ins Duell" fallen unter der Sperre
        heraus, ihr Partner spielt gegen die eigene Bestmarke.
        """
        with self.db.get_session() as session:
            session.execute(
                text("SELECT pg_advisory_xact_lock(:k)"), {"k": _SPERRE_PAAREN}
            )
            schon = session.execute(
                select(TeamDuellWocheZeile.team_name)
                .where(
                    TeamDuellWocheZeile.saison == saison,
                    TeamDuellWocheZeile.woche == woche,
                )
                .limit(1)
            ).first()
            if schon is not None:
                return False
            # Unter der Sperre noch einmal: Ein Admin kann "nicht ins Duell" gesetzt
            # haben, nachdem der Dienst die Teilnehmer gelesen hat
            aus = set(session.execute(self._nicht_im_duell(saison)).scalars())
            zeilen = [
                (t, n, None if p in aus else p) for t, n, p in zeilen if t not in aus
            ]
            duelle = [d for d in duelle if d[0] not in aus and d[1] not in aus]
            for team_name, mitglieder, partner in zeilen:
                session.execute(
                    pg_insert(TeamDuellWocheZeile)
                    .values(
                        team_name=team_name,
                        saison=saison,
                        woche=woche,
                        mitglieder=mitglieder,
                        punkte=0,
                        partner=partner,
                    )
                    .on_conflict_do_nothing()
                )
            for team_a, team_b, thema, liste in duelle:
                session.execute(
                    pg_insert(TeamDuellZeile)
                    .values(
                        saison=saison,
                        woche=woche,
                        team_a=team_a,
                        team_b=team_b,
                        thema=thema,
                        liste=list(liste),
                        zu=[],
                    )
                    .on_conflict_do_nothing()
                )
            return True

    # --- Lesen -----------------------------------------------------------------

    def wochen(
        self, saison: str, teams: Iterable[str], von: date, bis: date
    ) -> List[DuellWoche]:
        """Die Wochenzeilen der Teams von ``von`` bis ``bis`` (beide eingeschlossen)."""
        teams = list(set(teams))
        if not teams:
            return []
        abfrage = (
            select(
                TeamDuellWocheZeile.team_name,
                TeamDuellWocheZeile.woche,
                TeamDuellWocheZeile.mitglieder,
                TeamDuellWocheZeile.punkte,
                TeamDuellWocheZeile.partner,
            )
            .where(
                TeamDuellWocheZeile.saison == saison,
                TeamDuellWocheZeile.team_name.in_(teams),
                TeamDuellWocheZeile.woche >= von,
                TeamDuellWocheZeile.woche <= bis,
            )
            .order_by(TeamDuellWocheZeile.woche)
        )
        with self.db.get_session() as session:
            return [DuellWoche(*zeile) for zeile in session.execute(abfrage).all()]

    def duelle(
        self, saison: str, teams: Iterable[str], von: date, bis: date
    ) -> List[Duell]:
        """Die Duelle, an denen eins der Teams beteiligt war, in diesen Wochen."""
        teams = list(set(teams))
        if not teams:
            return []
        abfrage = select(
            TeamDuellZeile.team_a,
            TeamDuellZeile.team_b,
            TeamDuellZeile.woche,
            TeamDuellZeile.thema,
            TeamDuellZeile.liste,
            TeamDuellZeile.zu,
        ).where(
            TeamDuellZeile.saison == saison,
            TeamDuellZeile.woche >= von,
            TeamDuellZeile.woche <= bis,
            or_(TeamDuellZeile.team_a.in_(teams), TeamDuellZeile.team_b.in_(teams)),
        )
        with self.db.get_session() as session:
            return [
                Duell(a, b, w, t, tuple(liste or ()), tuple(zu or ()))
                for a, b, w, t, liste, zu in session.execute(abfrage).all()
            ]

    # --- Zaehlen ---------------------------------------------------------------

    def punkte_erhoehen(
        self, saison: str, woche: date, teams: Iterable[str], punkte: int
    ) -> None:
        """Den Duellwert der Teams in der Woche erhoehen; nur vorhandene Zeilen."""
        teams = list(set(teams))
        if not teams or punkte <= 0:
            return
        with self.db.get_session() as session:
            session.execute(
                update(TeamDuellWocheZeile)
                .where(
                    TeamDuellWocheZeile.saison == saison,
                    TeamDuellWocheZeile.woche == woche,
                    TeamDuellWocheZeile.team_name.in_(teams),
                )
                .values(punkte=TeamDuellWocheZeile.punkte + punkte)
            )

    def beantwortet_vermerken(
        self, saison: str, woche: date, team: str, aussage: str
    ) -> bool:
        """
        Eine Aussage der gemeinsamen Liste des Duells von ``team`` als beantwortet
        vermerken. True, wenn sie auf der Liste stand und bis eben offen war.
        """
        with self.db.get_session() as session:
            ergebnis = session.execute(
                update(TeamDuellZeile)
                .where(
                    TeamDuellZeile.saison == saison,
                    TeamDuellZeile.woche == woche,
                    or_(TeamDuellZeile.team_a == team, TeamDuellZeile.team_b == team),
                    TeamDuellZeile.liste.any(aussage),
                    ~TeamDuellZeile.zu.any(aussage),
                )
                .values(zu=func.array_append(TeamDuellZeile.zu, aussage))
            )
            return bool(ergebnis.rowcount)

    # --- Loeschen --------------------------------------------------------------

    def loeschen_vor(self, grenze: datetime) -> int:
        """Duellwerte und Duelle der Wochen vor ``grenze`` loeschen (Loeschfristen)."""
        tag = grenze.date()
        with self.db.get_session() as session:
            n = session.execute(
                delete(TeamDuellWocheZeile).where(TeamDuellWocheZeile.woche < tag)
            ).rowcount
            n += session.execute(
                delete(TeamDuellZeile).where(TeamDuellZeile.woche < tag)
            ).rowcount
            return n


_repository: Optional[TeamDuellRepository] = None


def get_team_duell_repository() -> TeamDuellRepository:
    global _repository
    if _repository is None:
        _repository = TeamDuellRepository()
    return _repository
