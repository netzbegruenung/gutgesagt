"""
Loeschfristen fuer Meldungen, Einwuerfe, Sperren, geloeschte Beitraege und deren Stimmen (#421),
fuer nie benutzte Konten aus Einladungen (#538), fuer das Tagespseudonym an
Suchereignissen (#495) und fuer erledigte Loeschauftraege (DSFA R9b).

Fachliche Quelle der Fristen ist docs/LOESCHKONZEPT.md ("Fristen"); im Code stehen
ihre Zahlen hier und nur hier, damit die Datenschutzerklaerung sie zitieren kann.
Andere Fristen stehen bei ihrer Datenart: Feedback in services/feedback_service.py, Suchen ohne Treffer in
services/suchen_ohne_treffer_service.py, Nutzungsereignisse in core/config.py, Ankuenfte je
Kampagnenwort in services/ankunft_service.py, erster Weg je Kampagnenwort in
services/erster_weg_service.py (beide angewendet hier).

- Meldungen: bearbeitete und abgewiesene MELDUNG_NACH_BEARBEITUNG_TAGE nach der
  Bearbeitung. Sechs Monate, weil so lange eine Entscheidung nach Art. 20 Abs. 1 DSA
  noch angefochten werden kann. Offene Meldungen bleiben: Sie sind Arbeit.
- Einwuerfe, die in keinem Beitrag ausformuliert sind (offen, destilliert, verworfen, oder
  ausformuliert in einen inzwischen entfernten Beitrag): EINWURF_OHNE_BEITRAG_TAGE
  nach der letzten Arbeit daran (Einwerfen oder Satz gespeichert), mit ihren Saetzen.
  Wer ein Jahr lang nichts daraus gemacht hat, macht es nicht mehr. Ausformulierte
  bleiben, solange ihr Beitrag besteht: Sie sind seine Herkunft in der Kette.
- Geloeschte Beitraege: GELOESCHTER_BEITRAG_TAGE nach dem Loeschen endgueltig
  entfernt, ueber denselben Weg wie die Entfernung durch einen Admin
  (ModerationService.delete_content), also samt Verweisen der Aussagen, Stimmen und
  "ausformuliert in". Die Frist zaehlt ab dem Tag in FELD_GELOESCHT_AM, den
  der erste Lauf nach dem Loeschen setzt, also hoechstens einen Tag spaeter.
- Sperren (#448): aufgehobene SPERRE_NACH_AUFHEBUNG_TAGE nach der Aufhebung, samt
  Widerspruch und Pruefung. Wie bei den Meldungen kann die Entscheidung so lange
  angefochten werden (Art. 20 Abs. 1 DSA). Aktive Sperren haben keine Frist: Der
  Beitrag ist gesperrt, und Sperrgrund und Begruendung gehoeren zu dieser Entscheidung.
- Nie benutzte Konten aus Einladungen (#538): NIE_BENUTZTES_KONTO_TAGE nach Ablauf
  des Links in der Mail (MAIL_GUELTIG_SEKUNDEN ab dem Anlegen) im Realm geloescht.
  Bleibt der Link ungenutzt, war die Adresse vertippt oder fremd, oder die Person hat
  es sich anders ueberlegt; einen Monat lang kommt sie noch ueber "Passwort vergessen"
  hinein. Was "nie benutzt" heisst: KeycloakKonten.nie_benutzte_loeschen. Ohne Zugang
  zur Keycloak-Admin-Schnittstelle (Dev-Stack) entfaellt die Frist. Mit dem Konto gehen
  seine Team-Mitgliedschaften und die Antwort auf "Team öffentlich am Namen zeigen"
  (TeamRepository.konten_loeschen): Mitgliedschaften, die vor dem Ausrollen der Frage
  im angemeldeten Konto schon beim Anlegen entstanden sind, koennen an Konten haengen,
  die nie benutzt wurden.
- Offene Team-Einladungen (offene_team_einladungen): am Tag nach ihrem letzten Tag
  (EinladungRepository.offene_einladungen_loeschen_vor; wie lange gefragt wird, steht
  bei OFFENE_EINLADUNG_TAGE in services/einladung_service.py). Mit dem Konto auch bei
  nie benutzten Konten (TeamRepository.konten_loeschen).
- Suchereignisse (#495): Ist ein UTC-Tag abgeschlossen, werden seine Suchereignisse
  zum Tageszaehler der Suchen verdichtet (SearchTrackingRepository.verdichten_vor):
  Zahl der Suchen, der Suchen ohne Treffer und der Personen, kein Tagespseudonym.
  Das Pseudonym lebt so hoechstens bis zum naechsten Lauf nach Mitternacht. Der
  erste Lauf verdichtet auch die Tage, die bis dahin 90 Tage als Einzelzeilen
  blieben.
- Loeschauftraege nach dem Widerruf der Art.-9-Einwilligung (DSFA R9b): erledigte
  ERLEDIGTER_LOESCHAUFTRAG_TAGE nach dem Ausfuehren. So lange laesst sich auf eine
  Nachfrage oder Beschwerde belegen, wann der Loeschablauf lief; den Widerruf selbst
  belegt weiter die Zeile der Einwilligung. Offene bleiben: Sie sind Arbeit. Ueberfaellige
  offene meldet jeder Lauf als WARNING, nur mit ihrer Zahl.
- Verlauf der Schalter (#708, Entscheidung Maintainer 18.11.2026): Eintraege
  SCHALTER_VERLAUF_TAGE nach der Aenderung. Der aktuelle Admin-Wert in ``schalter``
  bleibt, er ist der Stand, nach dem der Dienst sich richtet.
- Tages- und Stundenzaehler von Team live (team_stunden, Basisfunktion seit v1.8.0,
  Jura-Akte 28.11.2026 und 19.12.2026): mit dem Wochenwechsel, also jeder Block vor Montag 0 Uhr
  (deutsche Zeit) der laufenden Woche. Danach bleibt nur der Wochenzaehler. Der Lauf um Mitternacht
  (UTC) faellt mit dem Wochenwechsel zusammen.
- Duell der Woche (team_duell_wochen, team_duelle): TEAM_DUELLE_TAGE nach der Woche;
  ohne Kennung, nur Zahlen je Team und Woche und die Liste je Duell.
- Stimmen haben keine eigene Frist: Aus ihnen entsteht die Guete eines Beitrags, sie
  leben so lange wie er und gehen mit ihm.

loeschen_im_takt ist ein eigener Hintergrund-Task aus main.py und laeuft taeglich und
zusaetzlich um Mitternacht (UTC). Wie beim Feedback haengt er nicht am abschaltbaren
Bereinigungsjob: Die Fristen stehen im Loeschkonzept ohne Bedingung.
"""

