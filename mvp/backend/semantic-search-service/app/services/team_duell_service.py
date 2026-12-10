"""
Duell der Woche (ADR 0004, Ergaenzung 10.12.2026; GLOSSARY.md "Duell der Woche",
"Duellwert", "Doppelsieg", "Wimpel", "Bestmarke"). Die Regeln (Schwellen, Klassen,
Gewichte, Rundung) stehen in domain/team_duell.py; hier steht, wann gezaehlt, gepaart
und gezeigt wird. Alles nur mit wirksamem Schalter ``team_duelle`` (wirkt nur mit dem
Paket ``teams``); sonst fragt der Dienst die Datenbank nicht.

Einwilligung (``antworten``): je Person und Team eine eigene, freiwillige Antwort an der
Mitgliedschaft. Ja nur mit wirksamem Schalter und geltendem Wortlaut (``DUELL_GELTEND``),
nein und zuruecknehmen immer. Es zaehlen nur Mitgliedschaften mit deckender
Team-Einwilligung (``SUMME_GEDECKT``) und Duell-Einwilligung.

Paaren (``woche_sichern``): beim ersten Abruf oder Ereignis einer Woche, einmal je Woche
und Saison (Sperre in der Datenbank). Teams ab ``BESTMARKE_AB`` Mitgliedern mit
Duell-Einwilligung bekommen eine Zeile mit ihrer Groesse vom Montag; ab
``MINDESTEINWILLIGENDE`` werden sie je Groessenklasse gepaart, die anderen spielen gegen
die eigene Bestmarke. Jedes Paar bekommt dieselbe Liste aus dem Bedarf (``liste``: das
Thema mit dem meisten Bedarf und dessen Aussagen ohne Antwort). Laesst sich der Bedarf
nicht lesen, entsteht noch nichts; der naechste Abruf versucht es wieder.

Zaehlen: Wirkung bei Menschen ausserhalb beider Teams an Beitraegen von Mitgliedern mit
Duell-Einwilligung (``echo``: Nutzung und Zustimmung), "Ja, gepostet" der Mitglieder
(``gepostet``) und Antworten auf Aussagen der Liste (``beantwortet``: vermerkt die
Aussage als beantwortet und merkt sich die Antwort fuer das Echo). Entdoppelt, gedeckelt
und gemerkt wird nur im Arbeitsspeicher (``DuellSpeicher``, HMAC mit Schluessel je
Woche); in der Datenbank steht je Team und Woche nur die Summe. Bekannte Grenzen wie beim
Wochenzaehler: Nach einem Neustart oder mit mehreren Workern kann etwas doppelt zaehlen
(zu hoch, nie zu niedrig); eine Antwort von vor dem Neustart bekommt ihr Echo nicht mehr.
Ereignisse vor dem Paaren der Woche zaehlen nicht (Stimmen paaren nicht selbst, weil ihr
Endpunkt synchron ist; die anderen Endpunkte tun es).

Zeigen (``staende``): nur die Teams der aufrufenden Person in der aktuellen Saison. Die
laufende Woche nur als Partner und gemeinsamer Balken, die vorige als Werte je Mitglied
(gerundet), Abstand und Doppelsieg; dazu Wimpel und Bestmarke der Saison.

Quest-Punkte (``doppelsieg_tage``): Ein Doppelsieg zaehlt fuer Mitglieder mit
Duell-Einwilligung, die in der Woche einen heute sichtbaren Beitrag gespeichert haben, wie
eine weitere geschaffte Team-Quest; nur mit wirksamem Schalter team_quests.
"""

import asyncio
import hashlib
import hmac
import threading
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import (
    Awaitable,
    Callable,
    Dict,
    Iterable,
    List,
    Optional,
    Set,
    Tuple,
)

