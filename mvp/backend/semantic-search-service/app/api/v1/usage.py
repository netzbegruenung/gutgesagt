"""
API endpoints for usage tracking functionality.
"""

import asyncio
import logging
from fastapi import APIRouter, HTTPException, Depends, Header, Request, Response
from typing import Any, Dict, Optional, Tuple
from pydantic import BaseModel
import uuid
from datetime import datetime, timedelta, timezone

from dependencies import (
    get_beitrag_laden,
    get_content_repository,
    get_aufrufer,
    get_meilensteine_service,
    get_muster_hinweise_service,
    get_nutzung_rate_limiter,
    get_punkte_service,
    get_settings,
    get_unbeantwortete_aussagen_service,
    get_current_user_optional,
    get_reference_service,
    require_admin,
    require_art9_einwilligung,
    require_user,
)
from utils.besucher_pseudonym import besucher_merkmal
from repositories.einwurf_repository import EinwurfRepository, get_einwurf_repository
from repositories.gesehene_nutzung_repository import (
    GeseheneNutzungRepository,
    get_gesehene_nutzung_repository,
)
from services.unbeantwortete_aussagen_service import (
    LIMIT_STANDARD,
    UnbeantworteteAussagenService,
)
from utils.client_identity import derive_client_key
from utils.device_category import derive_device_category
from utils.rate_limiter import RateLimiter
from services.entdoppelung import deckel_pruefwerte, pruefwert
from utils.aufrufer import ANONYM
from services.meilensteine_service import MeilensteineService
from services.abzeichen_service import AbzeichenService, get_abzeichen_service
from repositories.abzeichen_sichtbarkeit_repository import (
    get_abzeichen_sichtbarkeit_repository,
)
from domain.abzeichen_sichtbarkeit import (
    AKTUELLER_WORTLAUT as SICHTBARKEIT_WORTLAUT,
    MEHR_DAZU as SICHTBARKEIT_MEHR_DAZU,
    WORTLAUTE as SICHTBARKEIT_WORTLAUTE,
    UnbekannterWortlaut,
)
from services.punkte_service import PunkteService, gewichte_aus
from services.punkteflug_service import PunkteflugMesser
from domain.models.punkteflug import levelfelder
from domain.punkte_einwilligung import (
    AKTUELLER_WORTLAUT as PUNKTE_WORTLAUT,
    GELTENDE_WORTLAUTE as PUNKTE_GELTENDE_WORTLAUTE,
    WORTLAUTE as PUNKTE_WORTLAUTE,
)
from repositories.punkte_einwilligung_repository import (
    get_punkte_einwilligung_repository,
)
from services import spielgefuehl_service
from domain.spielgefuehl import Stufe as SpielgefuehlStufe
from services.gepostet_service import GepostetService, get_gepostet_service
from services.wirkung_service import get_wirkung_service
from domain.content_registry import BEITRAGSTYPEN_WERTE
from domain.team_fortschritt import Art as TeamArt
from domain.team_duell import Wirkung as DuellWirkung
from services.team_duell_service import duell_echo_async, duell_gepostet_async
from services.team_fortschritt_service import team_zaehlen_async
from services import antworten_hinweis
from services import rangliste_service
from services.art9_einwilligung_service import get_art9_einwilligung_service
from services.usage_tracking_service import get_usage_service
from services.beitrag_laden import BeitragLader, BeitragUnlesbar
from services.oft_genutzt_service import OftGenutztService, sichtbaren_beitrag_laden
from services.guete_service import guete_ergaenzen
from services.blockieren_service import ausblendbar, blockierte_kennungen
from services.beitrag_fuer_aufrufer import Aufrufer, fuer_aufrufer
from domain.models.commentary import Fassung
from domain.models.content_type import ContentType
from dtos.beitrag import BeitragResponse
from dtos.beitragstypen import ANTWORT_JE_TYP
from services.content.reference_service import ReferenceService
from services.cleanup.bereinigungsjob import get_bereinigungsjob
from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import log_pseudonym
from services.schalter_service import schalter_wirksam
from repositories.varianten_repository import (
    VariantenRepository,
    get_varianten_repository,
)
from services.varianten import varianten_ergaenzen

logger = logging.getLogger(__name__)


router = APIRouter()


class TrackUsageRequest(BaseModel):
    """
    Request model for tracking usage.

    Ohne Sitzungskennung (#446): Ein session_id, den ein alter Client noch
    mitschickt, ist ein unbekanntes Feld und wird verworfen.
    """

    # Die kopierte Fassung eines Kommentars (#355); bei anderen Beitragstypen
    # ohne Bedeutung und nicht gespeichert.
    fassung: Optional[Fassung] = None


class TrackUsageResponse(BaseModel):
    """Response model for tracking usage."""

    success: bool
    message: str
    usage_count: int


class UserUsageStatsResponse(BaseModel):
    """Response model for user usage statistics."""

    user_id: str
    unique_contents_contributed: int
    total_usage_count: int
    top_content: list[Dict[str, Any]]


class BesuchResponse(BaseModel):
    """
    Antwort auf einen Besuch: Grundlage der Rueckmeldung beim Anmelden und von "Seit
    deinem letzten Besuch" auf der Startseite. Alles Zaehlerstaende, kein Zeitpunkt.
    """

    nutzung_seit_letztem_besuch: int
    # Einwuerfe anderer seit dem zuletzt gesehenen Stand; nie negativ.
    neue_einwuerfe: int = 0
    # Wie viele Aussagen "Hier fehlt eine Antwort" gerade zeigt (hoechstens deren
    # Grenze); kein Stand, deshalb nennt die Startseite sie nicht "neu".
    unbeantwortete_aussagen: int = 0
    # Die Liste hat ihre Grenze erreicht: Es koennen mehr warten ("50+").
    unbeantwortete_aussagen_mehr: bool = False
    # Einwuerfe der Person, die andere in den letzten BESUCH_ZEITRAUM_TAGE Tagen
    # ausformuliert haben. Ein Zeitraum, kein Stand: dafuer wird nichts gespeichert.
    ausformulierte_einwuerfe: int = 0
    # Kommentare und Hintergrundinfos anderer aus den letzten BESUCH_ZEITRAUM_TAGE
    # Tagen, die Typen von "Frisch aus der Community". Ebenfalls ein Zeitraum.
    neue_beitraege: int = 0
    # Antworten anderer auf eigene Aussagen aus den letzten BESUCH_ZEITRAUM_TAGE Tagen
    # (#760, services/antworten_hinweis.py). Basisfunktion seit dem Schalter-Umbau;
    # None nur, wenn die Zahl nicht zu lesen war.
    antworten_auf_eigene_aussagen: Optional[int] = None
    # Wirkungs-Echo (#790): wie oft die eigenen Beitraege seit dem letzten Besuch als
    # oeffentlich gepostet gemeldet wurden, als Zaehlerstand wie die Nutzung
    # (gesehene_nutzung.echo, kein Zeitpunkt). None, solange der Schalter
    # wirkungs_echo aus ist.
    neu_oeffentlich_gepostet: Optional[int] = None
    # Danke (#791, Rundgang 28.11. Fund 8): wie oft sich andere seit dem letzten Besuch
    # fuer die eigenen Beitraege bedankt haben, Zaehlerstand wie das Echo
    # (gesehene_nutzung.danke). None, solange der Schalter wirkungs_echo aus ist.
    neu_danke: Optional[int] = None
    # Der allererste Besuch dieses Kontos: Es gab noch keinen Stand. Dann gibt es kein
    # "seit deinem letzten Besuch", die Startseite laesst den Block weg (Review
    # Spielgefuehl 25.11.). Abgeleitet aus der vorhandenen Zeile, nichts Neues gespeichert.
    erster_besuch: bool = False


# So lange warten die Nebenzahlen (alles ausser der Nutzung) hoechstens; danach gilt
# 0, damit die Rueckmeldung zur Nutzung beim Anmelden nicht auf sie wartet.
BESUCH_NEBENZAHLEN_TIMEOUT_S = 1.5

# Zeitraum der Kacheln ohne Zaehlerstand ("in 7 Tagen"), wie der Zuwachs in Meine
# Beitraege. Ein Stand je Konto wie bei den Einwuerfen braeuchte neue Spalten und
# eine Erweiterung der Datenschutzerklaerung ("nur zwei Zahlen").
BESUCH_ZEITRAUM_TAGE = 7

# Die Typen, die /content/recent ("Frisch aus der Community") zeigt: Die Kachel
# "neue Beitraege" fuehrt dorthin und zaehlt deshalb dieselben.
FRISCH_TYPEN = (ContentType.COMMENTARY.value, ContentType.GENERIC_TEXT.value)


