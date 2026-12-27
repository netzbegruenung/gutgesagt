"""
Einladungen (#429): Ein Admin legt im Admin-Dashboard eine Einladung an (Notiz, Zahl
erlaubter Einloesungen, letzter gueltiger Tag), und wer den Link hat, legt damit selbst ein
Konto im Realm von Gut gesagt an. Gruppenlink und persoenlicher Link sind derselbe
Mechanismus, nur mit anderen Zahlen.

Ablauf beim Einloesen: die Einloesung zaehlen (atomar in der Datenbank, nur solange
die Einladung aktiv ist), dann das Konto mit Vor- und Nachname ueber die
Keycloak-Admin-Schnittstelle anlegen; Keycloak schickt die Mail "Passwort festlegen",
deren Link auch die Adresse bestaetigt. Scheitert Keycloak, wird die
Einloesung zurueckgenommen. Gibt es zur Adresse schon ein Konto, bleibt sie gezaehlt:
Der Zaehler zaehlt Einloesungen, nicht angelegte Konten. Wuerde sie zurueckgenommen,
verriete /pruefen danach, dass die Adresse ein Konto hat (etwa bei einem persoenlichen
Link mit einer fremden Adresse). Auch eine Adresse mit Tippfehler zaehlt; das Konto
entsteht dann fuer sie, und die Mail geht dorthin.

Datenschutz: Am Konto steht dauerhaft nicht, ueber welche Einladung es entstand, und an
der Einladung keine Mail-Adresse, nur der Zaehler. Sonst liesse sich aus einer Einladung
etwa fuer eine bestimmte Gruppe die Zugehoerigkeit einer Person ableiten (Art. 9
DSGVO). Keycloak bekommt deshalb nie den Code, die Datenbank weder Mail-Adresse noch
Namen, und keine Logzeile nennt eines davon.

Teams (services/team_service.py): Eine Einladung kann zu einem Team gehoeren. Beim
Einloesen entsteht weder Mitgliedschaft noch Einwilligung; gefragt wird erst im
angemeldeten Konto. Damit die Frage auf jedem Geraet kommt, haengt an einem dabei neu
angelegten Konto befristet die offene Team-Einladung (GLOSSARY.md, ADR 0008): Kennung,
Code und letzter Tag. An ein Konto, das es schon gab, wird nichts geschrieben, sonst
haengte eine fremde Person ihm einen Gruppenbezug an. Die Mitgliedschaft traegt nicht,
ueber welche Einladung sie entstand. Ohne wirksamen Schalter ``teams`` werden
Teamfelder ignoriert.
"""

import enum
import secrets
import uuid
from dataclasses import dataclass
from datetime import date, timedelta
from typing import List, Optional, Tuple

from core.fehler import Validierungsfehler
from core.logging import get_logger
from domain.teams import TEAM_ART_ANLASS, TEAM_ART_GRUPPE
from domain.interfaces.konten_im_realm import (
    IKontenImRealm,
    KontoErgebnis,
)
from repositories.einladung_repository import EinladungRepository
from services.team_service import (
    Mitgliedschaft,
    NichtEinloesbar,
    Team,
    TeamInfo,
    TeamService,
    TeamsAus,
)
from utils.utc_tag import heute_utc

logger = get_logger(__name__)

NOTIZ_MAX = 200
EINLOESUNGEN_MAX = 1000
# Laenger als ein Jahr gilt keine Einladung; wer mehr braucht, legt eine neue an.
GUELTIG_TAGE_MAX = 366
# 16 Bytes Zufall, URL-sicher kodiert: 22 Zeichen, nicht zu erraten.
CODE_BYTES = 16
# So viele Tage nach dem Einloesen wird noch gefragt (ADR 0008); heute plus diese Zahl ist
# der letzte Tag. Nach Tagen, damit an der Zeile kein Zeitpunkt steht. Die Texte sagen
# "hoechstens 14 Tage".
OFFENE_EINLADUNG_TAGE = 14


class EinladungUngueltig(Exception):
    """Den Code gibt es nicht, oder die Einladung ist abgeschaltet, abgelaufen oder aufgebraucht."""


class EinloesenNichtEingerichtet(Exception):
    """Kein Zugang zur Keycloak-Admin-Schnittstelle konfiguriert."""