import asyncio
from datetime import date, datetime, time, timedelta, timezone
from functools import partial
from zoneinfo import ZoneInfo
from typing import Any, Dict, List, Optional

from core.logging import get_logger
from domain.interfaces.konten_im_realm import MAIL_GUELTIG_SEKUNDEN, INieBenutzteKonten
from domain.models.content_status import FELD_GELOESCHT_AM
from domain.themen_stimmen import THEMEN_STIMME_TAGE
from repositories.ankunft_repository import AnkunftRepository
from repositories.content_report_repository import ContentReportRepository
from repositories.interfaces.moderation_repository import IModerationRepository
from repositories.einwurf_repository import EinwurfRepository
from repositories.loeschauftrag_repository import LoeschauftragRepository
from repositories.schalter_repository import SchalterRepository
from repositories.search_tracking_repository import SearchTrackingRepository
from repositories.sperre_repository import SperreRepository
from repositories.team_fortschritt_repository import TeamFortschrittRepository
from repositories.team_repository import TeamRepository
from services.ankunft_service import ANKUNFT_TAGE
from services.erster_weg_service import ERSTER_WEG_TAGE
from services.vorgaenge_service import VORGAENGE_TAGE
from services.uebung_einreichung_service import ABGELEHNT_TAGE
from services.aufrufe_service import AUFRUFE_TAGE
from services.moderation_service import ModerationService
from utils.utc_tag import heute_utc, sekunden_bis_mitternacht, wochenbeginn

logger = get_logger(__name__)