class PunkteRegelnResponse(BaseModel):
    """
    Wie Punkte entstehen, fuer die Erklaerung "So entstehen Punkte" auf der Seite
    Fortschritt: die Gewichte und Tagesdeckel aus der Konfiguration (core/config.py
    ``punkte_*``, domain/punkte.py), damit der Text nie andere Zahlen nennt als die
    Rechnung. ``quests``: ob Quest-Punkte gerade vergeben werden (Schalter team_quests).
    """

    nutzung: int
    zustimmung: int
    beitrag: int
    einwurf_ausformuliert: int
    deckel_tun_je_tag: int
    bewertung: int
    deckel_bewertungen_je_tag: int
    quest: int
    deckel_quests_je_tag: int
    quests: bool


def punkte_regeln(settings: Settings) -> PunkteRegelnResponse:
    gewichte = gewichte_aus(settings)
    return PunkteRegelnResponse(
        nutzung=gewichte.nutzung,
        zustimmung=gewichte.zustimmung,
        beitrag=gewichte.beitrag,
        einwurf_ausformuliert=gewichte.einwurf_ausformuliert,
        deckel_tun_je_tag=gewichte.deckel_tun_je_tag,
        bewertung=gewichte.bewertung,
        deckel_bewertungen_je_tag=gewichte.deckel_bewertungen_je_tag,
        quest=gewichte.quest,
        deckel_quests_je_tag=gewichte.deckel_quests_je_tag,
        quests=schalter_wirksam("team_quests", settings),
    )


class PunkteResponse(BaseModel):
    """Der eigene Punktestand je Stufe (ADR 0004, #352)."""

    tun: int
    quests: int
    wirkung: int
    gesamt: int
    # Davon (in ``tun`` enthalten) fuers Bewerten fremder Beitraege: die eigene
    # Aufschluesselung auf der Seite Fortschritt, aus denselben Daten wie ``tun``
    bewertungen: int = 0
    # False fuer Startkonten und ohne Einwilligung "Punkte und Meilensteine": Das
    # Konto hat keine Punkte (GLOSSARY.md "Punkte"), das Frontend zeigt dann keinen Stand.
    sammelt: bool = True
    # false: Schalter punkte aus (statt 404, docs/ARCHITECTURE.md "Automatisch
    # abgefragte Endpunkte"); die Zahlen sind dann 0 und ohne Bedeutung
    aktiv: bool = True
    # Wie die Punkte entstehen (Erklaerung auf der Seite Fortschritt); nur mit Stand
    regeln: Optional[PunkteRegelnResponse] = None
    # Level (Schalter punkteflug, domain/level.py): aus ``gesamt`` gerechnet, nichts
    # gespeichert; null ohne Schalter oder ohne Stand. ``level_punkte`` sind die Punkte
    # seit Beginn des Levels, ``level_spanne`` die bis zum naechsten (Fortschritt).
    level: Optional[int] = None
    level_punkte: Optional[int] = None
    level_spanne: Optional[int] = None


class MeilensteinResponse(BaseModel):
    """
    Ein Meilenstein mit Stand (#351); ``erreicht`` ab ``stand >= schwelle``. ``bild``
    ist ein Pfad unter public/ des Frontends, ``art`` ``weg`` eine Wegmarke, die nicht
    fuers Abzeichen zaehlt (domain/meilensteine.py).
    """

    kennung: str
    name: str
    untertitel: str
    beschreibung: str
    bild: str
    bildnachweis: str
    art: str
    schwelle: int
    stand: int
    erreicht: bool


class MeilensteineResponse(BaseModel):
    """Die eigenen Meilensteine; leer fuer Startkonten und ohne Einwilligung zu Punkten."""

    meilensteine: list[MeilensteinResponse]
    # false: Schalter punkte aus
    aktiv: bool = True


class SichtbarkeitWortlaut(BaseModel):
    kennung: str
    text: str
    # Aufklappbar unter der Frage: was die Einwilligung ausserdem wissen muss.
    mehr_dazu: str


class AbzeichenSichtbarkeitResponse(BaseModel):
    """Ob die Person gefragt wurde und was sie geantwortet hat (#351)."""

    gefragt: bool
    zeigen: Optional[bool]
    aktueller_wortlaut: SichtbarkeitWortlaut
    # false: Schalter abzeichen_sichtbar aus; dann wird nicht gefragt
    aktiv: bool = True


class AbzeichenSichtbarkeitRequest(BaseModel):
    zeigen: bool
    wortlaut: str


class PunkteEinwilligungWortlaut(BaseModel):
    kennung: str
    text: str


class PunkteEinwilligungResponse(BaseModel):
    """
    Die Einwilligung "Punkte und Meilensteine" der Person (#351): ob sie gilt, zu
    welchem Wortlaut sie zuletzt geantwortet hat, und der Wortlaut fuer das Haekchen.
    """

    eingewilligt: bool
    wortlaut: Optional[str] = None
    aktueller_wortlaut: PunkteEinwilligungWortlaut
    # false: Schalter punkte aus; dann gibt es nichts, wozu man einwilligen koennte,
    # und das Haekchen wird nicht angeboten
    aktiv: bool = True


class PunkteEinwilligungRequest(BaseModel):
    eingewilligt: bool
    wortlaut: str


class GepostetResponse(BaseModel):
    """Wie viele verschiedene Personen diese Kalenderwoche "Ja, gepostet" gemeldet haben (#643)."""

    personen_diese_woche: int
    # Wirkungs-Echo (#790): Ob das Frontend beim Melden den Beitrag nennen soll. Nur
    # mit Schalter wirkungs_echo; sonst schickt es keinen, und der Server erfaehrt
    # wie bisher nicht, welcher Beitrag gepostet wurde.
    beitrag_nennen: bool = False
    # Nur GET: false ohne Schalter gepostet und fuer Startkonten (statt 404); dann
    # bietet das Frontend "Ja, gepostet" nicht an
    angeboten: bool = True
    # Nur POST und nur mit Schalter team_stand (sonst None): fuer wie viele eigene Teams
    # diese Meldung gerade gezaehlt wurde, je Person, Team und Woche einmal (0 auch beim
    # zweiten Melden der Woche). Ohne Teamnamen; ab 1 sagt das Frontend "zaehlt diese
    # Woche auch fuer dein Team".
    teams_gezaehlt: Optional[int] = None


class GepostetRequest(BaseModel):
    """Optional der gepostete Beitrag (#790); ohne Schalter wirkungs_echo verworfen."""

    content_id: Optional[str] = None


class DankeResponse(BaseModel):
    """
    Ob das Danke gezaehlt wurde (#791). Keine Summe: Die sieht nur die Autorin, in
    "Meine Beitraege".
    """

    gezaehlt: bool


class TrendingContentResponse(BaseModel):
    """Response model for trending content."""

    trending: list[Dict[str, Any]]


class OftGenutztResponse(BaseModel):
    """Die Beitraege fuer "Diese Woche oft genutzt", leer bei zu wenig Nutzung."""

    results: list[Dict[str, Any]]


class CleanupStatusResponse(BaseModel):
    """Response model for cleanup service status."""

    running: bool
    retention_days: int
    last_cleanup: Optional[str]
    last_cleanup_count: int
    next_cleanup: Optional[str]


class CleanupResultResponse(BaseModel):
    """Response model for cleanup operation result."""

    success: bool
    deleted_count: int
    message: str


async def _eingewilligt(kennung: str) -> bool:
    """
    Hat das Konto eine geltende Art.-9-Einwilligung (#559)? Je Aufruf aus der
    Datenbank gefragt, damit ein Widerruf sofort wirkt. Anders als
    ``require_art9_einwilligung`` kein Fehler, wenn sie nicht lesbar ist: Gezaehlt
    wird trotzdem (Kopieren ist Lesen), im Zweifel aber als nicht erteilt.
    """
    try:
        return await asyncio.to_thread(
            get_art9_einwilligung_service().eingewilligt, kennung
        )
    except Exception as e:
        logger.error(
            f"Art.-9-Einwilligung beim Zaehlen nicht lesbar: {type(e).__name__}",
            exc_info=True,
        )
        return False


async def _punkte_eingewilligt(kennung: str, settings: Settings) -> bool:
    """
    Gilt fuer das Konto die Einwilligung "Punkte und Meilensteine" (#351)? Fuer die
    Muster-Hinweise; im Zweifel nicht erteilt, der Zaehler laeuft trotzdem.

    Mit Schalter spielgefuehl_buehne: Stufe fuer_mich oder rangliste, deren Wortlaut
    den Schutz gegen Absprachen einschliesst (domain/spielgefuehl.py); bei "aus" nicht.
    """
    try:
        if spielgefuehl_service.buehne_aktiv(settings):
            return await asyncio.to_thread(
                spielgefuehl_service.stufe_punkte_wirksam, kennung
            )
        return await asyncio.to_thread(
            get_punkte_einwilligung_repository().eingewilligt, kennung
        )
    except Exception as e:
        logger.error(
            f"Einwilligung Punkte beim Zaehlen nicht lesbar: {type(e).__name__}",
            exc_info=True,
        )
        return False