class KontoAnlegenFehlgeschlagen(Exception):
    """Keycloak hat das Konto nicht angelegt oder die Mail nicht verschickt."""


class KeinEigenesTeam(Exception):
    """Die Mitgliedschaft gibt es nicht oder sie gehoert nicht der aufrufenden Person."""


# Ab so vielen freien Plaetzen heisst ein Teamlink fuer Mitglieder "viele", darunter
# "wenige". Mitglieder sehen nie die genaue Zahl (Jura-Kurzpruefung 28.11.2026, PR #884):
# Sie waere ein Live-Zaehler der Beitritte, und wer den Link einer bestimmten Person
# gibt, saehe an "7 -> 6", dass sie beigetreten ist (Art. 9 DSGVO, "Das siehst nur du").
WENIGE_PLAETZE_UNTER = 10
PLAETZE_VIELE = "viele"
PLAETZE_WENIGE = "wenige"


def plaetze_stufe(restplaetze: int) -> str:
    """Nur die Stufe nach aussen: "viele" ab WENIGE_PLAETZE_UNTER, sonst "wenige"."""
    return PLAETZE_VIELE if restplaetze >= WENIGE_PLAETZE_UNTER else PLAETZE_WENIGE


@dataclass(frozen=True)
class OffenerTeamlink:
    """
    Was ein Mitglied von einem Teamlink seines Teams sieht: nur Code und die Stufe der
    freien Plaetze ("viele" oder "wenige"), nie die Zahl.
    """

    code: str
    plaetze: str


class AenderungUngueltig(Validierungsfehler):
    """Erlaubte Einloesungen oder letzter Tag ausserhalb der Grenzen; der Text sagt, warum."""


class EinladungSchonEingeloest(Exception):
    """Loeschen geht nur, solange niemand die Einladung eingeloest hat."""


class EinladungOhneTeam(Exception):
    """Die Einladung gehoert zu keinem Team (oder der Schalter teams wirkt nicht)."""


def gruppe_ueber_anlass(name: str) -> str:
    return (
        f"Ein Team „{name}“ nach Anlass, Ort oder Saison gibt es in dieser Saison "
        "schon. Zum Team nach Gruppe wird es nur über „Team umbenennen“ an einem seiner "
        "Links; sonst einen anderen Namen wählen."
    )


def anlass_ueber_gruppe(name: str) -> str:
    return (
        f"Der Name „{name}“ gehört in dieser Saison zu einem Team nach Gruppe. Als "
        "„Team nach Gruppe“ mit dem Tag der Zustimmung anlegen; zum Team nach Anlass "
        "wird es nur über „Team umbenennen“ mit neutralem Namen."
    )


def letzter_gruppenlink(name: str) -> str:
    return (
        f"Das ist der letzte Link des Teams „{name}“ nach Gruppe, und es hat "
        "Mitglieder. Ohne ihn stünde nirgends mehr, dass es nach der Gruppe benannt "
        "ist. Den Link abschalten oder beenden statt das Team zu ändern."
    )


_TEAMART_TEXTE = {
    "gruppe_ueber_anlass": gruppe_ueber_anlass,
    "anlass_ueber_gruppe": anlass_ueber_gruppe,
    "letzter_gruppenlink": letzter_gruppenlink,
}


LETZTER_TAG_VERGANGEN = (
    "Der letzte Tag darf nicht in der Vergangenheit liegen. Zum Beenden: Jetzt beenden."
)

# Ein Team nach Gruppe ohne Tag der Zustimmung: vorbereitet, bleibt abgeschaltet. Die
# Begruessung sagt "mit Zustimmung der Gruppe"; vorher darf der Link nicht wirken
# (GLOSSARY "Team", Bedingung 2; Jura 08.12.: Verteilen erst nach Zustimmung).
OHNE_ZUSTIMMUNG_NUR_ABGESCHALTET = (
    "Ein Team nach Gruppe ohne Tag der Zustimmung bleibt abgeschaltet. Erst den Tag "
    "der schriftlichen Zustimmung eintragen, dann einschalten."
)
ZUSTIMMUNG_NUR_BEI_GRUPPE = (
    "Einen Tag der Zustimmung gibt es nur bei einem Team nach Gruppe."
)
ZUSTIMMUNG_SCHON_DA = (
    "Der Tag der Zustimmung ist schon eingetragen. Er bleibt als Nachweis stehen."
)
ZUSTIMMUNG_IN_DER_ZUKUNFT = "Das Datum der Zustimmung liegt in der Zukunft."