from core.config import Settings, settings as globale_settings
from core.logging import get_logger
from domain.team_duell import (
    DECKEL_OHNE_ANMELDUNG,
    DECKEL_JE_BEITRAG,
    DUELL_GELTEND,
    GEWICHT,
    MINDESTEINWILLIGENDE,
    SCHNITT_WOCHEN,
    Kandidat,
    Wirkung,
    abstand,
    bestmarke_stufe,
    doppelsieg,
    groessenklasse,
    klasse_text,
    listen_laenge,
    paaren,
    spielt_bestmarke,
    wert_je_mitglied,
)
from domain.team_fortschritt import SUMME_GEDECKT
from domain.teams import wortlaut_pruefen
from repositories.team_duell_repository import (
    Duell,
    DuellAntwort,
    DuellWoche,
    TeamDuellRepository,
    TeamSchluessel,
)
from services.schalter_service import schalter_wirksam
from utils.besucher_pseudonym import Tagesschluessel
from utils.utc_tag import heute_utc, wochenbeginn

logger = get_logger(__name__)

WOCHE = timedelta(days=7)
# Wie lange eine Woche ohne Teilnehmer oder ohne Liste nicht erneut gepaart wird
NICHTS_PAUSE = timedelta(minutes=10)


def _montag(woche: date) -> datetime:
    """Beginn der Woche (Montag 00:00 UTC): Einwilligungen ab dann zaehlen ab der naechsten."""
    return datetime(woche.year, woche.month, woche.day, tzinfo=timezone.utc)


Liste = Callable[[], Awaitable[Tuple[Optional[str], List[str]]]]
"""Das Thema mit dem meisten Bedarf und die IDs seiner Aussagen ohne Antwort."""

# Teilnahme eines Teams in der laufenden Woche
DUELL = "duell"
BESTMARKE = "bestmarke"
WARTET = "wartet"

# Ergebnis der vorigen Woche aus Sicht des eigenen Teams
WIR = "wir"
PARTNER = "partner"
GLEICHAUF = "gleichauf"


class DuellAus(RuntimeError):
    """Einwilligen geht nur bei wirksamem Schalter team_duelle."""


class KeineEigeneMitgliedschaft(LookupError):
    pass