@router.post("/content/{content_id}/usage", response_model=TrackUsageResponse)
async def track_content_usage(
    content_id: str,
    body: TrackUsageRequest,
    request: Request,
    user_agent: Optional[str] = Header(None),
    aufrufer: Optional[str] = Depends(get_current_user_optional),
    laden: BeitragLader = Depends(get_beitrag_laden),
    settings: Settings = Depends(get_settings),
    limiter: RateLimiter = Depends(get_nutzung_rate_limiter),
):
    """
    Track that a content item was used (copied).

    This endpoint should be called when a user clicks the copy button.
    It increments the usage counter for the specified content.

    Die eigene Kopie zaehlt nicht: Der Zaehler soll sagen, wie oft andere einen
    Beitrag brauchbar fanden. Wer den eigenen Text kopiert - um ihn zu posten, zu
    pruefen oder weiterzuschreiben -, erhoeht ihn nicht. Geprueft wird hier und
    nicht im Frontend, weil das Frontend seine eigene Kennung nur kennt, solange es
    ihm passt; ``X-User`` setzt das BFF (IdentityHeaderTransform.cs), der Client
    kann ihn nicht faelschen.

    Der User-Agent wird sofort zu einer groben Geraetekategorie verdichtet; der
    Rohwert wird nicht weitergereicht und nicht gespeichert. Die IP-Adresse wird
    gar nicht mehr angefasst, und eine Kennung der Person oder des Browsers haelt
    das Ereignis seit #446 auch nicht mehr fest.
    """
    logger.debug(f"Tracking usage for content {content_id}")
    # Rate-Limit (#352): angemeldet je Kennung, sonst je Adresse (derive_client_key,
    # ein prozesslokaler Hash, der nirgends gespeichert wird).
    angemeldet = aufrufer and aufrufer != ANONYM
    if await limiter.is_rate_limited(
        f"user:{aufrufer}" if angemeldet else derive_client_key(request)
    ):
        raise HTTPException(status_code=429, detail="Too many copies. Please wait.")
    try:
        # Validate content_id format
        try:
            content_uuid = uuid.UUID(content_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid content ID format")

        service = get_usage_service()

        # Den Beitrag gibt es wirklich? Sonst zaehlte ein alter Link eine Nutzung
        # auf eine ID, hinter der nichts steht. Ist er da, aber unlesbar, wird im
        # Zweifel gezaehlt - wem er gehoert, ist dann nicht feststellbar.
        try:
            beitrag = await laden(content_uuid)
        except BeitragUnlesbar:
            beitrag = None
            unlesbar = True
        else:
            unlesbar = False

        if beitrag is None and not unlesbar:
            raise HTTPException(status_code=404, detail="Content not found")

        # Die eigene Kopie: nicht zaehlen, aber auch kein Fehler - das Frontend hat
        # nichts falsch gemacht, es hat nur nichts zu melden.
        if (
            beitrag is not None
            and aufrufer
            and aufrufer != ANONYM
            and beitrag.original_author == aufrufer
        ):
            logger.debug(f"Own content {content_id} copied by its author, not counted")
            return TrackUsageResponse(
                success=True,
                message="Own content is not counted",
                usage_count=service.get_content_usage(content_id),
            )

        # Ein Startkonto vergibt keine Nutzung (GLOSSARY.md "Startkonto", #352): weder
        # in Meine Beitraege, der Rueckmeldung beim Anmelden, "Diese Woche oft genutzt"
        # oder den Punkten. Wie die eigene Kopie kein Fehler.
        # ANNAHME (#352): auch nicht am Zaehler der Karte, der sonst jede Nutzung
        # zaehlt; "vergibt keine Nutzung" gilt dort ebenso.
        if settings.ist_startkonto(aufrufer):
            logger.debug(f"Content {content_id} copied by a Startkonto, not counted")
            return TrackUsageResponse(
                success=True,
                message="Usage by a Startkonto is not counted",
                usage_count=service.get_content_usage(content_id),
            )

        # Ohne geltende Art.-9-Einwilligung (#559) zaehlt die Kopie am Zaehler der
        # Karte - Kopieren ist Lesen und bleibt offen (#556 F489-2) -, aber es
        # entsteht nichts, was ihr Konto mit dem Beitrag verbindet: kein Pruefwert
        # (also keine entdoppelte Nutzung und keine Wirkung fuer die Autorin) und
        # kein Paar-Pruefwert fuer die Muster-Hinweise.
        eingewilligt = bool(angemeldet) and await _eingewilligt(aufrufer)

        # User-Agent hier verdichten, nicht weiter unten: ab dieser Zeile
        # existiert der Rohwert im weiteren Ablauf nicht mehr.
        device_category = derive_device_category(user_agent)

        # Fassungen hat nur der Kommentar. Bei einem unlesbaren Beitrag ist der Typ
        # unbekannt: Dann zaehlt die Nutzung, aber keine Fassung.
        fassung = (
            body.fassung.value
            if body.fassung
            and beitrag is not None
            and beitrag.content_type == ContentType.COMMENTARY
            else None
        )

        # Ein Zeitpunkt fuer Pruefwert, seinen Tag und die Muster-Hinweise: Sonst
        # gehoerten sie kurz vor Mitternacht (UTC) zu verschiedenen Tagen.
        jetzt = datetime.now(timezone.utc)

        # Entdoppelung fuer Punkte und "oft genutzt" (#352): angemeldet je Kennung,
        # sonst je Besuchermerkmal (#446), je Beitrag und UTC-Tag. Ein Konto ohne
        # Einwilligung bekommt keinen (#559).
        deckel = None
        if not angemeldet:
            wert = pruefwert(aufrufer, besucher_merkmal(request), content_uuid, jetzt)
            # Ohne Anmeldung ist die eigene Kopie nicht zu erkennen (Befund 9): je
            # Beitrag und Tag zaehlen hoechstens die ersten N, egal von wem.
            deckel = deckel_pruefwerte(
                content_uuid, settings.punkte_nutzung_ohne_anmeldung_je_tag, jetzt
            )
        elif eingewilligt:
            wert = pruefwert(aufrufer, None, content_uuid, jetzt)
        else:
            wert = None

        # Track usage
        logger.debug(f"Calling usage service for content {content_id}")
        success = service.track_content_usage(
            content_id=str(content_uuid),
            device_category=device_category,
            fassung=fassung,
            pruefwert=wert,
            tag=jetzt.date(),
            deckel=deckel,
        )

        if not success:
            logger.error(f"Failed to track usage for content {content_id}")
            raise HTTPException(status_code=500, detail="Failed to track usage")

        # Fuer die Muster-Hinweise (#352), nur mit Punkten. Ein Fehler hier kostet
        # die Nutzung nicht, sie ist schon gezaehlt. Kein Depends: Ohne Punkte soll
        # der Dienst gar nicht erst entstehen.
        # Erkannt wird gegenseitige Nutzung innerhalb von MUSTER_FENSTER_TAGE (sieben)
        # Tagen; gemerkt wird dafuer nur ein Paar-Pruefwert mit einem Schluessel im
        # Speicher (services/entdoppelung.py, DSFA Risiko 2).
        # Ein Muster-Hinweis nennt beide Konten: Er steht im Wortlaut der Einwilligung
        # "Punkte und Meilensteine" (#351), nicht mehr in der Art.-9-Einwilligung. Haben
        # nicht beide sie gegeben (oder hat eine widerrufen), keine Meldung - sonst
        # ergaebe ein frueherer Paar-Pruefwert noch einen Hinweis mit ihrer Kennung.
        if (
            schalter_wirksam("spielgefuehl_buehne", settings)
            and angemeldet
            and beitrag is not None
            and await _punkte_eingewilligt(aufrufer, settings)
            and await _punkte_eingewilligt(beitrag.original_author, settings)
        ):
            try:
                await asyncio.to_thread(
                    get_muster_hinweise_service().nutzung_melden,
                    aufrufer,
                    beitrag.original_author,
                    jetzt,
                )
            except Exception as e:
                logger.error(
                    f"Pattern check for content {content_id} failed: {type(e).__name__}"
                )

        # Duell der Woche: Nutzung ausserhalb beider Teams zaehlt fuer die Teams der
        # Autorin (entdoppelt und gedeckelt im Arbeitsspeicher). Ohne Einwilligung kein
        # Pruefwert und damit auch hier nichts; Fehler nur im Log.
        if beitrag is not None and (wert is not None):
            await duell_echo_async(
                aufrufer if angemeldet else None,
                None if angemeldet else besucher_merkmal(request),
                str(content_uuid),
                beitrag.original_author,
                DuellWirkung.NUTZUNG,
            )

        # Get updated count
        usage_count = service.get_content_usage(content_id)
        logger.info(
            f"Successfully tracked usage for content {content_id}, new count: {usage_count}"
        )

        return TrackUsageResponse(
            success=True, message="Usage tracked successfully", usage_count=usage_count
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(
            f"Error tracking usage for content {content_id}: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("/content/{content_id}/usage", response_model=Dict[str, int])
async def get_content_usage(
    content_id: str, settings: Settings = Depends(get_settings)
):
    """
    Get the usage count for a specific content item.
    """
    try:
        # Validate content_id format
        try:
            uuid.UUID(content_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid content ID format")

        service = get_usage_service()
        usage_count = service.get_content_usage(content_id)

        return {"usage_count": usage_count}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(
            f"Error getting usage for content {content_id}: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("/users/me/usage-stats", response_model=UserUsageStatsResponse)
async def eigene_nutzungsstatistik(
    current_user: str = Depends(require_user),
):
    """
    Wie oft andere die Beitraege der angemeldeten Person genutzt haben.

    Die Person kommt aus ``X-User`` (gesetzt vom BFF), nicht aus dem Pfad: ein Pfad
    mit Kennung stuende im Zugriffslog jedes Webservers davor (#284).
    """
    try:
        service = get_usage_service()
        stats = await service.get_user_usage_stats(current_user)

        return UserUsageStatsResponse(**stats)

    except Exception as e:
        logger.error(
            f"Nutzungsstatistik fuer {log_pseudonym(current_user)} nicht geladen: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")


class PunkteStatusResponse(BaseModel):
    """Welche Schalter der Punkte an sind (``GET /punkte/status``)."""

    aktiv: bool
    abzeichen_sichtbar: bool
    # Spielgefuehl als eine Einstellung (Schalter spielgefuehl_buehne)
    spielgefuehl_buehne: bool = False


@router.get("/punkte/status", response_model=PunkteStatusResponse)
async def punkte_status(settings: Settings = Depends(get_settings)):
    """
    Ob die Punkte wirksam sind (``spielgefuehl_buehne``, seit der Schalter-Diaet
    14.12.2026 Basisfunktion, also immer, services/schalter_service.py); ``abzeichen_sichtbar`` ist seit dem Schalter-Umbau
    immer false.
    Ohne Anmeldung lesbar und ohne Personenbezug: Das Frontend fragt hier einmal und ruft
    punkte, meilensteine und abzeichen-sichtbarkeit nur bei eingeschaltetem Schalter auf,
    statt deren 404 abzuwarten (UX-Review B20, Entscheidung Maintainer 13.11.2026).
    """
    buehne = spielgefuehl_service.buehne_aktiv(settings)
    return PunkteStatusResponse(
        aktiv=schalter_wirksam("spielgefuehl_buehne", settings),
        # Im neuen Modell gibt es keine Abzeichen am Namen (domain/spielgefuehl.py).
        # Abzeichen am Namen gibt es seit dem Schalter-Umbau nicht mehr, nur in der
        # Rangliste (Schalter abzeichen_sichtbar entfallen); das Feld bleibt fuer
        # aeltere Frontends.
        abzeichen_sichtbar=False,
        spielgefuehl_buehne=buehne,
    )


@router.get("/users/me/punkte", response_model=PunkteResponse)
async def eigene_punkte(
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
    service: PunkteService = Depends(get_punkte_service),
):
    """
    Die Punkte der angemeldeten Person, je Stufe und gesamt (#352). Nur die Person
    selbst sieht sie; Ranglisten kommen spaeter mit eigenem Opt-in.

    Ohne ``punkte_aktiv`` ``aktiv: false``: Die Funktion gibt es dann nicht (kein 404,
    "Meine Beitraege" fragt automatisch). Die Person kommt aus ``X-User``, nicht aus
    dem Pfad (#284).
    """
    if not schalter_wirksam("spielgefuehl_buehne", settings):
        return PunkteResponse(
            tun=0, quests=0, wirkung=0, gesamt=0, sammelt=False, aktiv=False
        )
    try:
        stand = await service.punkte(current_user)
    except Exception as e:
        logger.error(
            f"Punkte fuer {log_pseudonym(current_user)} nicht berechnet: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")
    level = PunkteflugMesser(lambda: service, settings).level(stand)
    return PunkteResponse(
        tun=stand.tun,
        quests=stand.quests,
        wirkung=stand.wirkung,
        gesamt=stand.gesamt,
        bewertungen=stand.bewertungen,
        sammelt=stand.sammelt,
        regeln=punkte_regeln(settings) if stand.sammelt else None,
        **(levelfelder(level) if level is not None else {}),
    )


@router.get("/users/me/meilensteine", response_model=MeilensteineResponse)
async def eigene_meilensteine(
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
    service: MeilensteineService = Depends(get_meilensteine_service),
):
    """
    Die Meilensteine der angemeldeten Person (#351), fuer "Meine Beitraege". Nur die
    Person selbst sieht sie; ein Abzeichen fuer andere braucht eine eigene Zustimmung
    zur Sichtbarkeit, die es noch nicht gibt (ADR 0004).

    Wie die Punkte hinter ``punkte_aktiv`` (sonst leer mit ``aktiv: false``): Beide
    stuetzen sich auf dieselbe Einwilligung und dieselbe DSFA. Die Person kommt aus
    ``X-User``.
    """
    if not schalter_wirksam("spielgefuehl_buehne", settings):
        return MeilensteineResponse(meilensteine=[], aktiv=False)
    try:
        meilensteine = await service.meilensteine(current_user)
    except Exception as e:
        logger.error(
            f"Meilensteine fuer {log_pseudonym(current_user)} nicht berechnet: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")
    return MeilensteineResponse(
        meilensteine=[
            MeilensteinResponse(
                kennung=m.kennung,
                name=m.name,
                untertitel=m.untertitel,
                beschreibung=m.beschreibung,
                bild=m.bild,
                bildnachweis=m.bildnachweis,
                art=m.art,
                schwelle=m.schwelle,
                stand=m.stand,
                erreicht=m.erreicht,
            )
            for m in meilensteine
        ]
    )


def _abzeichen_dienst_oder_aus(
    settings: Settings = Depends(get_settings),
) -> Optional[AbzeichenService]:
    """
    Fuer den Abruf: immer None statt 404 (automatisch abgefragt). Abzeichen am
    Anzeigenamen gibt es seit dem Schalter-Umbau (27.11.) nicht mehr, nur in der
    Rangliste des Pakets Spielgefuehl.
    """
    return None


def _sichtbarkeit_wortlaut() -> SichtbarkeitWortlaut:
    return SichtbarkeitWortlaut(
        kennung=SICHTBARKEIT_WORTLAUT,
        text=SICHTBARKEIT_WORTLAUTE[SICHTBARKEIT_WORTLAUT],
        mehr_dazu=SICHTBARKEIT_MEHR_DAZU[SICHTBARKEIT_WORTLAUT],
    )


@router.get(
    "/users/me/abzeichen-sichtbarkeit", response_model=AbzeichenSichtbarkeitResponse
)
async def abzeichen_sichtbarkeit(
    current_user: str = Depends(require_user),
    dienst: Optional[AbzeichenService] = Depends(_abzeichen_dienst_oder_aus),
):
    """
    Die Antwort der Person auf die Frage, ob andere Angemeldete ihre
    Meilenstein-Abzeichen sehen (#351, GLOSSARY.md "Zustimmung zur Sichtbarkeit").
    Ohne Schalter ``aktiv: false``.
    """
    if dienst is None:
        return AbzeichenSichtbarkeitResponse(
            gefragt=False,
            zeigen=None,
            aktueller_wortlaut=_sichtbarkeit_wortlaut(),
            aktiv=False,
        )
    try:
        antwort = await asyncio.to_thread(dienst.sichtbarkeit, current_user)
    except Exception as e:
        logger.error(
            f"Sichtbarkeit fuer {log_pseudonym(current_user)} nicht gelesen: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")
    return AbzeichenSichtbarkeitResponse(
        gefragt=antwort is not None,
        zeigen=antwort.zeigen if antwort else None,
        aktueller_wortlaut=_sichtbarkeit_wortlaut(),
    )


def _abzeichen_nein_ohne_dienst(user_id: str, wortlaut: str) -> None:
    """Nein zur Sichtbarkeit, wenn die Abzeichen aus sind: nur festhalten."""
    if wortlaut not in SICHTBARKEIT_WORTLAUTE:
        raise UnbekannterWortlaut(wortlaut)
    get_abzeichen_sichtbarkeit_repository().antworten(user_id, False, wortlaut)
    dienst = get_abzeichen_service()
    if dienst is not None:
        dienst.vergessen(user_id)


@router.put("/users/me/abzeichen-sichtbarkeit", status_code=204)
async def abzeichen_sichtbarkeit_antworten(
    request: AbzeichenSichtbarkeitRequest,
    current_user: str = Depends(require_user),
    dienst: Optional[AbzeichenService] = Depends(_abzeichen_dienst_oder_aus),
):
    """
    Ja oder Nein zur Sichtbarkeit, jederzeit aenderbar. Ein Nein nimmt das Abzeichen
    sofort weg. Ohne Art.-9-Einwilligung offen wie jedes Zuruecknehmen; ein Ja zeigt
    dann nichts, weil es ohne sie keine Meilensteine gibt. Ein Nein auch ohne die
    Schalter und im Spielgefuehl-Modell (Widerruf so einfach wie die Einwilligung,
    Art. 7 Abs. 3 DSGVO), ein Ja dann nicht (409): Sonst gaelte ein altes Ja nach dem
    Wiedereinschalten ungefragt weiter.
    """
    if dienst is None and request.zeigen:
        raise HTTPException(status_code=409, detail="Not active")
    try:
        if dienst is not None:
            await dienst.antworten(current_user, request.zeigen, request.wortlaut)
        else:
            await asyncio.to_thread(
                _abzeichen_nein_ohne_dienst, current_user, request.wortlaut
            )
    except UnbekannterWortlaut:
        raise HTTPException(status_code=422, detail="Unbekannter Wortlaut")
    except Exception as e:
        logger.error(
            f"Sichtbarkeit fuer {log_pseudonym(current_user)} nicht gespeichert: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")
    return Response(status_code=204)


def _punkte_einwilligung_angeboten(settings: Settings) -> bool:
    """
    Ohne punkte_aktiv gibt es nichts, wozu man einwilligen koennte. Ebenso im neuen
    Modell: Dort waehlt die Person die Stufe des Spielgefuehls.
    """
    # Seit dem Schalter-Umbau (27.11.) sind die Punkte Teil des Pakets Spielgefuehl:
    # Diese Einwilligung wird nie mehr angeboten. Der Pfad bleibt als totes altes
    # Modell stehen, bis es ganz entfernt wird.
    return schalter_wirksam(
        "spielgefuehl_buehne", settings
    ) and not spielgefuehl_service.buehne_aktiv(settings)


@router.get("/users/me/punkte-einwilligung", response_model=PunkteEinwilligungResponse)
async def punkte_einwilligung(
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
):
    """
    Die Einwilligung "Punkte und Meilensteine" der Person (#351) und der Wortlaut
    fuers Haekchen. Nichts ist vorausgewaehlt: ``eingewilligt`` ist False, bis die
    Person selbst einwilligt. Ohne ``punkte_aktiv`` ``aktiv: false`` ohne
    Datenbankabfrage (kein 404: "Meine Beitraege" und die Einstellungen fragen
    automatisch).
    """
    wortlaut_aktuell = PunkteEinwilligungWortlaut(
        kennung=PUNKTE_WORTLAUT, text=PUNKTE_WORTLAUTE[PUNKTE_WORTLAUT]
    )
    # Im neuen Modell (Schalter spielgefuehl_buehne) gibt es diese Einwilligung
    # nicht mehr: aktiv false, die App fragt stattdessen nach dem Spielgefuehl.
    if not schalter_wirksam(
        "spielgefuehl_buehne", settings
    ) or spielgefuehl_service.buehne_aktiv(settings):
        return PunkteEinwilligungResponse(
            eingewilligt=False, aktueller_wortlaut=wortlaut_aktuell, aktiv=False
        )
    try:
        stand = await asyncio.to_thread(
            get_punkte_einwilligung_repository().lesen, current_user
        )
    except Exception as e:
        logger.error(
            f"Einwilligung Punkte fuer {log_pseudonym(current_user)} nicht gelesen: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")
    return PunkteEinwilligungResponse(
        eingewilligt=stand is not None and stand.gilt,
        wortlaut=stand.wortlaut if stand else None,
        aktueller_wortlaut=wortlaut_aktuell,
    )


@router.put("/users/me/punkte-einwilligung", status_code=204)
async def punkte_einwilligung_antworten(
    request: PunkteEinwilligungRequest,
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
):
    """
    Einwilligen oder widerrufen, jederzeit. Einwilligen geht nur zu einem geltenden
    Wortlaut und nur, solange die Einwilligung angeboten wird (sonst 409). Widerrufen
    geht immer, auch ohne Schalter und im Spielgefuehl-Modell (Art. 7 Abs. 3 DSGVO).
    Ein Widerruf wirkt sofort: Punkte und Meilensteine werden je Abruf berechnet und
    fragen die Einwilligung; das Abzeichen am Namen verschwindet, die Muster-Hinweise
    mit der Person werden geloescht.
    """
    if request.eingewilligt and not _punkte_einwilligung_angeboten(settings):
        raise HTTPException(status_code=409, detail="Not active")
    if request.wortlaut not in PUNKTE_WORTLAUTE or (
        request.eingewilligt and request.wortlaut not in PUNKTE_GELTENDE_WORTLAUTE
    ):
        raise HTTPException(status_code=422, detail="Unbekannter Wortlaut")
    try:
        await asyncio.to_thread(
            get_punkte_einwilligung_repository().antworten,
            current_user,
            request.eingewilligt,
            request.wortlaut,
        )
    except Exception as e:
        logger.error(
            f"Einwilligung Punkte fuer {log_pseudonym(current_user)} nicht gespeichert: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")
    if not request.eingewilligt:
        # Ohne Meilensteine kein Abzeichen: sofort weg, nicht erst im naechsten Takt.
        dienst = get_abzeichen_service()
        if dienst is not None:
            dienst.vergessen(current_user)
        # Ohne Punkte keine Rangliste: ein frueheres Ja gilt als Nein, damit eine neue
        # Einwilligung in die Punkte nicht ungefragt in die Rangliste fuehrt (#793).
        # Ebenso im Spielgefuehl: eine Stufe ueber "aus" gaelte sonst nach dem
        # Einschalten des Schalters spielgefuehl_buehne ungefragt weiter.
        try:
            await asyncio.to_thread(rangliste_service.zuruecknehmen, current_user)
            await asyncio.to_thread(
                spielgefuehl_service.zuruecknehmen,
                current_user,
                None,
                SpielgefuehlStufe.AUS,
            )
        except Exception as e:
            logger.error(
                f"Einwilligung zur Rangliste von {log_pseudonym(current_user)} nicht zurueckgenommen: {type(e).__name__}",
                exc_info=True,
            )
            raise HTTPException(status_code=500, detail="Internal server error")
        # Fehler nur im Log: Das Admin-Dashboard filtert ohnehin nach der Einwilligung.
        try:
            await asyncio.to_thread(
                spielgefuehl_service.muster_hinweise_vergessen, current_user
            )
        except Exception as e:
            logger.error(
                f"Muster-Hinweise von {log_pseudonym(current_user)} nicht geloescht: {type(e).__name__}",
                exc_info=True,
            )
    return Response(status_code=204)


@router.post("/users/me/gesehen-zuruecksetzen", status_code=204)
async def gesehen_zuruecksetzen(
    admin_user: str = Depends(require_admin),
    gesehen: GeseheneNutzungRepository = Depends(get_gesehene_nutzung_repository),
) -> None:
    """
    "Mein Konto wie neu ansehen" (nur Admins): vergisst, was dem eigenen Konto schon
    gezeigt wurde (``gesehene_nutzung``), damit die Rueckmeldungen und Hinweise fuer
    neue Personen so erscheinen wie bei einer, die zum ersten Mal da ist. Beitraege,
    Punkte, Teams und Einwilligung bleiben. Wirkt nur auf das Konto des Aufrufers
    (``X-User``), nie auf ein anderes: Es gibt keine Kennung im Pfad (#284).
    """
    try:
        await asyncio.to_thread(gesehen.zuruecksetzen, admin_user)
    except Exception as e:
        logger.error(
            f"Gesehenes nicht zurueckgesetzt: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(f"Gesehenes zurueckgesetzt fuer {log_pseudonym(admin_user)}")


@router.post("/users/me/besuch", response_model=BesuchResponse)
async def besuch(
    current_user: str = Depends(require_user),
    aufrufer: Aufrufer = Depends(get_aufrufer),
    einwuerfe: EinwurfRepository = Depends(get_einwurf_repository),
    gesehen: GeseheneNutzungRepository = Depends(get_gesehene_nutzung_repository),
    unbeantwortete: UnbeantworteteAussagenService = Depends(
        get_unbeantwortete_aussagen_service
    ),
    settings: Settings = Depends(get_settings),
):
    """
    Ein Besuch der angemeldeten Person: wie oft ihre Beitraege seitdem genutzt
    wurden, fuer die Rueckmeldung beim Anmelden (#349). Das Frontend ruft ihn einmal je
    Anmeldung und zeigt die Rueckmeldung nur bei mehr als 0.

    POST, weil der Aufruf den gezeigten Stand fortschreibt; ein zweiter Aufruf
    direkt danach liefert 0. Die Person kommt aus ``X-User``, nicht aus dem Pfad (#284).
    """
    seit = datetime.now(timezone.utc) - timedelta(days=BESUCH_ZEITRAUM_TAGE)
    # Vor den Zahlen: Sie legen den Stand beim ersten Besuch erst an.
    erster = await _erster_besuch(current_user, gesehen)
    # Alle Zahlen zugleich: Die Nebenzahlen haben eine Zeitgrenze, die Nutzung
    # nicht; scheitert sie, ist der Besuch gescheitert (500).
    mit_echo = schalter_wirksam("wirkungs_echo", settings)
    try:
        echo = (
            _hoechstens(
                _neues_echo(current_user, settings, gesehen),
                (0, 0),
                "Wirkungs-Echo",
            )
            if mit_echo
            else _keine_wirkung()
        )
        antworten = _hoechstens(
            _neue_antworten(current_user, aufrufer, settings, seit), 0, "Neue Antworten"
        )
        anzahl, neu, wartend, ausformuliert, beitraege, antworten, gepostet = (
            await asyncio.gather(
                get_usage_service().nutzung_seit_letztem_besuch(current_user),
                _hoechstens(
                    _neue_einwuerfe(current_user, aufrufer, einwuerfe, gesehen),
                    0,
                    "Neue Einwuerfe",
                ),
                _hoechstens(
                    _unbeantwortete_aussagen(unbeantwortete), 0, "Unbeantwortete"
                ),
                _hoechstens(
                    _ausformulierte_einwuerfe(current_user, einwuerfe, seit),
                    0,
                    "Ausformulierte Einwuerfe",
                ),
                _hoechstens(
                    _neue_beitraege(current_user, aufrufer, settings, seit),
                    0,
                    "Neue Beitraege",
                ),
                antworten,
                echo,
            )
        )
    except Exception as e:
        logger.error(
            f"Besuch von {log_pseudonym(current_user)} nicht erfasst: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")
    return BesuchResponse(
        nutzung_seit_letztem_besuch=anzahl,
        neue_einwuerfe=neu,
        unbeantwortete_aussagen=wartend,
        unbeantwortete_aussagen_mehr=wartend >= LIMIT_STANDARD,
        ausformulierte_einwuerfe=max(0, ausformuliert),
        neue_beitraege=max(0, beitraege),
        antworten_auf_eigene_aussagen=max(0, antworten),
        neu_oeffentlich_gepostet=max(0, gepostet[0]) if mit_echo else None,
        neu_danke=max(0, gepostet[1]) if mit_echo else None,
        erster_besuch=erster,
    )


async def _erster_besuch(person: str, gesehen: GeseheneNutzungRepository) -> bool:
    """
    Ob die Person zum ersten Mal da ist (noch kein Stand). Bei einem Fehler False: Dann
    steht "Seit deinem letzten Besuch" wie bisher da, der Besuch selbst scheitert nicht.
    """
    try:
        return not await asyncio.to_thread(gesehen.schon_besucht, person)
    except Exception as e:
        logger.warning(f"Erster Besuch nicht geprueft: {type(e).__name__}")
        return False


async def _neues_echo(
    person: str, settings: Settings, gesehen: GeseheneNutzungRepository
) -> Tuple[int, int]:
    """
    Wirkungs-Echo (#790) und Danke (#791): der Zuwachs der Summen "oeffentlich
    gepostet" und "Danke" ueber die eigenen Beitraege seit dem letzten Besuch, als
    Zaehlerstaende wie die Nutzung. So steht eine Kachel nur da, wenn wirklich etwas
    dazukam. Bei einem Fehler (0, 0).
    """
    try:
        eigene = await get_content_repository(settings).getByAuthor(
            user_id=person, limit=10000, offset=0, content_types=BEITRAGSTYPEN_WERTE
        )
        ids = [uuid.UUID(str(beitrag.id)) for beitrag in eigene]
        gepostet, danke = await asyncio.to_thread(get_wirkung_service().summen, ids)
    except Exception as e:
        logger.warning(f"Wirkungs-Echo nicht gezaehlt: {type(e).__name__}")
        return 0, 0
    # Je Stand ein eigener Versuch: Scheitert das Danke, nachdem das Echo seinen Stand
    # schon fortgeschrieben hat, ginge der Echo-Zuwachs sonst verloren.
    try:
        echo = await asyncio.to_thread(
            gesehen.neues_echo_seit_letztem_besuch, person, gepostet
        )
    except Exception as e:
        logger.warning(f"Wirkungs-Echo nicht gezaehlt: {type(e).__name__}")
        echo = 0
    try:
        neues_danke = await asyncio.to_thread(
            gesehen.neues_danke_seit_letztem_besuch, person, danke
        )
    except Exception as e:
        logger.warning(f"Danke nicht gezaehlt: {type(e).__name__}")
        neues_danke = 0
    return echo, neues_danke


async def _keine_wirkung() -> Tuple[int, int]:
    return 0, 0


async def _neue_antworten(
    person: str, aufrufer: Aufrufer, settings: Settings, seit: datetime
) -> int:
    """
    Neue Antworten anderer auf die eigenen Aussagen seit ``seit`` (#760); liest nur,
    was an den Aussagen steht, und speichert nichts. Ohne Antworten blockierter
    Personen, wie die Liste. Bei einem Fehler 0.
    """
    try:
        aussagen = await antworten_hinweis.eigene_aussagen(
            person,
            antworten_hinweis.statement_repository(settings),
            seit,
            mit_titeln=False,
            blockiert=await asyncio.to_thread(blockierte_kennungen, aufrufer),
        )
        return antworten_hinweis.neue_antworten(aussagen)
    except Exception as e:
        logger.warning(
            f"Neue Antworten fuer {log_pseudonym(person)} nicht gezaehlt: "
            f"{type(e).__name__}"
        )
        return 0


class AntwortAufAussageResponse(BaseModel):
    id: uuid.UUID
    content_type: str
    titel: str
    verknuepft_am: datetime
    von_dir: bool
    neu: bool


class EigeneAussageResponse(BaseModel):
    id: uuid.UUID
    text: str
    created: datetime
    antworten: list[AntwortAufAussageResponse]


class EigeneAussagenResponse(BaseModel):
    # Zeitraum, in dem eine Antwort als neu gilt, wie die Kachel
    zeitraum_tage: int
    aussagen: list[EigeneAussageResponse]


@router.get("/users/me/aussagen", response_model=EigeneAussagenResponse)
async def eigene_aussagen(
    current_user: str = Depends(require_user),
    aufrufer: Aufrufer = Depends(get_aufrufer),
    settings: Settings = Depends(get_settings),
):
    """
    Die eigenen Aussagen der angemeldeten Person mit ihren Antworten, Ziel der Kachel
    "neue Antworten auf deine Aussagen" (#760, Basisfunktion seit dem Schalter-Umbau).
    Nichts zu anderen Personen: je Antwort nur "von dir" oder nicht. Antworten
    blockierter Personen fehlen (Schalter blockieren).
    """
    seit = datetime.now(timezone.utc) - timedelta(days=BESUCH_ZEITRAUM_TAGE)
    try:
        aussagen = await antworten_hinweis.eigene_aussagen(
            current_user,
            antworten_hinweis.statement_repository(settings),
            seit,
            blockiert=await asyncio.to_thread(blockierte_kennungen, aufrufer),
        )
    except Exception as e:
        logger.error(
            f"Eigene Aussagen von {log_pseudonym(current_user)} nicht gelesen: "
            f"{type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")
    return EigeneAussagenResponse(
        zeitraum_tage=BESUCH_ZEITRAUM_TAGE,
        aussagen=[
            EigeneAussageResponse(
                id=a.id,
                text=a.text,
                created=a.created,
                antworten=[
                    AntwortAufAussageResponse(
                        id=x.id,
                        content_type=getattr(x.content_type, "value", x.content_type),
                        titel=x.titel,
                        verknuepft_am=x.verknuepft_am,
                        von_dir=x.von_dir,
                        neu=x.neu,
                    )
                    for x in a.antworten
                ],
            )
            for a in aussagen
        ],
    )


async def _hoechstens(aufruf, ersatz: Any, was: str) -> Any:
    """
    ``aufruf`` mit Zeitgrenze (BESUCH_NEBENZAHLEN_TIMEOUT_S); danach ``ersatz``.
    Ein schon laufender Datenbankaufruf im Thread laeuft zu Ende, die Antwort wartet
    nur nicht mehr darauf.
    """
    try:
        return await asyncio.wait_for(aufruf, timeout=BESUCH_NEBENZAHLEN_TIMEOUT_S)
    except asyncio.TimeoutError:
        logger.warning(f"{was} beim Besuch nicht rechtzeitig gezaehlt")
        return ersatz


async def _neue_einwuerfe(
    person: str,
    aufrufer: Aufrufer,
    einwuerfe: EinwurfRepository,
    gesehen: GeseheneNutzungRepository,
) -> int:
    """
    Neue Einwuerfe anderer seit dem letzten Besuch, als Zaehlerstand wie die Nutzung.
    Scheitert das, bleibt es bei 0: Die Rueckmeldung zur Nutzung soll daran nicht
    haengen. Einwuerfe blockierter Personen zaehlen nicht, wie in der Liste. Der
    gespeicherte Stand zaehlt sie mit, sonst spraenge er beim Blockieren und Aufheben.
    """
    try:
        blockiert = await asyncio.to_thread(blockierte_kennungen, aufrufer)
        jetzt, offen = await asyncio.gather(
            asyncio.to_thread(einwuerfe.count_von_anderen, person),
            asyncio.to_thread(
                einwuerfe.count_von_anderen, person, nur_offene=True, ohne=blockiert
            ),
        )
        # Erst zaehlen, dann den Stand speichern: Scheitert das Zaehlen, sind die neuen
        # beim naechsten Besuch noch neu.
        if blockiert:
            stand = await asyncio.to_thread(gesehen.einwurf_stand, person)
            if stand is not None and jetzt > stand:
                offen = min(
                    offen,
                    await asyncio.to_thread(
                        einwuerfe.count_von_anderen,
                        person,
                        ohne=blockiert,
                        neueste=jetzt - stand,
                    ),
                )
        neu = await asyncio.to_thread(
            gesehen.neue_einwuerfe_seit_letztem_besuch, person, jetzt
        )
        # Der Stand zaehlt alle Zustaende; angezeigt werden hoechstens so viele, wie
        # im Fangkorb noch Arbeit sind, sonst stuende "3 neue" vor einer leeren Liste.
        return max(0, min(neu, offen))
    except Exception as e:
        logger.warning(
            f"Neue Einwuerfe fuer {log_pseudonym(person)} nicht gezaehlt: {type(e).__name__}"
        )
        return 0


async def _unbeantwortete_aussagen(dienst: UnbeantworteteAussagenService) -> int:
    """
    Wie viele Aussagen "Hier fehlt eine Antwort" zeigt: dieselbe Liste und damit
    dieselbe Sichtbarkeit (auch die der Vormoderation, sobald es sie gibt). Bei einem
    Fehler 0.
    """
    try:
        return len(await dienst.liste(mit_themen=False))
    except Exception as e:
        logger.warning(f"Unbeantwortete Aussagen nicht gezaehlt: {type(e).__name__}")
        return 0


async def _ausformulierte_einwuerfe(
    person: str, einwuerfe: EinwurfRepository, seit: datetime
) -> int:
    """
    Eigene Einwuerfe, die andere seit ``seit`` ausformuliert haben. Liest nur, was
    "Meine Einwuerfe" ohnehin zeigt; bei einem Fehler 0.
    """
    try:
        return await asyncio.to_thread(
            einwuerfe.count_ausformuliert_von_anderen, person, seit
        )
    except Exception as e:
        logger.warning(
            f"Ausformulierte Einwuerfe fuer {log_pseudonym(person)} nicht gezaehlt: "
            f"{type(e).__name__}"
        )
        return 0


async def _neue_beitraege(
    person: str, aufrufer: Aufrufer, settings: Settings, seit: datetime
) -> int:
    """
    Kommentare und Hintergrundinfos anderer seit ``seit``, sichtbar wie in "Frisch
    aus der Community", ohne die blockierter Personen. Das Repository entsteht erst hier, damit ein Ausfall des
    Suchindex nur diese Zahl kostet; bei einem Fehler 0.
    """
    try:
        return await get_content_repository(settings).count_neue_von_anderen(
            person,
            seit,
            FRISCH_TYPEN,
            ohne=await asyncio.to_thread(blockierte_kennungen, aufrufer),
        )
    except Exception as e:
        logger.warning(f"Neue Beitraege nicht gezaehlt: {type(e).__name__}")
        return 0


def _gepostet_dienst(
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
) -> GepostetService:
    """
    Fuer Startkonten 404: Die Rueckmeldung gibt es dann nicht (#643; Basisfunktion
    seit dem Schalter-Umbau). Vor der Art.-9-Pruefung, damit die Datenbank nicht
    gefragt wird.
    """
    if settings.ist_startkonto(current_user):
        raise HTTPException(status_code=404, detail="Not found")
    return get_gepostet_service()


def gepostet_angeboten(
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
) -> bool:
    """
    Ob "Gepostet?" angeboten wird, und erst dann die Sperre ohne Einwilligung
    (``require_art9_einwilligung``, 403): Ein ausgeschalteter Schalter fragt die
    Datenbank nicht und antwortet niemandem 403 (#643). Synchron wie die Sperre selbst.
    tests/unit/api/test_art9_einwilligung_api.py zaehlt diese Abhaengigkeit als Sperre.
    """
    if settings.ist_startkonto(current_user):
        return False
    require_art9_einwilligung(current_user)
    return True


@router.get("/users/me/gepostet", response_model=GepostetResponse)
async def gepostet_stand(
    current_user: str = Depends(require_user),
    angeboten: bool = Depends(gepostet_angeboten),
    settings: Settings = Depends(get_settings),
):
    """
    Ob die Rueckmeldung "Gepostet?" angeboten wird und wie viele Personen diese
    Woche gemeldet haben. Ohne Schalter und fuer Startkonten ``angeboten: false``
    (kein 404: das Frontend fragt nach dem Kopieren von selbst, docs/ARCHITECTURE.md),
    403 ohne Art.-9-Einwilligung nur bei eingeschaltetem Schalter; das Frontend zeigt
    "Ja, gepostet" nur bei ``angeboten``.
    """
    if not angeboten:
        return GepostetResponse(personen_diese_woche=0, angeboten=False)
    dienst = get_gepostet_service()
    try:
        anzahl = await asyncio.to_thread(dienst.diese_woche)
    except Exception as e:
        logger.error(
            f"Gepostet-Stand fuer {log_pseudonym(current_user)} nicht gelesen: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")
    return GepostetResponse(
        personen_diese_woche=anzahl,
        beitrag_nennen=schalter_wirksam("wirkungs_echo", settings),
    )


@router.post("/users/me/gepostet", response_model=GepostetResponse)
async def gepostet_melden(
    body: Optional[GepostetRequest] = None,
    current_user: str = Depends(require_user),
    dienst: GepostetService = Depends(_gepostet_dienst),
    _einwilligung: None = Depends(require_art9_einwilligung),
    laden: BeitragLader = Depends(get_beitrag_laden),
    settings: Settings = Depends(get_settings),
):
    """
    "Ja, gepostet" nach dem Kopieren (#643): zaehlt die Person einmal je
    Kalenderwoche als "oeffentlich gekontert", ohne Beitrag und ohne festzuhalten,
    wer es war (services/gepostet_service.py). Ein zweiter Klick in derselben Woche
    aendert die Zahl nicht. Die Person kommt aus ``X-User``, nicht aus dem Pfad (#284).

    Wirkungs-Echo (#790): Mit Schalter ``wirkungs_echo`` und genanntem Beitrag zaehlt
    zusaetzlich dessen Summe "oeffentlich gepostet" (services/wirkung_service.py),
    ausser beim eigenen Beitrag. Scheitert das, bleibt die Wochenzahl gezaehlt.
    """
    try:
        anzahl = await asyncio.to_thread(dienst.melden, current_user)
        # Fuer die Teams der Person (Team-Fortschritt, #784), nur mit Art.-9-
        # Einwilligung (prueft der Dienst selbst noch einmal); Fehler nur im Log.
        teams = await team_zaehlen_async(current_user, TeamArt.GEPOSTET)
        # Duell der Woche: je Duell-Team einmal je Woche (prueft Art. 9 selbst)
        await duell_gepostet_async(current_user)
    except Exception as e:
        logger.error(
            f"Gepostet von {log_pseudonym(current_user)} nicht gemerkt: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")
    echo = schalter_wirksam("wirkungs_echo", settings)
    if echo and body is not None and body.content_id:
        await _echo_zaehlen(current_user, body.content_id, laden)
    return GepostetResponse(
        personen_diese_woche=anzahl,
        beitrag_nennen=echo,
        teams_gezaehlt=teams if schalter_wirksam("teams", settings) else None,
    )


async def _echo_zaehlen(person: str, content_id: str, laden: BeitragLader) -> None:
    """
    "Oeffentlich gepostet" fuer diesen Beitrag zaehlen (#790), nur wenn es ihn gibt
    und er nicht der Person selbst gehoert. Fehler kosten nur das Echo.
    """
    try:
        content_uuid = uuid.UUID(content_id)
        beitrag = await laden(content_uuid)
        if beitrag is None or beitrag.original_author == person:
            return
        await asyncio.to_thread(
            get_wirkung_service().gepostet_melden, person, content_uuid
        )
    except Exception as e:
        logger.warning(f"Wirkungs-Echo nicht gezaehlt: {type(e).__name__}")


@router.post("/content/{content_id}/danke", response_model=DankeResponse)
async def danke_sagen(
    content_id: str,
    aufrufer: Optional[str] = Depends(get_current_user_optional),
    laden: BeitragLader = Depends(get_beitrag_laden),
    settings: Settings = Depends(get_settings),
    limiter: RateLimiter = Depends(get_nutzung_rate_limiter),
):
    """
    "Danke an die Autorin" nach dem Kopieren (#791). Hoechstens ein Danke je Person,
    Beitrag und Tag, entdoppelt wie die Nutzung (Tages-Pruefwert,
    services/entdoppelung.py); keine Punkte. Die Autorin sieht nur die Summe.

    Nur angemeldet, mit Art.-9-Einwilligung (403 wie beim Abstimmen). Ohne Konto
    dankt man am neutralen Pfad POST /api/v1/ereignis (api/v1/ereignis.py,
    Variante B): Hier stuenden Adresse und Beitrag zusammen im Protokoll, deshalb ohne
    Konto immer 404. Eigene Beitraege und Startkonten zaehlen nicht, ohne Fehler.
    Ohne Schalter 404.
    """
    angemeldet = bool(aufrufer) and aufrufer != ANONYM
    if not schalter_wirksam("wirkungs_echo", settings) or not angemeldet:
        raise HTTPException(status_code=404, detail="Not found")
    try:
        content_uuid = uuid.UUID(content_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid content ID format")
    # Erst nach dem Schalter, damit ein ausgeschalteter die Datenbank nicht fragt.
    await asyncio.to_thread(require_art9_einwilligung, aufrufer)
    if await limiter.is_rate_limited(f"danke:user:{aufrufer}"):
        raise HTTPException(status_code=429, detail="Too many requests. Please wait.")
    try:
        beitrag = await laden(content_uuid)
    except BeitragUnlesbar:
        # Wem er gehoert, ist dann nicht feststellbar: im Zweifel nicht zaehlen.
        return DankeResponse(gezaehlt=False)
    except Exception as e:
        logger.error(f"Danke: Beitrag nicht lesbar: {type(e).__name__}")
        raise HTTPException(status_code=500, detail="Internal server error")
    if beitrag is None:
        raise HTTPException(status_code=404, detail="Content not found")
    if beitrag.original_author == aufrufer or settings.ist_startkonto(aufrufer):
        return DankeResponse(gezaehlt=False)
    try:
        gezaehlt = await asyncio.to_thread(
            get_wirkung_service().danke_sagen,
            aufrufer,
            content_uuid,
        )
    except Exception as e:
        logger.error(f"Danke nicht gezaehlt: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")
    return DankeResponse(gezaehlt=gezaehlt)


@router.get("/trending", response_model=TrendingContentResponse)
async def get_trending_content(
    limit: int = 10, settings: Settings = Depends(get_settings)
):
    """
    Get currently trending content based on recent usage.
    """
    try:
        if limit < 1 or limit > 50:
            raise HTTPException(
                status_code=400, detail="Limit must be between 1 and 50"
            )

        service = get_usage_service()
        trending = service.get_trending_content(limit=limit)

        return TrendingContentResponse(trending=trending)

    except HTTPException:
        raise
    except Exception as e:
        logger.error(
            f"Error getting trending content: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("/trending/woche", response_model=OftGenutztResponse)
async def oft_genutzt(
    aufrufer: Aufrufer = Depends(get_aufrufer),
    settings: Settings = Depends(get_settings),
    reference_service: ReferenceService = Depends(get_reference_service),
    varianten: VariantenRepository = Depends(get_varianten_repository),
):
    """
    "Diese Woche oft genutzt" auf der Startseite (#364): die sichtbaren Beitraege
    mit der meisten Nutzung der letzten sieben Tage, als Karten wie bei
    /content/recent. Leer, wenn zu wenige oft genug genutzt wurden; dann zeigt die
    Startseite den Bereich gar nicht.

    Unter /trending, weil das BFF diesen Pfad schon fuer Besucher freigibt
    (EndpointPolicy.cs). Je Beitrag das Response-DTO seines Typs, aufbereitet mit
    ``fuer_aufrufer``: Besucher sehen weder Anzeigenamen noch Kennungen.
    """
    from repositories.implementations.qdrant.qdrant_repository_factory import (
        QdrantRepositoryFactory,
    )

    try:
        usage_service = get_usage_service()
        service = OftGenutztService(
            usage_service,
            # Im try gebaut: Scheitert das Repository, antwortet der Endpunkt mit
            # seinem 500 und Log (wie get_beitrag_laden in dependencies.py).
            sichtbaren_beitrag_laden(
                settings,
                get_content_repository(settings),
                QdrantRepositoryFactory(),
                reference_service,
            ),
            mindest_nutzungen=settings.oft_genutzt_mindest_nutzungen,
            mindest_beitraege=settings.oft_genutzt_mindest_beitraege,
        )
        # Blockieren (Entscheidung 22.12.2026): auch hier fehlen Kommentare und Texte
        # blockierter Personen; Posts und Bilder bleiben, sie sind anonym.
        blockiert = await asyncio.to_thread(blockierte_kennungen, aufrufer)
        angereichert = usage_service.enrich_content_with_usage(
            [
                b
                for b in await service.beitraege()
                if b.get("original_author") not in blockiert
                or not ausblendbar(b["result_type"])
            ]
        )
        # result_type und recent_uses gehoeren nicht zum Beitrag und kommen
        # danach wieder dazu. Die Antwort je Typ: dtos/beitragstypen.py; ein Typ
        # ohne Eintrag bekommt die allgemeine Auswahl.
        antworten = fuer_aufrufer(
            # Vor fuer_aufrufer: Die Guete laesst die Stimme des Autors aus (#427).
            await guete_ergaenzen(
                [
                    ANTWORT_JE_TYP.get(
                        e["result_type"], BeitragResponse
                    ).model_validate(e)
                    for e in angereichert
                ]
            ),
            aufrufer,
        )
        varianten_ergaenzen(antworten, varianten)
        return OftGenutztResponse(
            results=[
                {
                    **antwort.model_dump(mode="json"),
                    "result_type": e["result_type"],
                    "recent_uses": e["recent_uses"],
                }
                for e, antwort in zip(angereichert, antworten)
            ]
        )

    except Exception as e:
        logger.error(f"Error getting oft genutzt: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("/cleanup/status", response_model=CleanupStatusResponse)
async def get_cleanup_status(
    current_user: Optional[str] = Depends(get_current_user_optional),
    settings: Settings = Depends(get_settings),
):
    """
    Get the status of the usage data cleanup service.
    Admin only endpoint.
    """
    try:
        # Check if user is admin (simplified check)
        if not settings.is_admin_user(current_user):
            raise HTTPException(status_code=403, detail="Admin access required")

        cleanup_service = get_bereinigungsjob()
        status = cleanup_service.get_status()

        return CleanupStatusResponse(**status)

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting cleanup status: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("/cleanup/run", response_model=CleanupResultResponse)
async def run_cleanup_manually(
    days_to_keep: int = 90,
    current_user: Optional[str] = Depends(get_current_user_optional),
    settings: Settings = Depends(get_settings),
):
    """
    Manually trigger cleanup of old usage data.
    Admin only endpoint.

    Args:
        days_to_keep: Number of days of data to retain (default 90)
    """
    try:
        # Check if user is admin
        if not settings.is_admin_user(current_user):
            raise HTTPException(status_code=403, detail="Admin access required")

        # Validate days_to_keep
        if days_to_keep < 1 or days_to_keep > 365:
            raise HTTPException(
                status_code=400, detail="days_to_keep must be between 1 and 365"
            )

        logger.info(
            f"Manual cleanup triggered by {log_pseudonym(current_user)} with {days_to_keep} days retention"
        )

        # Run cleanup
        service = get_usage_service()
        deleted_count = service.cleanup_old_events(days_to_keep)

        return CleanupResultResponse(
            success=True,
            deleted_count=deleted_count,
            message=f"Successfully deleted {deleted_count} old usage events",
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error running manual cleanup: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")