MELDUNG_NACH_BEARBEITUNG_TAGE = 180
EINWURF_OHNE_BEITRAG_TAGE = 365
GELOESCHTER_BEITRAG_TAGE = 30
SPERRE_NACH_AUFHEBUNG_TAGE = 180
NIE_BENUTZTES_KONTO_TAGE = 30
ERLEDIGTER_LOESCHAUFTRAG_TAGE = 365
SCHALTER_VERLAUF_TAGE = 365
# Duell der Woche (ADR 0004, Ergaenzung 10.12.2026): Duellwert je Team und Woche und die
# Duelle; wie haeppchen_geuebt 400 Tage (Jura 10.12.2026: vertretbar).
TEAM_DUELLE_TAGE = 400
LOESCH_TAKT_SEKUNDEN = 24 * 60 * 60
# Scheitert das Verdichten der Suchereignisse, versucht der Task es nach dieser Zeit
# erneut statt erst um Mitternacht: Das Pseudonym soll den Tag nicht lange ueberleben.
VERDICHTEN_NACHHOLEN_SEKUNDEN = 60 * 60
# Ein Lauf in den ersten NACHZUEGLER_SEKUNDEN eines Tages bekommt nach so vielen
# Sekunden einen zweiten: Eine Suche kurz vor Mitternacht, deren Suchereignis erst
# nach dem ersten Lauf eingeht, behielte ihr Pseudonym sonst bis zur naechsten Mitternacht.
NACHZUEGLER_SEKUNDEN = 5 * 60
TAG_SEKUNDEN = 24 * 60 * 60


# Zaehler der geuebten Haeppchen je Tag, wie die uebrigen Tageszaehler.
HAEPPCHEN_TAGE_TAGE = 365


def _grenze(heute: date, tage: int) -> datetime:
    """Beginn (UTC) des aeltesten Tages, der bleibt; alles davor wird geloescht."""
    return datetime.combine(heute - timedelta(days=tage), time.min, timezone.utc)


def _geloescht_am(beitrag: Dict[str, Any]) -> Optional[date]:
    try:
        return date.fromisoformat(beitrag.get(FELD_GELOESCHT_AM) or "")
    except (TypeError, ValueError):
        return None


