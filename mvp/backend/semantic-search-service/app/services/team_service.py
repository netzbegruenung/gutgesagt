"""
Teams ueber Einladungen (GLOSSARY.md "Team").

Ein Admin gibt einer Einladung einen Teamnamen (nach Anlass, Ort oder Saison oder, als
Team nach Gruppe, nach einer Gruppe mit schriftlicher Zustimmung), ein Motiv und eine
Saison. Wer den Link oeffnet, sieht das Team und die voraussichtliche
Nummer. Gespeichert wird die Mitgliedschaft erst nach dem Knopf "Ja, speichert, dass
ich im Team X bin" (Einwilligung, domain/teams.py), mit Kennung des Wortlauts und
Zeitpunkt; bei Nein bleibt es beim Zaehlen an der Einladung wie bisher:

- ohne Konto (POST /einladungen/einloesen mit Einwilligung): Die Mitgliedschaft
  entsteht, wenn Keycloak das Konto neu angelegt hat. Gibt es zur Adresse schon ein
  Konto, entsteht keine: Sonst koennte jemand fremde Konten in Teams eintragen, und
  die Antwort bliebe trotzdem gleich.
- angemeldet (POST /einladungen/beitreten): Beitritt zaehlt gegen die erlaubten
  Einloesungen; wer schon im Team ist, bekommt seine Nummer, gezaehlt wird nichts.

Datenschutz: An der Mitgliedschaft steht nicht, ueber welche Einladung sie entstand,
nur Teamname, Motiv, Saison, Nummer und Tag. Die eigenen Teams sieht nur die Person
selbst; Admins sehen je Team nur die Zahl der Mitglieder, es gibt keine Liste, keinen
Export und keinen Abruf fremder Mitgliedschaften. "Team verlassen" loescht sofort,
ebenso die Loeschung des Kontos (mvp/scripts/manual/person_loeschen.sql).

Am Namen erscheinen Teams nur, wenn der Schalter ``teams_oeffentlich`` wirkt UND die
Person der eigenen Einwilligung "Team öffentlich am Namen zeigen" zugestimmt hat, und
nur die Teams der aktuellen Saison (services/einstellungen_service.py). Neue Teamlinks
bekommen die laufende oder naechste geplante Saison als Vorschlag (``saison_vorschlag``).

Schalter ``teams`` aus: Teamfelder werden ignoriert, Einladungen wie bisher.
"""

import uuid
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import Callable, Dict, Iterable, List, Optional, Tuple

from core.config import Settings
from core.logging import get_logger, log_pseudonym
from domain.saisons import Saison, saison_fuer_vorschlag
from domain.teams import (
    EINWILLIGUNG_KENNUNG,
    EINWILLIGUNG_GELTEND,
    OEFFENTLICH_KENNUNG,
    TEAM_ART_ANLASS,
    OEFFENTLICH_WORTLAUTE,
    wortlaut_pruefen,
)
from repositories.team_repository import (
    AndereGruppe,
    DuellEinstellung,
    GruppeNichtImNamen,
    Mitgliedschaft,
    NeutralerNameNoetig,
    NichtsZuAendern,
    SchreibweiseBestaetigen,
    NichtEinloesbar,
    OeffentlichAntwort,
    TeamNameVergeben,
    TeamNichtGefunden,
    TeamRepository,
    Umbenennung,
)
from services.einstellungen_service import aktuelle_saison, saison_vorschlag
from services.schalter_service import schalter_wirksam
from utils.utc_tag import heute_utc, wochenbeginn

logger = get_logger(__name__)

__all__ = [
    "Mitgliedschaft",
    "NichtEinloesbar",
    "Team",
    "TeamInfo",
    "TeamService",
    "TeamsAus",
    "OeffentlichAus",
    "SaisonUnbekannt",
    "NichtsZuAendern",
    "NeutralerNameNoetig",
    "AndereGruppe",
    "GruppeNichtImNamen",
    "SchreibweiseBestaetigen",
    "TeamNameVergeben",
    "TeamNichtGefunden",
    "Umbenennung",
]


class TeamsAus(Exception):
    """Der Schalter teams wirkt nicht."""


class OeffentlichAus(Exception):
    """Der Schalter teams_oeffentlich wirkt nicht."""


@dataclass(frozen=True)
class Team:
    name: str
    motiv: Optional[str]
    saison: str
    # Teamart und Tag der schriftlichen Zustimmung der Gruppenleitung stehen an der
    # Einladung, nicht an der Mitgliedschaft; sie zaehlen nicht zur Identitaet des
    # Teams (Name und Saison). Das Datum ist nur ein Nachweis fuer Admins.
    art: str = field(default=TEAM_ART_ANLASS, compare=False)
    zustimmung_am: Optional[date] = field(default=None, compare=False)
    # Die Saison per ID, wenn es sie in der Saison-Tabelle gibt (Befund 6); der Name in
    # ``saison`` ist ihre Kopie und bleibt die Identitaet des Teams.
    saison_id: Optional[uuid.UUID] = field(default=None, compare=False)