# Fuer aendern(): Team nicht anfassen.
UNVERAENDERT = object()


def _ohne_zustimmung_eingeschaltet(
    abgeschaltet: bool, team_art: Optional[str], zustimmung_am: Optional[date]
) -> bool:
    return not abgeschaltet and team_art == TEAM_ART_GRUPPE and zustimmung_am is None


class EinladungZustand(str, enum.Enum):
    AKTIV = "aktiv"
    ABGESCHALTET = "abgeschaltet"
    ABGELAUFEN = "abgelaufen"
    AUFGEBRAUCHT = "aufgebraucht"


@dataclass(frozen=True)
class Einladung:
    id: uuid.UUID
    code: str
    notiz: str
    erlaubte_einloesungen: int
    einloesungen: int
    gueltig_bis: date
    abgeschaltet: bool
    angelegt_am: date
    team_name: Optional[str] = None
    team_motiv: Optional[str] = None
    team_saison: Optional[str] = None
    # Die Saison per ID (Befund 6); leer bei Links ohne passende Saison.
    team_saison_id: Optional[uuid.UUID] = None
    # "anlass" oder "gruppe" (domain/teams.py TEAM_ARTEN); leer bei Einladungen
    # von vor dieser Spalte, dann gilt "anlass".
    team_art: Optional[str] = None
    # Tag der schriftlichen Zustimmung der Gruppenleitung, nur bei "gruppe"
    team_zustimmung_am: Optional[date] = None

    @classmethod
    def aus_zeile(cls, z) -> "Einladung":
        return cls(
            id=z.id,
            code=z.code,
            notiz=z.notiz,
            erlaubte_einloesungen=z.erlaubte_einloesungen,
            einloesungen=z.einloesungen,
            gueltig_bis=z.gueltig_bis,
            abgeschaltet=z.abgeschaltet,
            angelegt_am=z.angelegt_am,
            team_name=getattr(z, "team_name", None),
            team_motiv=getattr(z, "team_motiv", None),
            team_saison=getattr(z, "team_saison", None),
            team_saison_id=getattr(z, "team_saison_id", None),
            team_art=getattr(z, "team_art", None),
            team_zustimmung_am=getattr(z, "team_zustimmung_am", None),
        )

    @property
    def team(self) -> Optional[Team]:
        """Das Team, wie es an der Einladung steht (ohne Blick auf den Schalter)."""
        if not self.team_name or not self.team_saison:
            return None
        return Team(
            self.team_name,
            self.team_motiv,
            self.team_saison,
            art=self.team_art or TEAM_ART_ANLASS,
            zustimmung_am=self.team_zustimmung_am,
            saison_id=self.team_saison_id,
        )

    def zustand(self, heute: Optional[date] = None) -> EinladungZustand:
        """Nur eine aktive Einladung laesst sich einloesen."""
        if self.abgeschaltet:
            return EinladungZustand.ABGESCHALTET
        if self.gueltig_bis < (heute or heute_utc()):
            return EinladungZustand.ABGELAUFEN
        if self.einloesungen >= self.erlaubte_einloesungen:
            return EinladungZustand.AUFGEBRAUCHT
        return EinladungZustand.AKTIV


@dataclass(frozen=True)
class OffeneEinladung:
    """Eine offene Team-Einladung mit dem, was die Frage "Ins Team?" braucht."""

    code: str
    info: TeamInfo