class LoeschfristenService:
    def __init__(
        self,
        meldungen: ContentReportRepository,
        einwuerfe: EinwurfRepository,
        beitraege: IModerationRepository,
        moderation: ModerationService,
        sperren: SperreRepository,
        konten: Optional[INieBenutzteKonten] = None,
        suchereignisse: Optional[SearchTrackingRepository] = None,
        loeschauftraege: Optional[LoeschauftragRepository] = None,
        schalter: Optional[SchalterRepository] = None,
        teams: Optional[TeamRepository] = None,
        ankuenfte: Optional[AnkunftRepository] = None,
        erster_weg: Optional[Any] = None,
        team_stunden: Optional[TeamFortschrittRepository] = None,
        haeppchen_geuebt: Optional[Any] = None,
        update_mail: Optional[Any] = None,
        aufrufe: Optional[Any] = None,
        team_duelle: Optional[Any] = None,
        loeschantraege: Optional[Any] = None,
        vorgaenge: Optional[Any] = None,
        uebung_einreichungen: Optional[Any] = None,
        themen_stimmen: Optional[Any] = None,
        haeppchen_tage: Optional[Any] = None,
        loesch_vermerke: Optional[Any] = None,
        offene_einladungen: Optional[Any] = None,
    ):
        # Vermerke ohne Person zum Loeschablauf nach ERLEDIGTER_LOESCHAUFTRAG_TAGE
        self._loesch_vermerke = loesch_vermerke
        # Abgelaufene offene Team-Einladungen (EinladungRepository)
        self._offene_einladungen = offene_einladungen
        # Themenwahlen je Konto nach THEMEN_STIMME_TAGE (Jura 23.12.)
        self._themen_stimmen = themen_stimmen
        # Abgelehnte Uebungs-Einreichungen nach ABGELEHNT_TAGE
        self._uebung_einreichungen = uebung_einreichungen
        self._meldungen = meldungen
        self._einwuerfe = einwuerfe
        self._beitraege = beitraege
        self._moderation = moderation
        self._sperren = sperren
        self._konten = konten
        self._suchereignisse = suchereignisse
        self._loeschauftraege = loeschauftraege
        self._schalter = schalter
        self._teams = teams
        self._ankuenfte = ankuenfte
        # Erster Weg je Kampagnenwort und Tag nach ERSTER_WEG_TAGE
        self._erster_weg = erster_weg
        # Aufrufe je Seite und Tag (#761) nach AUFRUFE_TAGE
        self._aufrufe = aufrufe
        self._team_stunden = team_stunden
        # Geuebte Kontern-Haeppchen (haeppchen_geuebt): nach HAEPPCHEN_GEUEBT_TAGE
        self._haeppchen_geuebt = haeppchen_geuebt
        # Nachweis der Update-Mail-Einwilligung: NACHWEIS_JAHRE nach dem Widerruf
        self._update_mail = update_mail
        # Duellwerte und Duelle (Duell der Woche) nach TEAM_DUELLE_TAGE
        self._team_duelle = team_duelle
        # Loeschantraege aus der App (Konto loeschen): ueberfaellige melden, Nachweise
        # erledigter nach ERLEDIGTER_LOESCHAUFTRAG_TAGE loeschen
        self._loeschantraege = loeschantraege
        # Vorgangszaehler (angefangen/abgeschlossen je Tag) nach VORGAENGE_TAGE
        self._vorgaenge = vorgaenge
        # Geuebte Haeppchen je Tag (haeppchen_tage) nach HAEPPCHEN_TAGE_TAGE
        self._haeppchen_tage = haeppchen_tage
        # True, wenn der letzte Lauf Suchereignisse nicht verdichten konnte.
        self.verdichten_offen = False

    async def fristen_anwenden(self, heute: Optional[date] = None) -> None:
        """
        Alle Fristen einmal anwenden. Ein Fehler in einer Datenart haelt die anderen
        nicht auf; der naechste Lauf holt nach, was liegen blieb.
        """
        heute = heute or heute_utc()
        if self._suchereignisse is not None:
            # Zuerst: das Pseudonym soll so kurz wie moeglich nach Mitternacht weg sein.
            self.verdichten_offen = not await self._frist_anwenden(
                self._suchereignisse.verdichten_vor,
                _grenze(heute, 0),
                "search events of closed days (compacted into day counters)",
            )
        if self._offene_einladungen is not None:
            await self._frist_anwenden(
                self._offene_einladungen.offene_einladungen_loeschen_vor,
                heute,
                "open team invitations",
            )
        await self._frist_anwenden(
            self._meldungen.bearbeitete_loeschen_vor,
            _grenze(heute, MELDUNG_NACH_BEARBEITUNG_TAGE),
            "handled reports",
        )
        await self._frist_anwenden(
            self._einwuerfe.ohne_beitrag_loeschen_vor,
            _grenze(heute, EINWURF_OHNE_BEITRAG_TAGE),
            "raw inputs",
        )
        await self._frist_anwenden(
            self._sperren.aufgehobene_loeschen_vor,
            _grenze(heute, SPERRE_NACH_AUFHEBUNG_TAGE),
            "lifted Sperren",
        )
        if self._uebung_einreichungen is not None:
            await self._frist_anwenden(
                self._uebung_einreichungen.abgelehnte_loeschen_vor,
                _grenze(heute, ABGELEHNT_TAGE),
                "rejected Uebung submissions",
            )
        if self._themen_stimmen is not None:
            await self._frist_anwenden(
                self._themen_stimmen.loeschen_vor,
                _grenze(heute, THEMEN_STIMME_TAGE),
                "Themen votes",
            )
        if self._loeschauftraege is not None:
            await self._frist_anwenden(
                self._loeschauftraege.erledigte_loeschen_vor,
                _grenze(heute, ERLEDIGTER_LOESCHAUFTRAG_TAGE),
                "completed Loeschauftraege",
            )
            await self._ueberfaellige_melden()
        if self._loesch_vermerke is not None:
            await self._frist_anwenden(
                self._loesch_vermerke.vermerke_loeschen_vor,
                heute - timedelta(days=ERLEDIGTER_LOESCHAUFTRAG_TAGE),
                "Loeschablauf notes",
            )
        if self._loeschantraege is not None:
            await self._frist_anwenden(
                self._loeschantraege.erledigte_loeschen_vor,
                _grenze(heute, ERLEDIGTER_LOESCHAUFTRAG_TAGE),
                "completed or withdrawn Loeschantraege",
            )
            await self._ueberfaellige_antraege_melden()
        if self._schalter is not None:
            await self._frist_anwenden(
                self._schalter.verlauf_loeschen_vor,
                _grenze(heute, SCHALTER_VERLAUF_TAGE),
                "Schalter history entries",
            )
        if self._ankuenfte is not None:
            await self._frist_anwenden(
                self._ankuenfte.loeschen_vor,
                _grenze(heute, ANKUNFT_TAGE),
                "Ankuenfte per Kampagnenwort and day",
            )
        if self._erster_weg is not None:
            await self._frist_anwenden(
                self._erster_weg.loeschen_vor,
                _grenze(heute, ERSTER_WEG_TAGE),
                "Erster Weg per Kampagnenwort and day",
            )
        if self._haeppchen_tage is not None:
            await self._frist_anwenden(
                self._haeppchen_tage.tage_loeschen_vor,
                _grenze(heute, HAEPPCHEN_TAGE_TAGE),
                "practised Kontern-Haeppchen per day",
            )
        if self._vorgaenge is not None:
            await self._frist_anwenden(
                self._vorgaenge.loeschen_vor,
                _grenze(heute, VORGAENGE_TAGE),
                "Vorgangszaehler per day",
            )
        if self._aufrufe is not None:
            await self._frist_anwenden(
                self._aufrufe.loeschen_vor,
                _grenze(heute, AUFRUFE_TAGE),
                "Aufrufe per page and day",
            )
        if self._team_stunden is not None:
            await self._frist_anwenden(
                self._team_stunden.stunden_loeschen_vor,
                datetime.combine(
                    wochenbeginn(heute), time.min, tzinfo=ZoneInfo("Europe/Berlin")
                ).astimezone(timezone.utc),
                "team hour counters of past weeks",
            )
        if self._haeppchen_geuebt is not None:
            from services.haeppchen_punkte_service import HAEPPCHEN_GEUEBT_TAGE

            await self._frist_anwenden(
                self._haeppchen_geuebt.loeschen_vor,
                _grenze(heute, HAEPPCHEN_GEUEBT_TAGE),
                "practised Kontern-Haeppchen",
            )
        if self._team_duelle is not None:
            await self._frist_anwenden(
                self._team_duelle.loeschen_vor,
                _grenze(heute, TEAM_DUELLE_TAGE),
                "team duel values and pairings",
            )
        if self._update_mail is not None:
            from domain.update_mail import NACHWEIS_JAHRE

            await self._frist_anwenden(
                self._update_mail.nachweise_loeschen_vor,
                _grenze(heute, NACHWEIS_JAHRE * 365),
                "Update-Mail consent proofs after withdrawal",
            )
        if self._konten is not None:
            await self._nie_benutzte_konten(heute)
        try:
            await self._geloeschte_beitraege(heute)
        except Exception as e:
            logger.error(
                f"Error removing deleted content: {type(e).__name__}", exc_info=True
            )

    async def _nie_benutzte_konten(self, heute: date) -> None:
        """
        Nie benutzte Konten im Realm loeschen und danach ihre Teamdaten. Auch wenn der
        Realm mittendrin abbricht, gehen die Teamdaten der schon geloeschten Konten.
        """
        geloescht: List[str] = []
        loeschen = self._konten.nie_benutzte_loeschen
        if self._teams is not None:
            loeschen = partial(loeschen, bei_geloescht=geloescht.append)
        await self._frist_anwenden(
            loeschen,
            _grenze(heute, NIE_BENUTZTES_KONTO_TAGE)
            - timedelta(seconds=MAIL_GUELTIG_SEKUNDEN),
            "never used accounts from invitations",
        )
        if not geloescht:
            return
        try:
            n = await asyncio.to_thread(self._teams.konten_loeschen, geloescht)
            logger.info(f"Deleted {n} Team memberships of never used accounts")
        except Exception as e:
            logger.error(
                f"Error deleting Team data of never used accounts: {type(e).__name__}",
                exc_info=True,
            )

    async def _ueberfaellige_antraege_melden(self) -> None:
        """Ueberfaellige Loeschantraege (Konto loeschen) als WARNING, ohne Kennungen."""
        try:
            n = await asyncio.to_thread(
                self._loeschantraege.ueberfaellige_zaehlen, datetime.now(timezone.utc)
            )
        except Exception as e:
            logger.error(
                f"Error counting overdue Loeschantraege: {type(e).__name__}",
                exc_info=True,
            )
            return
        if n:
            logger.warning(
                f"{n} Loeschantraege past their month, delete the accounts and mark "
                "them done under Moderation > Loeschauftraege"
            )

    async def _ueberfaellige_melden(self) -> None:
        """Ueberfaellige offene Loeschauftraege als WARNING, ohne Kennungen."""
        try:
            n = await asyncio.to_thread(
                self._loeschauftraege.ueberfaellige_zaehlen, datetime.now(timezone.utc)
            )
        except Exception as e:
            logger.error(
                f"Error counting overdue Loeschauftraege: {type(e).__name__}",
                exc_info=True,
            )
            return
        if n:
            logger.warning(
                f"{n} Loeschauftraege past their seven days, run them under "
                "Moderation > Loeschauftraege"
            )

    @staticmethod
    async def _frist_anwenden(loeschen_vor, grenze: datetime, was: str) -> bool:
        """Eine Frist in PostgreSQL oder im Realm anwenden; ein Fehler wird nur protokolliert.

        True, wenn sie angewendet wurde.
        """
        try:
            n = await asyncio.to_thread(loeschen_vor, grenze)
            logger.info(f"Deleted {n} {was} past their Loeschfrist")
            return True
        except Exception as e:
            logger.error(f"Error deleting old {was}: {type(e).__name__}", exc_info=True)
            return False

    async def _geloeschte_beitraege(self, heute: date) -> None:
        grenze = heute - timedelta(days=GELOESCHTER_BEITRAG_TAGE)
        ohne_tag: List[str] = []
        faellig: List[Dict[str, Any]] = []
        for beitrag in await self._beitraege.geloeschte_laden():
            tag = _geloescht_am(beitrag)
            if tag is None:
                ohne_tag.append(beitrag["id"])
            elif tag < grenze:
                faellig.append(beitrag)

        if ohne_tag:
            await self._beitraege.geloescht_am_setzen(ohne_tag, heute)

        entfernt = 0
        for beitrag in faellig:
            try:
                if await self._moderation.delete_content(
                    beitrag["id"], str(beitrag.get("content_type", "")), None
                ):
                    entfernt += 1
            except Exception as e:
                logger.error(
                    f"Error removing deleted content {beitrag['id']}: {type(e).__name__}",
                    exc_info=True,
                )
        logger.info(
            f"Removed {entfernt} of {len(faellig)} deleted contents past their "
            f"Loeschfrist, dated {len(ohne_tag)}"
        )