class SaisonUnbekannt(Exception):
    """Ein Teamlink nennt eine Saison, die es nicht gibt, obwohl es Saisons gibt."""

    def __init__(self, name: str):
        super().__init__(name)
        self.name = name


@dataclass(frozen=True)
class TeamInfo:
    team: Team
    mitglieder: int
    naechste_nummer: int
    # Nummer der aufrufenden Person, wenn sie schon im Team ist
    eigene_nummer: Optional[int]


def _jetzt() -> datetime:
    return datetime.now(timezone.utc)


class TeamService:
    def __init__(
        self,
        repository: TeamRepository,
        settings: Optional[Settings] = None,
        saison: Callable[[], str] = aktuelle_saison,
        uhr: Callable[[], datetime] = _jetzt,
        vorschlag: Optional[Callable[[], str]] = None,
        saisons: Optional[Callable[[], List[Saison]]] = None,
    ):
        self._repository = repository
        self._settings = settings
        self._saison = saison
        self._uhr = uhr
        # Ohne Angabe: mit eigener Saison (Tests) dieselbe, sonst die Saison-Tabelle
        self._vorschlag = vorschlag or (
            saison_vorschlag if saison is aktuelle_saison else saison
        )
        # Ohne Angabe: mit eigener Saison (Tests) keine Saison-Tabelle, sonst die echte
        self._saisons = saisons or (
            _alle_saisons if saison is aktuelle_saison else (lambda: [])
        )

    # --- Schalter --------------------------------------------------------------

    def wirksam(self) -> bool:
        return schalter_wirksam("teams", self._settings)

    def oeffentlich_wirksam(self) -> bool:
        return schalter_wirksam("teams_oeffentlich", self._settings)

    def aktuelle_saison(self) -> str:
        return self._saison()

    def saison_vorschlag(self) -> str:
        """
        Saison fuer neue Teamlinks: die laufende oder naechste geplante, sonst die
        aktuelle (services/einstellungen_service.py ``saison_vorschlag``).
        """
        return self._vorschlag()

    def team_festlegen(
        self,
        name: str,
        motiv: Optional[str],
        saison: Optional[str],
        art: str = TEAM_ART_ANLASS,
        zustimmung_am: Optional[date] = None,
    ) -> Team:
        """
        Das Team eines Teamlinks mit seiner Saison (Befund 6): ohne Angabe der
        Vorschlag. Gibt es die Saison in der Saison-Tabelle, traegt das Team ihre ID;
        gibt es Saisons, aber diese nicht, wirft SaisonUnbekannt, damit kein Team mit
        einem Namen entsteht, der nie zur aktuellen Saison wird. Ohne jede Saison gilt
        der Name wie bisher.
        """
        alle = self._saisons()
        if not saison:
            # Der Vorschlag aus derselben frischen Liste: Der gecachte Vorschlag koennte
            # kurz nach einer Umbenennung noch den alten Namen tragen.
            frisch = saison_fuer_vorschlag(alle, heute_utc()) if alle else None
            saison = frisch.name if frisch else self.saison_vorschlag()
        treffer = next((s for s in alle if s.name == saison), None)
        if treffer is None and alle:
            raise SaisonUnbekannt(saison)
        return Team(
            name,
            motiv,
            saison,
            art=art,
            zustimmung_am=zustimmung_am,
            saison_id=treffer.id if treffer else None,
        )

    # --- Einladung -------------------------------------------------------------

    def info(self, team: Team, konto: Optional[str] = None) -> TeamInfo:
        """Was die Begruessung zeigt: Mitglieder, naechste Nummer, eigene Nummer."""
        mitglieder = self._repository.mitglieder_je_team([(team.name, team.saison)])
        eigene = (
            self._repository.mitgliedschaft(konto, team.name, team.saison)
            if konto
            else None
        )
        return TeamInfo(
            team=team,
            mitglieder=mitglieder.get((team.name, team.saison), 0),
            naechste_nummer=self._repository.letzte_nummer(team.name, team.saison) + 1,
            eigene_nummer=eigene.nummer if eigene else None,
        )

    def bisherige_art(self, name: str, saison: str, session=None) -> Optional[str]:
        """
        Teamart eines schon bestehenden Teams (Links oder Mitglieder), sonst None. Mit
        ``session`` unter der Sperre des Namens (TeamRepository.bisherige_art).
        """
        return self._repository.bisherige_art(name, saison, session=session)

    def teamart_konflikt(
        self, session, neu: Optional[Team], link_id: Optional[uuid.UUID] = None
    ) -> Optional[Tuple[str, str]]:
        """TeamRepository.teamart_konflikt, mit einem Team statt eines Tupels."""
        return self._repository.teamart_konflikt(
            session,
            (neu.name, neu.saison, neu.art) if neu is not None else None,
            link_id,
        )

    def mitglieder(self, teams: Iterable[Team]) -> Dict[Tuple[str, str], int]:
        """Fuer die Admin-Liste: je Team nur die Zahl."""
        return self._repository.mitglieder_je_team((t.name, t.saison) for t in teams)

    def beitreten(
        self,
        konto: str,
        team: Team,
        code: Optional[str] = None,
        heute: Optional[date] = None,
        einwilligung_kennung: Optional[str] = None,
        nur_mit_link: bool = False,
    ) -> Tuple[Mitgliedschaft, bool]:
        """
        Speichert die Mitgliedschaft mit Einwilligung: Kennung des Wortlauts, den die
        Person gesehen hat (ohne Angabe der aktuelle, EINWILLIGUNG_KENNUNG), und
        Zeitpunkt jetzt. Nur geltende Kennungen (EINWILLIGUNG_GELTEND); eine fruehere
        wird abgelehnt wie eine unbekannte. Mit ``code`` zaehlt die Einloesung in
        derselben Transaktion (NichtEinloesbar, wenn die Einladung nicht mehr zaehlt).
        """
        if not self.wirksam():
            raise TeamsAus()
        kennung = wortlaut_pruefen(
            einwilligung_kennung or EINWILLIGUNG_KENNUNG, EINWILLIGUNG_GELTEND
        )
        mitgliedschaft, neu = self._repository.beitreten(
            konto=konto,
            team_name=team.name,
            team_motiv=team.motiv,
            saison=team.saison,
            einwilligung_kennung=kennung,
            zeitpunkt=self._uhr(),
            heute=heute or heute_utc(),
            code=code,
            nur_mit_link=nur_mit_link,
        )
        if neu:
            logger.info(f"Team joined by {log_pseudonym(konto)}")
        return mitgliedschaft, neu

    def nach_kontoanlage(
        self,
        konto: str,
        team: Team,
        einwilligung_kennung: Optional[str] = None,
        oeffentlich: bool = False,
        oeffentlich_kennung: Optional[str] = None,
    ) -> None:
        """
        Beim Einloesen mit Einwilligung, nachdem Keycloak das Konto angelegt hat. Die
        Einloesung ist schon gezaehlt. Scheitert das Speichern, bleibt das Konto; die
        Person kann ueber den Link angemeldet beitreten.
        """
        try:
            # Nur, solange es den Teamlink unter diesem Namen noch gibt: Hat ein Admin
            # das Team inzwischen umbenannt, entsteht kein Team unter dem alten Namen
            # (die Person kann angemeldet ueber den Link beitreten).
            self.beitreten(
                konto,
                team,
                einwilligung_kennung=einwilligung_kennung,
                nur_mit_link=True,
            )
            if oeffentlich and self.oeffentlich_wirksam():
                self.oeffentlich_antworten(
                    konto, True, oeffentlich_kennung or OEFFENTLICH_KENNUNG
                )
        except Exception as e:
            logger.error(
                f"Team membership after account creation failed: {type(e).__name__}"
            )

    # --- Meine Teams -----------------------------------------------------------

    def meine(self, konto: str) -> List[Mitgliedschaft]:
        """
        Die eigenen Mitgliedschaften, auch bei ausgeschaltetem Schalter: Der Widerruf
        ("Team verlassen") muss so leicht bleiben wie die Einwilligung (Art. 7 Abs. 3
        DSGVO), auch wenn keine neuen Beitritte mehr gehen.
        """
        return self._repository.meine(konto)

    def verlassen(self, konto: str, mitgliedschaft_id: uuid.UUID) -> bool:
        """Loescht sofort. Geht auch bei ausgeschaltetem Schalter (Widerruf)."""
        geloescht = self._repository.verlassen(konto, mitgliedschaft_id)
        if geloescht:
            logger.info(f"Team left by {log_pseudonym(konto)}")
        return geloescht

    def umbenennung_hinweis_gesehen(
        self, konto: str, mitgliedschaft_id: uuid.UUID
    ) -> None:
        """Der einmalige Hinweis nach einer Umbenennung ist gezeigt; danach nicht wieder."""
        self._repository.umbenennung_hinweis_gesehen(konto, mitgliedschaft_id)

    # --- Umbenennen (nur Admins) -------------------------------------------------

    def umbenennen(
        self,
        saison: str,
        alt: str,
        neu: str,
        art: str,
        zustimmung_am: Optional[date] = None,
        nur_schreibweise: bool = False,
    ) -> Umbenennung:
        """
        Ein Team (Name und Saison) umbenennen, auch mit Wechsel der Teamart (GLOSSARY.md
        "Team"): in ein Team nach Gruppe erst mit dem Tag der schriftlichen Zustimmung
        (prueft die Schnittstelle), die Mitglieder gehen mit und sehen einmal einen
        Hinweis (Jura-Nachfrage 08.12.2026); nach einem Widerruf in ein Team nach Anlass,
        die Mitglieder gehen immer mit. Nummern, Beitrittstage und Einwilligungen bleiben.
        Geht auch bei ausgeschaltetem Schalter teams, damit ein Widerruf nie an ihm haengt.

        NichtsZuAendern, TeamNichtGefunden, TeamNameVergeben (409).
        """
        ergebnis = self._repository.umbenennen(
            saison=saison,
            alt=alt,
            neu=neu,
            art=art,
            zustimmung_am=zustimmung_am,
            zeitpunkt=self._uhr(),
            nur_schreibweise=nur_schreibweise,
        )
        logger.info(
            f"Team renamed by admin: {ergebnis.art_vorher} -> {art}, "
            f"{ergebnis.mitglieder} members moved"
        )
        return ergebnis

    # --- Duell der Woche: Admin-Einstellungen je Team ---------------------------

    def duell_einstellungen(
        self, teams: Iterable[Team]
    ) -> Dict[Tuple[str, str], DuellEinstellung]:
        """Fuer die Admin-Liste: je Team "nicht ins Duell" und der Tag der Info."""
        return self._repository.duell_einstellungen((t.name, t.saison) for t in teams)

    def duell_einstellung_setzen(
        self,
        name: str,
        saison: str,
        nicht_im_duell: Optional[bool] = None,
        info_am: Optional[date] = None,
    ) -> DuellEinstellung:
        """
        "Nicht ins Duell" setzen (Widerspruch der Gruppenleitung, Jura 10.12.2026) oder
        den Tag vermerken, an dem die einmalige Info an die Gruppenleitung verschickt
        ist. Geht auch bei ausgeschaltetem Schalter team_duelle: Info und Widerspruch
        kommen vor dem Einschalten. TeamNichtGefunden (404).
        """
        einstellung = self._repository.duell_einstellung_setzen(
            name,
            saison,
            nicht_im_duell,
            info_am,
            ab_woche=wochenbeginn(self._uhr().astimezone(timezone.utc).date()),
        )
        logger.info(
            f"Team duel setting changed by admin: not in duel={einstellung.nicht_im_duell}, "
            f"info noted={einstellung.info_am is not None}"
        )
        return einstellung

    # --- Oeffentlich am Namen --------------------------------------------------

    def oeffentlich_stand(self, konto: str) -> Optional[OeffentlichAntwort]:
        return self._repository.oeffentlich_lesen(konto)

    def oeffentlich_antworten(self, konto: str, zeigen: bool, wortlaut: str) -> None:
        """
        Ja nur bei wirksamem Schalter teams_oeffentlich; ein Nein (Widerruf) geht
        immer, damit niemand an einem Schalter haengen bleibt.
        """
        wortlaut_pruefen(wortlaut, OEFFENTLICH_WORTLAUTE)
        if zeigen and not self.oeffentlich_wirksam():
            raise OeffentlichAus()
        self._repository.oeffentlich_setzen(konto, zeigen, wortlaut, self._uhr())

    def pillen(
        self, kennungen: Iterable[Optional[str]]
    ) -> Dict[str, List[Tuple[str, Optional[str]]]]:
        """
        Kennung -> [(Teamname, Motiv)] der aktuellen Saison fuer die Anzeige am Namen;
        leer, solange teams_oeffentlich nicht wirkt. Nur Personen mit Einwilligung.
        """
        if not self.oeffentlich_wirksam():
            return {}
        liste = [k for k in set(kennungen) if k]
        if not liste:
            return {}
        try:
            return self._repository.oeffentliche_teams(liste, self._saison())
        except Exception as e:
            # Lieber keine Pillen als eine fehlgeschlagene Antwort.
            logger.error(f"Public teams not loaded: {type(e).__name__}")
            return {}


_service: Optional[TeamService] = None


def _alle_saisons() -> List[Saison]:
    from services.saison_service import get_saison_service

    return get_saison_service().alle()


def get_team_service() -> TeamService:
    global _service
    if _service is None:
        from repositories.team_repository import get_team_repository

        _service = TeamService(get_team_repository())
    return _service


def team_service_setzen(service: Optional[TeamService]) -> None:
    """Fuer Tests: einen eigenen Dienst einsetzen (None: wieder aus der Datenbank)."""
    global _service
    _service = service