class EinladungService:
    def __init__(
        self,
        repository: EinladungRepository,
        konten: Optional[IKontenImRealm],
        teams: Optional[TeamService] = None,
    ):
        self._repository = repository
        self._konten = konten
        self._teams = teams

    @property
    def einloesen_eingerichtet(self) -> bool:
        return self._konten is not None

    @property
    def teams_wirksam(self) -> bool:
        return self._teams is not None and self._teams.wirksam()

    @property
    def teams(self) -> Optional[TeamService]:
        return self._teams

    def team(self, einladung: Einladung) -> Optional[Team]:
        """Das Team der Einladung, nur bei wirksamem Schalter teams."""
        return einladung.team if self.teams_wirksam else None

    def anlegen(
        self,
        notiz: str,
        erlaubte_einloesungen: int,
        gueltig_bis: date,
        heute: Optional[date] = None,
        team: Optional[Team] = None,
        abgeschaltet: bool = False,
    ) -> Einladung:
        """
        Ohne wirksamen Schalter teams wird ``team`` ignoriert. ``abgeschaltet``: vorbereiten
        und spaeter einschalten. Ein Team nach Gruppe ohne Tag der Zustimmung geht nur so.
        """
        team = team if self.teams_wirksam else None
        spalten = _team_spalten(team)
        if _ohne_zustimmung_eingeschaltet(
            abgeschaltet, spalten["team_art"], spalten["team_zustimmung_am"]
        ):
            raise AenderungUngueltig(OHNE_ZUSTIMMUNG_NUR_ABGESCHALTET)
        sperre = self._teamart_passt(team) if team is not None else None
        zeile = self._repository.anlegen(
            code=secrets.token_urlsafe(CODE_BYTES),
            notiz=notiz,
            erlaubte_einloesungen=erlaubte_einloesungen,
            gueltig_bis=gueltig_bis,
            angelegt_am=heute or heute_utc(),
            abgeschaltet=abgeschaltet,
            **spalten,
            **({"vorher": sperre} if sperre else {}),
        )
        return Einladung.aus_zeile(zeile)

    def loeschen(self, einladung_id: uuid.UUID) -> bool:
        """
        Loescht eine nie eingeloeste Einladung samt Notiz und Team, etwa einen
        vorbereiteten Teamlink, wenn die Gruppe ablehnt oder bis zur Frist nicht
        antwortet (Jura 08.12.2026). False: unbekannt. Eingeloeste bleiben
        (EinladungSchonEingeloest); sie lassen sich beenden.
        """
        geloescht = self._repository.loeschen(einladung_id)
        if geloescht is False:
            raise EinladungSchonEingeloest()
        return geloescht is True

    def _teamart_passt(self, team: Optional[Team], link_id: Optional[uuid.UUID] = None):
        """
        Ein Link nach Gruppe darf ein bestehendes Team nach Anlass nicht still zu einem
        nach Gruppe machen: Das geht nur ueber "Team umbenennen", mit der Pruefung
        "Gruppe im Namen" und dem Hinweis an die Mitglieder (Jura 08.12.2026). Ebenso
        umgekehrt: Ein Link nach Anlass in einem Team nach Gruppe begruesste ohne den
        Satz zur Zustimmung der Gruppe; nach Anlass wird es nur ueber "Team umbenennen"
        (mit neutralem Namen).

        Gibt die Pruefung fuer die schreibende Transaktion zurueck (None, wenn es keine
        braucht): Sie sperrt den Teamnamen wie "Team umbenennen", damit keine
        gleichzeitige Umbenennung oder ein zweiter Link dazwischenkommt. Auch der eigene
        Link zaehlt: Ein Link wechselt seine Teamart nicht per "Team setzen", sondern
        ueber "Team umbenennen". Mit ``link_id`` (Team setzen, auch ``team=None``) geht
        der letzte Link eines Teams nach Gruppe mit Mitgliedern nicht weg: Danach
        stuende die Teamart nirgends mehr.
        """

        def pruefen(session) -> None:
            konflikt = self._teams.teamart_konflikt(session, team, link_id)
            if konflikt:
                art, name = konflikt
                raise AenderungUngueltig(_TEAMART_TEXTE[art](name))

        return pruefen

    def alle(self) -> List[Einladung]:
        return [Einladung.aus_zeile(z) for z in self._repository.alle()]

    def schalten(
        self, einladung_id: uuid.UUID, abgeschaltet: bool
    ) -> Optional[Einladung]:
        """Ab- oder wieder einschalten; der Zaehler bleibt."""
        return self.aendern(einladung_id, abgeschaltet=abgeschaltet)

    def aendern(
        self,
        einladung_id: uuid.UUID,
        abgeschaltet: Optional[bool] = None,
        team=UNVERAENDERT,
        erlaubte_einloesungen: Optional[int] = None,
        gueltig_bis: Optional[date] = None,
        heute: Optional[date] = None,
        beenden: bool = False,
        zustimmung_am: Optional[date] = None,
    ) -> Optional[Einladung]:
        """
        Ab- oder einschalten, das Team setzen (``None`` nimmt es weg), die Zahl erlaubter
        Einloesungen oder den letzten Tag aendern. Der Zaehler bleibt; vorhandene
        Mitgliedschaften behalten ihre Kopie des Teams. Ohne wirksamen Schalter teams
        bleibt das Team unveraendert.

        Grenzen (AenderungUngueltig): nicht weniger erlaubte Einloesungen als schon
        eingeloest; der letzte Tag nicht vor gestern (gestern beendet die Einladung
        sofort) und hoechstens GUELTIG_TAGE_MAX Tage nach dem Anlegen, wie beim Anlegen.
        ``beenden`` setzt den letzten Tag auf gestern nach der Uhr des Servers (UTC), damit
        das Beenden nicht von der Uhr des Browsers abhaengt.

        ``zustimmung_am`` traegt den Tag der Zustimmung an einem vorbereiteten Team nach
        Gruppe nach (nur wenn noch keiner steht). Ein Team nach Gruppe ohne diesen Tag
        laesst sich nicht einschalten; das prueft die gespeicherte Zeile, auch ohne
        wirksamen Schalter teams, damit der Link nicht spaeter ohne Zustimmung wirkt.
        """
        heute = heute or heute_utc()
        if zustimmung_am is not None and zustimmung_am > heute:
            raise AenderungUngueltig(ZUSTIMMUNG_IN_DER_ZUKUNFT)
        if beenden:
            if gueltig_bis is not None:
                raise ValueError("Entweder beenden oder gueltig_bis, nicht beides")
            gueltig_bis = heute - timedelta(days=1)
        werte: dict = {}
        if abgeschaltet is not None:
            werte["abgeschaltet"] = abgeschaltet
        if team is not UNVERAENDERT and self.teams_wirksam:
            werte["vorher"] = self._teamart_passt(team, einladung_id)
            werte.update(_team_spalten(team))
        if erlaubte_einloesungen is not None:
            werte["erlaubte_einloesungen"] = erlaubte_einloesungen
        if gueltig_bis is not None:
            if gueltig_bis < heute - timedelta(days=1):
                raise AenderungUngueltig(LETZTER_TAG_VERGANGEN)
            werte["gueltig_bis"] = gueltig_bis

        def pruefen(zeile) -> None:
            if (
                erlaubte_einloesungen is not None
                and erlaubte_einloesungen < zeile.einloesungen
            ):
                raise AenderungUngueltig(
                    f"Schon {zeile.einloesungen}-mal eingelöst: "
                    f"so viele Einlösungen sind mindestens nötig."
                )
            if gueltig_bis is not None and gueltig_bis > zeile.angelegt_am + timedelta(
                days=GUELTIG_TAGE_MAX
            ):
                raise AenderungUngueltig(
                    f"Eine Einladung gilt höchstens {GUELTIG_TAGE_MAX} Tage ab dem "
                    "Anlegen. Für länger bitte eine neue anlegen."
                )
            if zustimmung_am is not None:
                if getattr(zeile, "team_art", None) != TEAM_ART_GRUPPE:
                    raise AenderungUngueltig(ZUSTIMMUNG_NUR_BEI_GRUPPE)
                if getattr(zeile, "team_zustimmung_am", None) is not None:
                    raise AenderungUngueltig(ZUSTIMMUNG_SCHON_DA)
            if _ohne_zustimmung_eingeschaltet(
                werte.get("abgeschaltet", zeile.abgeschaltet),
                werte.get("team_art", getattr(zeile, "team_art", None)),
                werte.get(
                    "team_zustimmung_am", getattr(zeile, "team_zustimmung_am", None)
                ),
            ):
                raise AenderungUngueltig(OHNE_ZUSTIMMUNG_NUR_ABGESCHALTET)

        if zustimmung_am is not None:
            werte["team_zustimmung_am"] = zustimmung_am
        # Die Pruefung braucht die Zeile nur, wenn sich eine Grenze aendert, eingeschaltet
        # wird, ein Team nach Gruppe ohne Tag dazukommt oder der Tag nachgetragen wird.
        if (
            erlaubte_einloesungen is not None
            or gueltig_bis is not None
            or zustimmung_am is not None
            or werte.get("abgeschaltet") is False
            or (
                werte.get("team_art") == TEAM_ART_GRUPPE
                and werte.get("team_zustimmung_am") is None
            )
        ):
            werte["pruefen"] = pruefen
        zeile = self._repository.aendern(einladung_id, **werte)
        return Einladung.aus_zeile(zeile) if zeile is not None else None

    def nach_code(self, code: str) -> Optional[Einladung]:
        zeile = self._repository.nach_code(code)
        return Einladung.aus_zeile(zeile) if zeile is not None else None

    def ist_einloesbar(self, code: str, heute: Optional[date] = None) -> bool:
        einladung = self.nach_code(code)
        return (
            einladung is not None and einladung.zustand(heute) is EinladungZustand.AKTIV
        )

    def team_info(
        self, code: str, konto: Optional[str] = None, heute: Optional[date] = None
    ) -> Optional[TeamInfo]:
        """
        Fuer /pruefen: das Team einer einloesbaren Einladung mit Mitgliederzahl und
        naechster Nummer; None ohne Team oder ohne Schalter. Ist die Einladung nicht
        mehr einloesbar, nur fuer ein Mitglied des Teams (``konto``), damit es "schon
        dabei" sieht; allen anderen verraet sie dann nichts.
        """
        einladung = self.nach_code(code)
        if einladung is None or self.team(einladung) is None:
            return None
        info = self._teams.info(einladung.team, konto)
        if einladung.zustand(heute) is EinladungZustand.AKTIV:
            return info
        return info if konto and info.eigene_nummer is not None else None

    def offene_einladungen(
        self, konto: str, heute: Optional[date] = None
    ) -> List[OffeneEinladung]:
        """
        Die offenen Team-Einladungen des Kontos mit dem Team, wie es jetzt an der
        Einladung steht. Eine beendete, abgelaufene oder aufgebrauchte Einladung bleibt;
        geloescht und nicht geliefert wird, was sich erledigt hat: Schalter teams aus,
        Einladung weg, abgeschaltet oder ohne Team, oder schon Mitglied.
        """
        offen: List[OffeneEinladung] = []
        for code in self._repository.offene_codes(konto, heute or heute_utc()):
            einladung = self.nach_code(code) if self.teams_wirksam else None
            info = None
            if (
                einladung is not None
                and not einladung.abgeschaltet
                and einladung.team is not None
                and not _ohne_zustimmung_eingeschaltet(
                    False, einladung.team_art, einladung.team_zustimmung_am
                )
            ):
                info = self._teams.info(einladung.team, konto)
            if info is None or info.eigene_nummer is not None:
                self._repository.offene_einladung_loeschen(konto, code)
            else:
                offen.append(OffeneEinladung(code=code, info=info))
        return offen

    def offene_einladung_ablehnen(self, konto: str, code: str) -> None:
        """ "Nein, ohne Team weiter": Die Zeile geht, sonst wird nichts gespeichert."""
        self._repository.offene_einladung_loeschen(konto, code)

    def teamlink_fuer_mitglied(
        self, konto: str, mitgliedschaft_id: uuid.UUID, heute: Optional[date] = None
    ) -> Optional[OffenerTeamlink]:
        """
        "Leute einladen" unter "Meine Teams": ein aktiver Teamlink des eigenen Teams
        (gleicher Name, gleiche Saison) mit der Stufe seiner freien Plaetze, damit
        Mitglieder ihn weitergeben. Die Mitgliedschaft sagt nicht, ueber welchen Link sie
        entstand; deshalb der Link mit den meisten Restplaetzen (intern gezaehlt, nach
        aussen nur die Stufe, plaetze_stufe). KeinEigenesTeam, wenn die
        Mitgliedschaft nicht der Person gehoert; None ohne aktiven Link oder ohne
        wirksamen Schalter teams (dann traete niemand bei). Eingeloest wird wie
        bisher, die Plaetze zaehlen gegen dasselbe Kontingent.
        """
        eigene = (
            next(
                (m for m in self._teams.meine(konto) if m.id == mitgliedschaft_id), None
            )
            if self._teams is not None
            else None
        )
        if eigene is None:
            raise KeinEigenesTeam()
        if not self.teams_wirksam:
            return None
        # Nur Teams der aktuellen Saison oder der naechsten geplanten (Teamlinks vor ihrem
        # Beginn), wie "Meine Teams" sie zeigt; vergangene sind Abzeichen.
        if eigene.saison not in {
            self._teams.aktuelle_saison(),
            self._teams.saison_vorschlag(),
        }:
            return None
        treffer = self._repository.offener_teamlink(
            eigene.team_name, eigene.saison, heute or heute_utc()
        )
        if treffer is None:
            return None
        code, restplaetze = treffer
        return OffenerTeamlink(code=code, plaetze=plaetze_stufe(restplaetze))

    def einloesen(
        self,
        code: str,
        email: str,
        heute: Optional[date] = None,
        vorname: Optional[str] = None,
        nachname: Optional[str] = None,
    ) -> None:
        """
        Legt ueber die Einladung ein Konto an. Gibt es zur Adresse schon eines, endet
        der Aufruf genauso und zaehlt genauso: Ob eine Adresse ein Konto hat, erfaehrt
        hier niemand.

        Traegt die Einladung bei wirksamem Schalter teams ein Team und ist das Konto in
        diesem Aufruf neu entstanden, bekommt es die offene Team-Einladung; an ein
        vorhandenes Konto wird nichts geschrieben.
        """
        if self._konten is None:
            raise EinloesenNichtEingerichtet()
        heute = heute or heute_utc()
        if not self._repository.einloesung_zaehlen(code, heute):
            raise EinladungUngueltig()
        try:
            konto = self._konten.konto_anlegen(email, vorname, nachname)
        except Exception as e:
            self._repository.einloesung_zuruecknehmen(code)
            # Ohne Adresse und Code, nur die Art des Fehlers.
            logger.error(f"Creating account via invitation failed: {type(e).__name__}")
            raise KontoAnlegenFehlgeschlagen() from e
        if konto.ergebnis is KontoErgebnis.VORHANDEN:
            logger.info("Invitation redeemed for an existing account")
        else:
            logger.info("Account created via invitation")
            self._offene_einladung_merken(konto.kennung, code, heute)

    def _offene_einladung_merken(
        self, konto: Optional[str], code: str, heute: date
    ) -> None:
        """
        Die offene Team-Einladung am neuen Konto. Scheitert das Speichern, bleibt das
        Einloesen gelungen: Konto und Mail sind schon draussen, und eine andere Antwort
        nur beim neuen Konto verriete, ob es die Adresse schon gab. Gefragt wird dann
        ueber den Eintrag im Browser.
        """
        try:
            if not konto or not self.teams_wirksam:
                return
            einladung = self.nach_code(code)
            if einladung is None or einladung.team is None:
                return
            self._repository.offene_einladung_anlegen(
                konto, code, heute + timedelta(days=OFFENE_EINLADUNG_TAGE)
            )
        except Exception as e:
            # Ohne Kennung und Code, nur die Art des Fehlers.
            logger.error(f"Storing open team invitation failed: {type(e).__name__}")

    def beitreten(
        self,
        code: str,
        konto: str,
        heute: Optional[date] = None,
        einwilligung_kennung: Optional[str] = None,
    ) -> Tuple[Team, Mitgliedschaft, bool]:
        """
        Angemeldet einem Team beitreten (nach dem Knopf "Ja, speichert ..."). Neu:
        zaehlt gegen die erlaubten Einloesungen, ausser es gibt zu diesem Code eine
        offene Team-Einladung des Kontos (dann ist schon beim Einloesen gezaehlt). Schon
        dabei: nichts wird gezaehlt, ``neu`` ist False, die Nummer die vorhandene.
        """
        if not self.teams_wirksam:
            raise TeamsAus()
        einladung = self.nach_code(code)
        if einladung is None:
            raise EinladungUngueltig()
        team = einladung.team
        if team is None:
            raise EinladungOhneTeam()
        try:
            mitgliedschaft, neu = self._teams.beitreten(
                konto,
                team,
                code=code,
                heute=heute,
                einwilligung_kennung=einwilligung_kennung,
            )
        except NichtEinloesbar:
            raise EinladungUngueltig()
        return team, mitgliedschaft, neu


def _team_spalten(team: Optional[Team]) -> dict:
    return {
        "team_name": team.name if team else None,
        "team_motiv": team.motiv if team else None,
        "team_saison": team.saison if team else None,
        "team_saison_id": team.saison_id if team else None,
        "team_art": team.art if team else None,
        "team_zustimmung_am": (
            team.zustimmung_am if team and team.art == TEAM_ART_GRUPPE else None
        ),
    }