async def loeschen_im_takt(
    service: LoeschfristenService, takt_sekunden: float = LOESCH_TAKT_SEKUNDEN
) -> None:
    """
    Hintergrund-Task: wendet die Fristen sofort und dann taeglich an, spaetestens
    aber um Mitternacht (UTC), bis er abgebrochen wird. Konnten Suchereignisse nicht
    verdichtet werden, schon nach VERDICHTEN_NACHHOLEN_SEKUNDEN wieder; ein Lauf kurz
    nach Mitternacht bekommt nach NACHZUEGLER_SEKUNDEN einen zweiten.
    """
    while True:
        try:
            await service.fristen_anwenden()
        except Exception as e:
            logger.error(
                f"Error applying Loeschfristen: {type(e).__name__}", exc_info=True
            )
        bis_mitternacht = sekunden_bis_mitternacht()
        warten = min(takt_sekunden, bis_mitternacht + 1)
        if TAG_SEKUNDEN - bis_mitternacht < NACHZUEGLER_SEKUNDEN:
            # Der Lauf lag kurz nach Mitternacht: Nachzuegler des Vortags einsammeln.
            warten = min(warten, NACHZUEGLER_SEKUNDEN)
        if getattr(service, "verdichten_offen", False) is True:
            warten = min(warten, VERDICHTEN_NACHHOLEN_SEKUNDEN)
        await asyncio.sleep(warten)