class DuellSpeicher:
    """
    Was das Duell waehrend einer Woche nur im Arbeitsspeicher haelt: Pruefwerte zum
    Entdoppeln, Zaehler fuer den Deckel je Beitrag und die Antworten auf Aussagen der
    Liste (fuer das Echo). Alle Schluessel sind HMAC mit einem Schluessel je Woche, der
    nur hier liegt; mit dem Wochenwechsel verfallen Schluessel und Werte. Eine Anfrage,
    die noch zur Vorwoche gehoert, zaehlt nicht.
    """

    def __init__(self):
        self._schluessel = Tagesschluessel()
        self._woche: Optional[date] = None
        self._gesehen: Set[str] = set()
        self._deckel: Dict[str, int] = {}
        self._antworten: Dict[str, str] = {}
        self._sperre = threading.Lock()

    def _wert(self, inhalt: str, woche: date) -> str:
        return hmac.new(
            self._schluessel.fuer(woche),
            f"duell|{woche.isoformat()}|{inhalt}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

    def _woche_pruefen(self, woche: date) -> bool:
        """Auf die Woche umstellen; False fuer eine Anfrage aus der Vorwoche."""
        if self._woche is None or woche > self._woche:
            self._woche = woche
            self._gesehen = set()
            self._deckel = {}
            self._antworten = {}
        return woche == self._woche

    def erstmals(self, inhalt: str, woche: date) -> bool:
        with self._sperre:
            if not self._woche_pruefen(woche):
                return False
            wert = self._wert(inhalt, woche)
            if wert in self._gesehen:
                return False
            self._gesehen.add(wert)
            return True

    def platz(self, inhalt: str, woche: date, hoechstens: int) -> bool:
        """True und mitzaehlen, solange ``inhalt`` in der Woche unter dem Deckel liegt."""
        with self._sperre:
            if not self._woche_pruefen(woche):
                return False
            wert = self._wert(inhalt, woche)
            bisher = self._deckel.get(wert, 0)
            if bisher >= hoechstens:
                return False
            self._deckel[wert] = bisher + 1
            return True

    def antwort_merken(
        self, beitrag: str, team: str, aussage: str, woche: date
    ) -> None:
        with self._sperre:
            if self._woche_pruefen(woche):
                self._antworten[self._wert(f"antwort|{beitrag}|{team}", woche)] = (
                    aussage
                )

    def antwort(self, beitrag: str, team: str, woche: date) -> Optional[str]:
        with self._sperre:
            if not self._woche_pruefen(woche):
                return None
            return self._antworten.get(self._wert(f"antwort|{beitrag}|{team}", woche))


@dataclass(frozen=True)
class PartnerTeam:
    """Was das gepaarte Team zeigt: Name, Motiv, Groessenklasse; nie Personen."""

    name: str
    motiv: Optional[str]
    klasse: str


@dataclass(frozen=True)
class DuellLaufend:
    """Die laufende Woche: mit wem, und der gemeinsame Balken (nie der Stand je Team)."""

    teilnahme: str
    partner: Optional[PartnerTeam] = None
    liste: int = 0
    beantwortet: int = 0
    thema: Optional[str] = None


@dataclass(frozen=True)
class DuellErgebnis:
    """Die vorige Woche: Werte je Mitglied (gerundet), wer vorn lag, Abstand."""

    woche: date
    eigener_wert: float
    partner: Optional[PartnerTeam] = None
    partner_wert: Optional[float] = None
    vorn: Optional[str] = None
    abstand: Optional[str] = None
    doppelsieg: bool = False
    liste: int = 0
    beantwortet: int = 0


@dataclass(frozen=True)
class DuellStand:
    eingewilligt: Optional[bool]
    laufend: DuellLaufend
    ergebnis: Optional[DuellErgebnis]
    wimpel: int
    bestmarke_stufe: int
    bestmarke_neu: bool


async def _keine_liste() -> Tuple[Optional[str], List[str]]:
    return None, []


class TeamDuellService:
    def __init__(
        self,
        repository: TeamDuellRepository,
        settings: Optional[Settings] = None,
        liste: Liste = _keine_liste,
        heute: Callable[[], date] = heute_utc,
        saison: Optional[Callable[[], str]] = None,
        art9: Optional[Callable[[str], bool]] = None,
        speicher: Optional[DuellSpeicher] = None,
        jetzt: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
    ):
        self._repository = repository
        self._settings = settings
        self._liste = liste
        self._heute = heute
        self._saison = saison or _aktuelle_saison
        self._art9 = art9 or _art9_eingewilligt
        self._speicher = speicher or DuellSpeicher()
        self._jetzt = jetzt
        # (Saison, Woche), die in diesem Prozess schon angelegt sind
        self._angelegt: Set[Tuple[str, date]] = set()
        # Woche ohne Teilnehmer oder ohne Liste: bis wann nicht erneut versuchen, damit
        # nicht jedes Ereignis die Sperre und eine Abfrage braucht (Review 10.12.)
        self._nichts_bis: Dict[Tuple[str, date], datetime] = {}
        self._anlegen_sperre = asyncio.Lock()

    @property
    def _einstellungen(self) -> Settings:
        return self._settings if self._settings is not None else globale_settings

    def wirksam(self) -> bool:
        return schalter_wirksam("team_duelle", self._settings)

    def _quests_wirksam(self) -> bool:
        return schalter_wirksam("team_quests", self._settings)

    def _woche(self) -> date:
        return wochenbeginn(self._heute())

    # --- Einwilligung ----------------------------------------------------------

    def antworten(
        self, kennung: str, mitgliedschaft_id: uuid.UUID, ja: bool, wortlaut: str
    ) -> TeamSchluessel:
        """
        Duell-Einwilligung geben (ja) oder zuruecknehmen; synchron. Ja nur bei wirksamem
        Schalter (DuellAus) und geltendem Wortlaut (UnbekannterWortlaut). Ohne eigene
        Mitgliedschaft mit dieser ID: KeineEigeneMitgliedschaft.
        """
        if ja:
            if not self.wirksam():
                raise DuellAus()
            wortlaut_pruefen(wortlaut, DUELL_GELTEND)
        team = self._repository.antworten(
            kennung,
            mitgliedschaft_id,
            ja,
            wortlaut if ja else None,
            self._jetzt() if ja else None,
        )
        if team is None:
            raise KeineEigeneMitgliedschaft()
        return team

    def gespeicherte_ja(self, kennung: str) -> List[DuellAntwort]:
        """
        Die eigenen Mitgliedschaften mit gespeichertem Ja, ohne Blick auf Schalter,
        "nicht ins Duell" oder Saison: Zuruecknehmen muss immer gehen (Art. 7 Abs. 3
        DSGVO), auch wenn ``staende`` nichts liefert. Synchron.
        """
        return self._repository.gespeicherte_ja(kennung)

    # --- Paaren ----------------------------------------------------------------

    def _woche_bekannt(self, saison: str, woche: date) -> bool:
        if (saison, woche) in self._angelegt:
            return True
        if self._repository.woche_angelegt(saison, woche):
            self._angelegt.add((saison, woche))
            return True
        return False

    async def woche_sichern(self, woche: Optional[date] = None) -> bool:
        """Die Woche paaren, falls noch nicht geschehen. True, wenn sie angelegt ist."""
        woche = woche or self._woche()
        saison = self._saison()
        if (saison, woche) in self._angelegt:
            return True
        if self._spaeter(saison, woche):
            return False
        async with self._anlegen_sperre:
            if self._spaeter(saison, woche):
                return False
            if await asyncio.to_thread(self._woche_bekannt, saison, woche):
                return True
            groessen = await asyncio.to_thread(
                self._repository.einwilligende_der_saison,
                saison,
                SUMME_GEDECKT,
                DUELL_GELTEND,
                _montag(woche),
            )
            teilnehmer = {t: n for t, n in groessen.items() if spielt_bestmarke(n)}
            if not teilnehmer:
                self._nichts_bis[(saison, woche)] = self._jetzt() + NICHTS_PAUSE
                return False
            try:
                thema, aussagen = await self._liste()
            except Exception as e:
                logger.warning(f"Team duel list not read: {type(e).__name__}")
                self._nichts_bis[(saison, woche)] = self._jetzt() + NICHTS_PAUSE
                return False
            schnitte = await asyncio.to_thread(
                self._schnitte, saison, list(teilnehmer), woche
            )
            kandidaten = [
                Kandidat((t, saison), n, schnitte.get(t))
                for t, n in teilnehmer.items()
                if n >= MINDESTEINWILLIGENDE
            ]
            paare, _ = paaren(kandidaten)
            partner: Dict[str, str] = {}
            duelle = []
            for a, b in paare:
                name_a, name_b = sorted((a.schluessel[0], b.schluessel[0]))
                partner[name_a], partner[name_b] = name_b, name_a
                laenge = listen_laenge(a.einwilligende, b.einwilligende, len(aussagen))
                duelle.append((name_a, name_b, thema, list(aussagen[:laenge])))
            zeilen = [(t, n, partner.get(t)) for t, n in sorted(teilnehmer.items())]
            await asyncio.to_thread(
                self._repository.woche_anlegen, saison, woche, zeilen, duelle
            )
            self._angelegt.add((saison, woche))
            return True

    def _spaeter(self, saison: str, woche: date) -> bool:
        """True, solange ein Versuch dieser Woche ohne Ergebnis kurz zurueckliegt."""
        bis = self._nichts_bis.get((saison, woche))
        return bis is not None and self._jetzt() < bis

    def _schnitte(self, saison: str, teams: List[str], woche: date) -> Dict[str, float]:
        """Schnitt des Werts je Mitglied der letzten SCHNITT_WOCHEN Wochen (ungerundet)."""
        zeilen = self._repository.wochen(
            saison, teams, woche - SCHNITT_WOCHEN * WOCHE, woche - WOCHE
        )
        werte: Dict[str, List[float]] = {}
        for z in zeilen:
            if z.mitglieder > 0:
                werte.setdefault(z.team_name, []).append(z.punkte / z.mitglieder)
        return {t: sum(w) / len(w) for t, w in werte.items()}

    # --- Zaehlen ---------------------------------------------------------------

    def _startkonto(self, kennung: Optional[str]) -> bool:
        return bool(kennung) and self._einstellungen.ist_startkonto(kennung)

    def _eigene_zeilen(
        self, kennung: str, saison: str, woche: date
    ) -> Dict[str, DuellWoche]:
        """Die Zeilen der Woche fuer die Teams, in denen die Person eingewilligt hat."""
        teams = self._repository.duell_teams(
            kennung, saison, SUMME_GEDECKT, DUELL_GELTEND, _montag(woche)
        )
        if not teams:
            return {}
        return {
            z.team_name: z for z in self._repository.wochen(saison, teams, woche, woche)
        }

    def echo(
        self,
        geber: Optional[str],
        besucher: Optional[str],
        beitrag: str,
        autorin: Optional[str],
        art: Wirkung,
    ) -> int:
        """
        Nutzung oder Zustimmung an einem Beitrag; synchron. ``geber``: Kennung der
        angemeldeten Person, sonst ``besucher`` (Besuchermerkmal, nur zum Entdoppeln).
        Zaehlt fuer jedes Duell-Team der Autorin, in dem die gebende Person weder Mitglied
        ist noch im Partner-Team. Gibt die Zahl der Teams zurueck, fuer die gezaehlt wurde.
        """
        if art not in (Wirkung.NUTZUNG, Wirkung.ZUSTIMMUNG):
            raise ValueError(art)
        if not autorin or autorin == geber or not (geber or besucher):
            return 0
        if not self.wirksam() or self._startkonto(autorin) or self._startkonto(geber):
            return 0
        saison = self._saison()
        woche = self._woche()
        if not self._woche_bekannt(saison, woche):
            return 0
        zeilen = self._eigene_zeilen(autorin, saison, woche)
        if not zeilen:
            return 0
        geber_teams = self._repository.alle_teams(geber, saison) if geber else set()
        wer = f"k:{geber}" if geber else f"b:{besucher}"
        gezaehlt = 0
        for team, zeile in sorted(zeilen.items()):
            if team in geber_teams or (zeile.partner and zeile.partner in geber_teams):
                continue
            if not self._speicher.erstmals(f"{art}|{wer}|{beitrag}|{team}", woche):
                continue
            punkte = 0
            # Ohne Anmeldung ist die eigene Nutzung ueber wechselnde Anschluesse nicht zu
            # erkennen: dafuer zusaetzlich ein Deckel je Autorin, Team und Woche
            if self._speicher.platz(
                f"{art}|{beitrag}|{team}", woche, DECKEL_JE_BEITRAG[art]
            ) and (
                geber
                or self._speicher.platz(
                    f"besuch|{autorin}|{team}", woche, DECKEL_OHNE_ANMELDUNG
                )
            ):
                punkte += GEWICHT[art]
            aussage = self._speicher.antwort(beitrag, team, woche)
            if aussage is not None and self._speicher.erstmals(
                f"echo|{team}|{aussage}", woche
            ):
                punkte += GEWICHT[Wirkung.ANTWORT_MIT_ECHO]
            if punkte:
                self._repository.punkte_erhoehen(saison, woche, [team], punkte)
                gezaehlt += 1
        return gezaehlt

    def gepostet(self, kennung: Optional[str]) -> int:
        """ "Ja, gepostet" einer Person: je Duell-Team einmal je Woche; synchron."""
        if not kennung or kennung == "anonymous" or not self.wirksam():
            return 0
        if self._startkonto(kennung) or not self._art9(kennung):
            return 0
        saison = self._saison()
        woche = self._woche()
        if not self._woche_bekannt(saison, woche):
            return 0
        teams = [
            team
            for team in sorted(self._eigene_zeilen(kennung, saison, woche))
            if self._speicher.erstmals(f"gepostet|{kennung}|{team}", woche)
        ]
        if teams:
            self._repository.punkte_erhoehen(
                saison, woche, teams, GEWICHT[Wirkung.GEPOSTET]
            )
        return len(teams)

    def beantwortet(self, kennung: Optional[str], beitrag: str, aussage: str) -> int:
        """
        Ein Mitglied hat eine Antwort auf eine Aussage gespeichert; synchron. Steht die
        Aussage auf der Liste eines Duells seiner Teams, wird sie dort als beantwortet
        vermerkt und die Antwort fuers Echo gemerkt. Gibt die Zahl der Teams zurueck.
        """
        if not kennung or kennung == "anonymous" or not self.wirksam():
            return 0
        if self._startkonto(kennung):
            return 0
        saison = self._saison()
        woche = self._woche()
        if not self._woche_bekannt(saison, woche):
            return 0
        zeilen = self._eigene_zeilen(kennung, saison, woche)
        im_duell = [t for t, z in zeilen.items() if z.partner]
        if not im_duell:
            return 0
        duelle = self._repository.duelle(saison, im_duell, woche, woche)
        treffer = 0
        for team in sorted(im_duell):
            duell = next((d for d in duelle if team in (d.team_a, d.team_b)), None)
            if duell is None or aussage not in duell.liste:
                continue
            self._repository.beantwortet_vermerken(saison, woche, team, aussage)
            self._speicher.antwort_merken(beitrag, team, aussage, woche)
            treffer += 1
        return treffer

    # --- Zeigen ----------------------------------------------------------------

    async def staende(self, kennung: str) -> Dict[TeamSchluessel, DuellStand]:
        """Je eigenem Team der aktuellen Saison (mit Team-Einwilligung) der Duell-Stand."""
        if not self.wirksam():
            return {}
        saison = self._saison()
        woche = self._woche()
        try:
            await self.woche_sichern(woche)
        except Exception as e:
            logger.error(f"Team duel week not prepared: {type(e).__name__}")
        antworten = [
            a
            for a in await asyncio.to_thread(
                self._repository.eigene_antworten, kennung, SUMME_GEDECKT
            )
            if a.saison == saison
        ]
        if not antworten:
            return {}
        # Teams mit "nicht ins Duell" (Widerspruch der Gruppenleitung) zeigen nichts vom
        # Duell, auch nicht die Frage, und erscheinen bei keinem anderen Team
        aus = await asyncio.to_thread(self._repository.nicht_im_duell, saison)
        antworten = [a for a in antworten if a.team_name not in aus]
        if not antworten:
            return {}
        return await asyncio.to_thread(self._staende, saison, woche, antworten, aus)

    def _staende(
        self, saison, woche, antworten, aus=frozenset()
    ) -> Dict[TeamSchluessel, DuellStand]:
        teams = [a.team_name for a in antworten]
        eigene = self._repository.wochen(saison, teams, date.min, woche)
        partner_namen = {z.partner for z in eigene if z.partner}
        fremde = self._repository.wochen(saison, partner_namen, date.min, woche)
        duelle = self._repository.duelle(saison, teams, date.min, woche)
        motive = self._repository.motive(saison, partner_namen)
        je_team: Dict[Tuple[str, date], DuellWoche] = {
            (z.team_name, z.woche): z for z in [*eigene, *fremde]
        }
        duell_je: Dict[Tuple[str, date], Duell] = {}
        for d in duelle:
            duell_je[(d.team_a, d.woche)] = d
            duell_je[(d.team_b, d.woche)] = d

        def partner_team(name: str, w: date) -> PartnerTeam:
            z = je_team.get((name, w))
            klasse = groessenklasse(z.mitglieder) if z else None
            return PartnerTeam(
                name=name,
                motiv=motive.get(name),
                klasse=klasse_text(klasse) if klasse is not None else "",
            )

        vorige = woche - WOCHE
        ergebnis: Dict[TeamSchluessel, DuellStand] = {}
        for antwort in antworten:
            team = antwort.team_name
            zeilen = sorted(
                (z for z in eigene if z.team_name == team), key=lambda z: z.woche
            )
            jetzt = next((z for z in zeilen if z.woche == woche), None)
            if jetzt is None:
                laufend = DuellLaufend(teilnahme=WARTET)
            elif jetzt.partner and jetzt.partner not in aus:
                d = duell_je.get((team, woche))
                laufend = DuellLaufend(
                    teilnahme=DUELL,
                    partner=partner_team(jetzt.partner, woche),
                    liste=len(d.liste) if d else 0,
                    beantwortet=len(set(d.zu) & set(d.liste)) if d else 0,
                    thema=d.thema if d else None,
                )
            else:
                laufend = DuellLaufend(teilnahme=BESTMARKE)

            wimpel = 0
            for z in zeilen:
                if z.woche < woche and self._gewonnen(z, je_team, duell_je):
                    wimpel += 1
            fertig = [z for z in zeilen if z.woche < woche]
            bisher = [z for z in fertig if z.woche < vorige]
            best = max(
                (wert_je_mitglied(z.punkte, z.mitglieder) for z in fertig), default=0.0
            )
            best_davor = max(
                (wert_je_mitglied(z.punkte, z.mitglieder) for z in bisher), default=0.0
            )
            stufe = bestmarke_stufe(best)
            ergebnis[(team, saison)] = DuellStand(
                eingewilligt=antwort.antwort,
                laufend=laufend,
                ergebnis=self._ergebnis(
                    next(
                        (
                            z
                            for z in zeilen
                            if z.woche == vorige and z.partner not in aus
                        ),
                        None,
                    ),
                    je_team,
                    duell_je,
                    partner_team,
                ),
                wimpel=wimpel,
                bestmarke_stufe=stufe,
                bestmarke_neu=stufe > bestmarke_stufe(best_davor),
            )
        return ergebnis

    @staticmethod
    def _gewonnen(z: DuellWoche, je_team, duell_je) -> bool:
        if not z.partner:
            return False
        d = duell_je.get((z.team_name, z.woche))
        if d is not None and doppelsieg(d.liste, d.zu):
            return True
        p = je_team.get((z.partner, z.woche))
        if p is None:
            return False
        return wert_je_mitglied(z.punkte, z.mitglieder) > wert_je_mitglied(
            p.punkte, p.mitglieder
        )

    @staticmethod
    def _ergebnis(z, je_team, duell_je, partner_team) -> Optional[DuellErgebnis]:
        if z is None:
            return None
        if not z.partner:
            # Gegen die Bestmarke: nur die Stufe, nie der Wert der Woche (ADR 0004,
            # Leitplanke 5; mit 3 oder 4 Mitgliedern liesse der Wert auf Einzelne schliessen)
            return None
        eigener = wert_je_mitglied(z.punkte, z.mitglieder)
        p = je_team.get((z.partner, z.woche))
        partner_wert = wert_je_mitglied(p.punkte, p.mitglieder) if p else 0.0
        d = duell_je.get((z.team_name, z.woche))
        if eigener == partner_wert:
            vorn = GLEICHAUF
        else:
            vorn = WIR if eigener > partner_wert else PARTNER
        return DuellErgebnis(
            woche=z.woche,
            eigener_wert=eigener,
            partner=partner_team(z.partner, z.woche),
            partner_wert=partner_wert,
            vorn=vorn,
            abstand=abstand(eigener, partner_wert),
            doppelsieg=bool(d) and doppelsieg(d.liste, d.zu),
            liste=len(d.liste) if d else 0,
            beantwortet=len(set(d.zu) & set(d.liste)) if d else 0,
        )

    # --- Quest-Punkte ----------------------------------------------------------

    def doppelsieg_tage(
        self, kennung: str, beitraege: Iterable[datetime]
    ) -> Dict[date, int]:
        """
        Je Montag nach der Woche die Zahl der Doppelsiege, die fuer die Person wie eine
        geschaffte Team-Quest zaehlen; synchron. Nur mit team_duelle und team_quests,
        nur Teams mit Duell-Einwilligung, nur mit einem Beitrag in der Woche.
        """
        if not self.wirksam() or not self._quests_wirksam():
            return {}
        antworten = [
            a
            for a in self._repository.eigene_antworten(kennung, SUMME_GEDECKT)
            if a.antwort and a.kennung in DUELL_GELTEND
        ]
        if not antworten:
            return {}
        bis = self._woche() - WOCHE
        tage_beitraege = [z.astimezone(timezone.utc).date() for z in beitraege]
        tage: Dict[date, int] = {}
        je_saison: Dict[str, List[str]] = {}
        for a in antworten:
            je_saison.setdefault(a.saison, []).append(a.team_name)
        for saison, teams in je_saison.items():
            for d in self._repository.duelle(saison, teams, date.min, bis):
                if not doppelsieg(d.liste, d.zu):
                    continue
                ende = d.woche + WOCHE
                beteiligt = sum(1 for t in teams if t in (d.team_a, d.team_b))
                if beteiligt and any(d.woche <= t < ende for t in tage_beitraege):
                    tage[ende] = tage.get(ende, 0) + beteiligt
        return tage


def _aktuelle_saison() -> str:
    from services.einstellungen_service import aktuelle_saison

    return aktuelle_saison()


def _art9_eingewilligt(kennung: str) -> bool:
    from services.art9_einwilligung_service import get_art9_einwilligung_service

    return get_art9_einwilligung_service().eingewilligt(kennung)


_service: Optional[TeamDuellService] = None


def get_team_duell_service() -> TeamDuellService:
    global _service
    if _service is None:
        from dependencies import team_duell_liste
        from repositories.team_duell_repository import get_team_duell_repository

        _service = TeamDuellService(get_team_duell_repository(), liste=team_duell_liste)
    return _service


def team_duell_service_setzen(service: Optional[TeamDuellService]) -> None:
    """Fuer Tests: einen eigenen Dienst einsetzen (None: wieder aus der Datenbank)."""
    global _service
    _service = service


# --- Fuer die Endpunkte: Fehler nur loggen, das Duell ist Beiwerk ------------------


def duell_echo(
    geber: Optional[str],
    besucher: Optional[str],
    beitrag: str,
    autorin: Optional[str],
    art: Wirkung,
) -> int:
    try:
        return get_team_duell_service().echo(geber, besucher, beitrag, autorin, art)
    except Exception as e:
        logger.error(f"Team duel echo not counted: {type(e).__name__}")
        return 0


async def duell_echo_async(
    geber: Optional[str],
    besucher: Optional[str],
    beitrag: str,
    autorin: Optional[str],
    art: Wirkung,
) -> int:
    """Wie duell_echo, aus einem async-Endpunkt; paart die Woche vorher, falls noetig."""
    try:
        dienst = get_team_duell_service()
        if not dienst.wirksam():
            return 0
        await dienst.woche_sichern()
    except Exception as e:
        logger.error(f"Team duel week not prepared: {type(e).__name__}")
        return 0
    return await asyncio.to_thread(duell_echo, geber, besucher, beitrag, autorin, art)


async def duell_gepostet_async(kennung: Optional[str]) -> int:
    try:
        dienst = get_team_duell_service()
        if not dienst.wirksam():
            return 0
        await dienst.woche_sichern()
        return await asyncio.to_thread(dienst.gepostet, kennung)
    except Exception as e:
        logger.error(f"Team duel posting not counted: {type(e).__name__}")
        return 0


async def duell_beantwortet_async(
    kennung: Optional[str], beitrag: str, aussage: Optional[str]
) -> int:
    if not aussage:
        return 0
    try:
        dienst = get_team_duell_service()
        if not dienst.wirksam():
            return 0
        await dienst.woche_sichern()
        return await asyncio.to_thread(dienst.beantwortet, kennung, beitrag, aussage)
    except Exception as e:
        logger.error(f"Team duel answer not noted: {type(e).__name__}")
        return 0
