import asyncio
import time

from fastapi import APIRouter, Depends, HTTPException, Query
from typing import List, Optional
from datetime import date, datetime, timezone
from pydantic import BaseModel, Field

from dtos.metrics import GetMetricsResponse, ZuwachsResponse
from domain.bestandszahl import ZUWACHS_AB, zeitraum_beginn, zuwachs
from domain.models.content_type import ContentType
from dependencies import (
    get_bilanz_service,
    get_dashboard_service,
    get_commentary_service,
    get_muster_hinweise_service,
    get_reference_service,
    get_statement_service,
    get_settings,
    get_suchen_ohne_treffer_service,
    require_admin,
)
from repositories.haeppchen_zaehler_repository import (
    HaeppchenZaehlerRepository,
    get_haeppchen_zaehler_repository,
)
from services.content.commentary_service import CommentaryService
from repositories.implementations.qdrant.qdrant_repository_factory import (
    QdrantRepositoryFactory,
)
from services.content.reference_service import ReferenceService
from services.content.statement_service import StatementService
from services.anzeigename_service import get_anzeigename_service
from services.bilanz_service import BilanzService
from services.dashboard_service import DashboardService
from services.gepostet_service import GepostetService, get_gepostet_service
from services.gepostet_ohne_konto_service import (
    GepostetOhneKontoService,
    get_gepostet_ohne_konto_service,
)
from services.metrics_service import get_metrics_service
from services.muster_hinweise_service import MUSTER_FRIST_TAGE, MusterHinweiseService
from services.suchen_ohne_treffer_service import (
    MINDESTANZAHL,
    WOCHEN_MAX,
    WOCHEN_STANDARD,
    SuchenOhneTrefferService,
)
from core.config import Settings
from services.schalter_service import notaus_wirksam, schalter_wirksam
from services.spielgefuehl_service import (
    punkte_eingewilligte,
    stimmen_aktiv,
    stimmen_eingewilligte,
)
from core.logging import get_logger
from core.fehler import INTERNER_FEHLER

logger = get_logger(__name__)

router = APIRouter()

# /getMetrics ist anonym erreichbar und loest vier count-Abfragen gegen Qdrant aus.
# Die RateLimitMiddleware greift hier nicht -- sie limitiert ausschliesslich POSTs auf
# einer Namensliste (/addStatement und Geschwister). Ohne Cache laesst sich der
# Endpunkt also unbegrenzt oft abrufen und multipliziert dabei die Qdrant-Last.
#
# Bestandszaehler aendern sich langsam; 60 Sekunden Verzoegerung ist fuer die Anzeige
# auf der Startseite nicht wahrnehmbar. Der Cache liegt im Prozess (ein Container, ein
# Wert) und braucht deshalb kein Redis.
_METRICS_CACHE_TTL_SECONDS = 60
_metrics_cache: Optional[tuple[float, GetMetricsResponse]] = None
# Ohne Lock wuerden bei abgelaufenem Cache alle gleichzeitig wartenden Requests die
# Zaehlung parallel ausloesen -- genau die Spitze, die der Cache verhindern soll.
_metrics_cache_lock = asyncio.Lock()


# Response Models for MVP Metrics
class MVPMetricsResponse(BaseModel):
    """Response model for MVP dashboard metrics.

    Without goals (#417, #467): the Bilanz compares with the baseline of the
    internal launch instead of fixed numbers.
    """

    timestamp: str
    period_days: int
    daily_active_users: int
    searches_per_user: float
    # Neue sichtbare Kommentare der letzten 7 Tage, dieselbe Zaehlung wie der Zuwachs
    # auf der Startseite, aber genau und ohne Schwelle; None, wenn Qdrant nicht
    # antwortet. Bis v1.0.2 zaehlte das Feld Beitraege, die zum ersten Mal genutzt
    # wurden (usage_tracking.first_used), und blieb deshalb bei 0, obwohl viele
    # neue Kommentare dazukamen.
    content_created_this_week: Optional[int]
    usage_counter_total: int
    usage_counter_current_week: int
    usage_counter_previous_week: int
    usage_counter_trend: str
    helpful_rate: float
    helpful_like_count: int
    helpful_dislike_count: int
    helpful_total_votes: int


class DailyActiveUsersResponse(BaseModel):
    """Response model for daily active users."""

    date: str
    active_users: int


class SearchesPerUserResponse(BaseModel):
    """Response model for searches per user statistics.

    total_users counts active user-days, not distinct people: search events carry a
    pseudonym that rotates daily, so nobody can be followed across the window.
    No median since #495: closed days keep only counters, not searches per pseudonym.
    """

    period_days: int
    average: float
    total_users: int
    total_searches: int


class ContentCreatedResponse(BaseModel):
    """Response model for content creation statistics."""

    weeks_analyzed: int
    weekly_stats: list


class UsageTrendResponse(BaseModel):
    """Response model for usage trend statistics."""

    weeks_analyzed: int
    weekly_stats: list
    trend_direction: str


class HelpfulRateResponse(BaseModel):
    """Response model for helpful rate statistics."""

    period_days: int
    like_count: int
    dislike_count: int
    total_votes: int
    helpful_rate: float


class BilanzWocheResponse(BaseModel):
    """Kennzahlen der Bilanz fuer eine Kalenderwoche (#467), ohne Zielwerte.

    None heisst unbekannt, nicht 0: keine Suche in der Woche, Nutzungsereignisse
    schon nach ihrer Frist geloescht oder ein Tageszaehler von vor #467.
    """

    woche_ab: date = Field(description="Montag der Woche (UTC)")
    tage: int = Field(description="Tage der Woche bis heute, 7 ausser in der laufenden")
    suchen: int
    personen_pro_tag: float = Field(
        description="K1 Personen pro Tag, die suchen: verschiedene Tagespseudonyme "
        "je Tag, gemittelt ueber die Tage der Woche"
    )
    nutzungen: Optional[int] = Field(
        description="K2 Nutzungen der Woche (Nutzungsereignisse)"
    )
    anteil_ohne_treffer: Optional[float] = Field(
        description="K3 Anteil der Suchen ohne Treffer, in Prozent"
    )
    nutzungen_je_suche: Optional[float] = Field(
        description="H Nutzungen je Suche: Nutzungen geteilt durch Suchen der Woche"
    )


class BilanzResponse(BaseModel):
    """Die letzten ``wochen`` Kalenderwochen, die laufende zuerst."""

    wochen: int
    woechentlich: List[BilanzWocheResponse]


class BilanzTagResponse(BaseModel):
    """Kennzahlen der Bilanz fuer einen UTC-Tag; None heisst unbekannt wie bei den Wochen."""

    tag: date = Field(description="UTC-Tag")
    unvollstaendig: bool = Field(description="Heute: der Tag laeuft noch")
    suchen: int
    personen: int = Field(
        description="Personen, die an dem Tag suchen: verschiedene Tagespseudonyme"
    )
    nutzungen: Optional[int] = Field(description="Nutzungen des Tages")
    anteil_ohne_treffer: Optional[float] = Field(
        description="Anteil der Suchen ohne Treffer, in Prozent"
    )
    nutzungen_je_suche: Optional[float]


class BilanzTageResponse(BaseModel):
    """Die letzten ``tage`` UTC-Tage, heute zuerst."""

    tage: int
    taeglich: List[BilanzTagResponse]


class SucheOhneTrefferEintrag(BaseModel):
    """Eine Suchanfrage ohne Treffer: Text der Aussage und Anzahl, sonst nichts.

    Bewusst ohne ID der Aussage: Ueber ihren created-Zeitpunkt liesse sich die
    Zeile mit search_events (und dessen Tagespseudonym) verbinden.
    """

    text: str
    anzahl: int


class SuchenOhneTrefferResponse(BaseModel):
    """Die haeufigsten Suchanfragen ohne Treffer im Zeitraum.

    mindestanzahl ist die Zahl verschiedener Personen, ab der eine Aussage
    erscheint, nicht die Zahl der Suchen.
    """

    wochen: int
    mindestanzahl: int
    suchanfragen: List[SucheOhneTrefferEintrag]


async def _zuwachs(content_repository) -> Optional[ZuwachsResponse]:
    """
    Zuwachs zur Bestandszahl (domain/bestandszahl.py). Basisfunktion seit dem
    Schalter-Umbau (27.11.2026): immer an, ohne Schalter und ohne Not-Aus. Ein Fehler
    laesst nur den Zuwachs weg, nie die Zaehler.
    """
    try:
        neu, zeitpunkte = await content_repository.angelegt_seit(
            zeitraum_beginn(datetime.now(timezone.utc)),
            (ContentType.COMMENTARY.value,),
            ZUWACHS_AB - 1,
        )
        ergebnis = zuwachs(neu, zeitpunkte)
        return ZuwachsResponse(
            neu_7_tage=ergebnis.neu, zuletzt_ergaenzt=ergebnis.zuletzt_ergaenzt
        )
    except Exception as e:
        logger.error(f"Zuwachs nicht gezaehlt: {type(e).__name__}", exc_info=True)
        return None


async def _neue_kommentare(settings) -> Optional[int]:
    """
    Genaue Zahl neuer sichtbarer Kommentare der letzten sieben Tage fuer das
    Admin-Dashboard: dieselbe Abfrage wie der Zuwachs auf der Startseite (_zuwachs),
    ohne Schwelle und ohne Zeitpunkte. Ein Fehler liefert None statt einer falschen 0.
    """
    try:
        content_repository = QdrantRepositoryFactory().create_content_repository(
            settings
        )
        neu, _ = await content_repository.angelegt_seit(
            zeitraum_beginn(datetime.now(timezone.utc)),
            (ContentType.COMMENTARY.value,),
            0,
        )
        return neu
    except Exception as e:
        logger.error(
            f"Neue Kommentare nicht gezaehlt: {type(e).__name__}", exc_info=True
        )
        return None


# Bewusst oeffentlich: /getMetrics liefert nur aggregierte Bestandszaehler
# (content_count, statement_count, commentary_count, reference_count); das BFF
# fuehrt es als anonym erlaubt (EndpointPolicy). Die Startseite zeigt Kommentare und
# Aussagen abgerundet als Bestandszahl in der Unterzeile des Claims
# (search-view/hero-unterzeile.component.ts). Die Kennzahlen fuer Admins stehen
# in den Endpunkten darunter, die admin-only sind; Betriebskennzahlen liegen unter
# /metrics (api/betriebskennzahlen.py).
@router.get("/getMetrics", response_model=GetMetricsResponse)
async def get_metrics(
    statement_service: StatementService = Depends(get_statement_service),
    commentary_service: CommentaryService = Depends(get_commentary_service),
    reference_service: ReferenceService = Depends(get_reference_service),
    settings: Settings = Depends(get_settings),
) -> GetMetricsResponse:
    global _metrics_cache

    try:
        # Der frueher hier stehende Dump saemtlicher eingehender Header ist ersatzlos
        # entfernt: er schrieb bei jedem Aufruf das Session-Cookie im Klartext in die
        # Container-Logs.
        logger.debug("/getMetrics was called")

        cached = _metrics_cache
        if (
            cached is not None
            and time.monotonic() - cached[0] < _METRICS_CACHE_TTL_SECONDS
        ):
            return cached[1]

        async with _metrics_cache_lock:
            # Erneut pruefen: waehrend des Wartens auf den Lock kann ein anderer
            # Request den Cache bereits gefuellt haben.
            cached = _metrics_cache
            if (
                cached is not None
                and time.monotonic() - cached[0] < _METRICS_CACHE_TTL_SECONDS
            ):
                return cached[1]

            repository_factory = QdrantRepositoryFactory()
            content_repository = repository_factory.create_content_repository(settings)
            # Ohne unbeantwortete Suchanfragen, wie statement_count: Sonst verriete
            # der Zaehler (auch Anonymen) jede neue Suchanfrage (Vormoderation).
            statement_count = await statement_service.count_curated()
            # count() liefert bei einem Fehler 0; nie negativ melden.
            content_count = max(
                0,
                await content_repository.count()
                - await statement_service.count()
                + statement_count,
            )

            metrics = GetMetricsResponse(
                content_count=content_count,
                statement_count=statement_count,
                commentary_count=await commentary_service.count(),
                reference_count=await reference_service.count(),
                zuwachs=await _zuwachs(content_repository),
            )

            _metrics_cache = (time.monotonic(), metrics)
            return metrics
    except Exception as e:
        logger.error(f"Error in getMetrics: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


# MVP Metrics Endpoints -- alle admin-only.
#
# Sie liefern Betriebskennzahlen: taegliche aktive Nutzer, Suchvolumen pro
# Nutzer, Content-Zuwachs und Vote-Verhaeltnisse. Bis hierher waren sie ohne
# jede Auth-Dependency erreichbar.
#
# require_admin prueft X-Is-Admin, das der IdentityHeaderTransform aus den
# Claims setzt -- dieselbe Grundlage wie der AdminGuard im Frontend. Es braucht
# dafuer kein SEMANTIC_SEARCH_ADMIN_USERS; diese Variable gilt nur fuer die
# Cleanup-Endpunkte in api/v1/usage.py, die mit settings.is_admin_user() gegen
# eine Namensliste pruefen.
@router.get("/mvp-dashboard", response_model=MVPMetricsResponse)
async def get_mvp_dashboard_metrics(
    settings: Settings = Depends(get_settings),
    admin_user: str = Depends(require_admin),
):
    """
    Get comprehensive MVP dashboard metrics, without goals: daily active users,
    searches per user, new comments of the last 7 days, usage counter and the "War
    hilfreich" rate. The weekly figures of the Bilanz are at /bilanz.
    """
    try:
        logger.info("Fetching MVP dashboard metrics")
        metrics_service = get_metrics_service()
        metrics = metrics_service.get_mvp_dashboard_metrics()
        metrics["content_created_this_week"] = await _neue_kommentare(settings)
        return MVPMetricsResponse(**metrics)
    except Exception as e:
        logger.error(
            f"Error fetching MVP dashboard metrics: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@router.get("/daily-active-users", response_model=DailyActiveUsersResponse)
async def get_daily_active_users(
    target_date: Optional[date] = Query(None, description="Date to check (YYYY-MM-DD)"),
    settings: Settings = Depends(get_settings),
    admin_user: str = Depends(require_admin),
):
    """
    Get count of unique active users for a specific day.

    Args:
        target_date: Date to check (defaults to today)

    Returns:
        DailyActiveUsersResponse with count of unique users/sessions
    """
    try:
        metrics_service = get_metrics_service()
        dau = metrics_service.get_daily_active_users(target_date)

        return DailyActiveUsersResponse(
            date=(target_date or date.today()).isoformat(), active_users=dau
        )
    except Exception as e:
        logger.error(
            f"Error fetching daily active users: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@router.get("/searches-per-user", response_model=SearchesPerUserResponse)
async def get_searches_per_user(
    days: int = Query(7, ge=1, le=90, description="Number of days to analyze"),
    settings: Settings = Depends(get_settings),
    admin_user: str = Depends(require_admin),
):
    """
    Get search statistics per user/session.

    Args:
        days: Number of days to analyze (default: 7)

    Returns:
        SearchesPerUserResponse with average and totals
    """
    try:
        metrics_service = get_metrics_service()
        stats = metrics_service.get_searches_per_user(days)

        return SearchesPerUserResponse(period_days=days, **stats)
    except Exception as e:
        logger.error(
            f"Error fetching searches per user: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@router.get("/content-created", response_model=ContentCreatedResponse)
async def get_content_created(
    weeks: int = Query(4, ge=1, le=12, description="Number of weeks to analyze"),
    settings: Settings = Depends(get_settings),
    admin_user: str = Depends(require_admin),
):
    """
    Get content creation statistics by week.

    Args:
        weeks: Number of weeks to analyze (default: 4)

    Returns:
        ContentCreatedResponse with weekly content creation stats
    """
    try:
        metrics_service = get_metrics_service()
        weekly_stats = metrics_service.get_content_created_per_week(weeks)

        return ContentCreatedResponse(weeks_analyzed=weeks, weekly_stats=weekly_stats)
    except Exception as e:
        logger.error(
            f"Error fetching content created: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@router.get("/usage-trend", response_model=UsageTrendResponse)
async def get_usage_trend(
    weeks: int = Query(4, ge=2, le=12, description="Number of weeks to analyze"),
    settings: Settings = Depends(get_settings),
    admin_user: str = Depends(require_admin),
):
    """
    Get usage counter trend by week: usage events per 7-day window.

    Args:
        weeks: Number of weeks to analyze (default: 4)

    Returns:
        UsageTrendResponse with weekly usage stats and trend direction
    """
    try:
        metrics_service = get_metrics_service()
        weekly_stats = metrics_service.get_usage_counter_trend(weeks)

        # Determine trend direction
        trend_direction = "stable"
        if len(weekly_stats) >= 2:
            current = weekly_stats[0]["usage_count"]
            previous = weekly_stats[1]["usage_count"]
            if current > previous * 1.1:
                trend_direction = "increasing"
            elif current < previous * 0.9:
                trend_direction = "decreasing"

        return UsageTrendResponse(
            weeks_analyzed=weeks,
            weekly_stats=weekly_stats,
            trend_direction=trend_direction,
        )
    except Exception as e:
        logger.error(f"Error fetching usage trend: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@router.get("/helpful-rate", response_model=HelpfulRateResponse)
async def get_helpful_rate(
    days: int = Query(7, ge=1, le=90, description="Number of days to analyze"),
    settings: Settings = Depends(get_settings),
    admin_user: str = Depends(require_admin),
):
    """
    Get the "War hilfreich" rate (percentage of likes vs total votes).

    Args:
        days: Number of days to analyze (default: 7)

    Returns:
        HelpfulRateResponse with like/dislike counts and helpful rate percentage
    """
    try:
        metrics_service = get_metrics_service()
        stats = metrics_service.get_helpful_rate(days)

        return HelpfulRateResponse(period_days=days, **stats)
    except Exception as e:
        logger.error(f"Error fetching helpful rate: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@router.get("/bilanz", response_model=BilanzResponse)
def get_bilanz(
    wochen: int = Query(
        8,
        ge=1,
        le=52,
        description="Zeitraum in Kalenderwochen, die laufende eingeschlossen",
    ),
    admin_user: str = Depends(require_admin),
    service: BilanzService = Depends(get_bilanz_service),
):
    """
    Die Kennzahlen der Bilanz (#417) je Kalenderwoche: K1 Personen pro Tag, die
    suchen (Wochenmittel), K2 Nutzungen, K3 Anteil der Suchen ohne Treffer und H
    Nutzungen je Suche. Ohne Zielwerte; verglichen wird mit der Basislinie aus
    dem internen Launch. Rechnung in services/bilanz_service.py.
    """
    try:
        return BilanzResponse(
            wochen=wochen,
            woechentlich=[
                BilanzWocheResponse(**vars(w)) for w in service.wochen(wochen)
            ],
        )
    except Exception as e:
        logger.error(f"Error fetching Bilanz: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@router.get("/bilanz/tage", response_model=BilanzTageResponse)
def get_bilanz_tage(
    tage: int = Query(
        21, ge=7, le=90, description="Zeitraum in UTC-Tagen, heute eingeschlossen"
    ),
    admin_user: str = Depends(require_admin),
    service: BilanzService = Depends(get_bilanz_service),
):
    """
    Die Kennzahlen der Bilanz je UTC-Tag, heute zuerst und als unvollstaendig
    markiert. Rechnung in services/bilanz_service.py (bilanz_je_tag).
    """
    try:
        return BilanzTageResponse(
            tage=tage,
            taeglich=[BilanzTagResponse(**vars(t)) for t in service.tage(tage)],
        )
    except Exception as e:
        logger.error(f"Error fetching Bilanz je Tag: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


class TeamlinkResponse(BaseModel):
    """Ein Link im Dashboard: nur Name, Zaehler und Eintritte je Tag, kein Code, keine Kennung."""

    name: str = Field(description="Teamname, bei reinen Kontolinks die Notiz")
    ist_team: bool
    einloesungen: int
    plaetze: int
    aktiv: bool = Field(description="False: abgeschaltet, abgelaufen oder aufgebraucht")
    eintritte: Optional[List[int]] = Field(
        description="Eintritte ins Team je UTC-Tag, aeltester zuerst; gilt fuer alle "
        "Links desselben Teams. None bei reinen Kontolinks"
    )


class TeamlinksResponse(BaseModel):
    tage: int
    links: List[TeamlinkResponse]


@router.get("/teamlinks", response_model=TeamlinksResponse)
def get_teamlinks(
    tage: int = Query(
        15, ge=7, le=42, description="Zeitraum in UTC-Tagen, heute eingeschlossen"
    ),
    admin_user: str = Depends(require_admin),
    service: DashboardService = Depends(get_dashboard_service),
):
    """
    Dashboard "Was bringt welcher Link?": je Einladung Einloesungen und Plaetze, bei
    Teamlinks die Eintritte ins Team je Tag (nur Anzahl). Rechnung in
    services/dashboard_service.py.
    """
    try:
        return TeamlinksResponse(
            tage=tage,
            links=[TeamlinkResponse(**vars(z)) for z in service.teamlinks(tage)],
        )
    except Exception as e:
        logger.error(f"Error fetching Teamlinks: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


class HaeppchenWocheResponse(BaseModel):
    woche: date = Field(description="Montag der Woche (Europe/Berlin), abgeschlossen")
    personen: Optional[int] = Field(
        description="Verschiedene Konten, die in der Woche ein Haeppchen geuebt haben; "
        "None unter der Schwelle"
    )
    unter_schwelle: bool = Field(description="Weniger als 5: ohne Zahl (V28)")


class HaeppchenWiederkehrResponse(BaseModel):
    wochen: int
    aktiv: bool = Field(description="False: Haeppchen-Punkte aus, nichts messbar")
    woechentlich: List[HaeppchenWocheResponse]
    mehrfach: Optional[int] = Field(
        description="Konten, die in mindestens zwei Wochen des Zeitraums geuebt haben; "
        "None unter der Schwelle"
    )
    mehrfach_unter_schwelle: bool


# Fester Zeitraum (Jura 12.12.2026): Aus Differenzen verschiedener Zeiträume ließen sich sonst
# Werte unter der Schwelle herausrechnen. Ein mitgeschickter Parameter ``wochen`` wird ignoriert.
HAEPPCHEN_WOCHEN = 6


@router.get("/haeppchen-wiederkehr", response_model=HaeppchenWiederkehrResponse)
def get_haeppchen_wiederkehr(
    admin_user: str = Depends(require_admin),
    service: DashboardService = Depends(get_dashboard_service),
):
    """
    Dashboard "Kommen Leute wieder?": nur Summen aus haeppchen_geuebt, also nur Konten
    mit Punkten; nur abgeschlossene Wochen, Werte unter 5 ohne Zahl, fester Zeitraum von
    HAEPPCHEN_WOCHEN Wochen. Rechnung in services/dashboard_service.py.
    """
    try:
        ergebnis = service.haeppchen_wiederkehr(HAEPPCHEN_WOCHEN)
        return HaeppchenWiederkehrResponse(
            wochen=ergebnis.wochen,
            aktiv=ergebnis.aktiv,
            woechentlich=[
                HaeppchenWocheResponse(**vars(w)) for w in ergebnis.woechentlich
            ],
            mehrfach=ergebnis.mehrfach,
            mehrfach_unter_schwelle=ergebnis.mehrfach_unter_schwelle,
        )
    except Exception as e:
        logger.error(
            f"Error fetching Haeppchen-Wiederkehr: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


class GepostetWocheResponse(BaseModel):
    woche: date = Field(description="Montag der Kalenderwoche (UTC)")
    # Verschiedene Menschen mit Konto: der Nordstern
    personen: int
    # Meldungen ohne Konto (#799): Klicks, keine Menschen; nie zu ``personen`` addieren
    meldungen_ohne_konto: int = 0
    # Geuebte Kontern-Haeppchen (#935): reine Summe je Woche, ohne Personenbezug
    haeppchen_geuebt: int = 0


class GepostetResponse(BaseModel):
    aktiv: bool
    # Ob "Ja, gepostet" ohne Konto gerade gezaehlt wird (#799)
    ohne_konto_aktiv: bool = False
    woechentlich: List[GepostetWocheResponse]


@router.get("/gepostet", response_model=GepostetResponse)
async def get_gepostet(
    wochen: int = Query(
        8,
        ge=1,
        le=52,
        description="Zeitraum in Kalenderwochen, die laufende eingeschlossen",
    ),
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: GepostetService = Depends(get_gepostet_service),
    ohne_konto: GepostetOhneKontoService = Depends(get_gepostet_ohne_konto_service),
    haeppchen_zaehler: HaeppchenZaehlerRepository = Depends(
        get_haeppchen_zaehler_repository
    ),
):
    """
    Der Nordstern (#643): je Kalenderwoche, wie viele verschiedene Personen nach dem
    Kopieren "Ja, gepostet" gemeldet haben. Nur Zahlen, keine Kennungen
    (services/gepostet_service.py). Basisfunktion seit dem Schalter-Umbau: ``aktiv``
    ist immer true und bleibt fuer aeltere Frontends.

    Daneben getrennt die Meldungen ohne Konto (#799): Klicks je Woche, keine Menschen,
    deshalb ein eigenes Feld und nie in ``personen``. Ebenso daneben die geuebten
    Kontern-Haeppchen je Woche (#935), eine reine Summe ohne Personenbezug.
    """
    try:
        zeilen = await asyncio.to_thread(dienst.wochen, wochen)
        ohne = {
            z.woche: z.meldungen
            for z in await asyncio.to_thread(ohne_konto.wochen, wochen)
        }
        haeppchen = (
            await asyncio.to_thread(
                haeppchen_zaehler.wochen, zeilen[0].woche, zeilen[-1].woche
            )
            if zeilen
            else {}
        )
    except Exception as e:
        logger.error(f"Error fetching Gepostet: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return GepostetResponse(
        aktiv=True,
        ohne_konto_aktiv=notaus_wirksam("gepostet_ohne_konto", settings),
        woechentlich=[
            GepostetWocheResponse(
                woche=z.woche,
                personen=z.personen,
                meldungen_ohne_konto=ohne.get(z.woche, 0),
                haeppchen_geuebt=haeppchen.get(z.woche, 0),
            )
            for z in zeilen
        ],
    )


@router.get("/suchen-ohne-treffer", response_model=SuchenOhneTrefferResponse)
async def get_suchen_ohne_treffer(
    wochen: int = Query(
        WOCHEN_STANDARD,
        ge=1,
        le=WOCHEN_MAX,
        description="Zeitraum in Kalenderwochen, die laufende eingeschlossen",
    ),
    nur_oeffentliche: bool = Query(
        False,
        description="Nur Aussagen, die auch Nicht-Admins sehen: unbeantwortete "
        "Suchanfragen erst nach Freigabe (Vormoderation); fuer das Dashboard",
    ),
    admin_user: str = Depends(require_admin),
    service: SuchenOhneTrefferService = Depends(get_suchen_ohne_treffer_service),
):
    """
    Die haeufigsten Suchanfragen der letzten Wochen, zu denen die Suche keinen
    Beitrag fand, mit Anzahl der Suchen. Eine Aussage erscheint erst, wenn
    mindestanzahl verschiedene Personen ohne Treffer danach gesucht haben. Ohne
    Personenbezug: gezaehlt wird je Aussage und Woche, Pseudonyme stehen weder in
    der Tabelle noch in der Antwort (services/suchen_ohne_treffer_service.py).
    """
    try:
        eintraege = await service.haeufigste(
            wochen=wochen, ohne_verborgene=nur_oeffentliche
        )
        return SuchenOhneTrefferResponse(
            wochen=wochen,
            mindestanzahl=MINDESTANZAHL,
            suchanfragen=[
                SucheOhneTrefferEintrag(text=e.text, anzahl=e.anzahl) for e in eintraege
            ],
        )
    except Exception as e:
        logger.error(
            f"Error fetching searches without hits: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


class MusterHinweisEintrag(BaseModel):
    konto_a: str
    name_a: Optional[str]
    konto_b: str
    name_b: Optional[str]
    # "nutzung" (gegenseitig genutzt) oder "zustimmung" (einander zugestimmt)
    art: str = "nutzung"
    tage: int
    erster_tag: date
    letzter_tag: date


class MusterHinweiseResponse(BaseModel):
    aktiv: bool
    frist_tage: int
    hinweise: List[MusterHinweisEintrag]


@router.get("/muster-hinweise", response_model=MusterHinweiseResponse)
async def get_muster_hinweise(
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    service: MusterHinweiseService = Depends(get_muster_hinweise_service),
):
    """
    Muster-Hinweise (#352): Kontenpaare, die sich innerhalb von sieben Tagen gegenseitig
    genutzt haben, zuletzt aufgefallene zuerst. Nur ein Hinweis fuer Admins, keine
    Automatik (services/muster_hinweise_service.py). Ohne Paket Spielgefuehl entstehen
    keine Hinweise; ``aktiv`` sagt das dem Dashboard. Gezeigt werden nur Paare, bei
    denen beide Konten aktuell eingewilligt haben ("Punkte und Meilensteine" bzw. im
    Spielgefuehl-Modell ab Stufe ``fuer_mich``): Nach einem Widerruf erscheint die
    Person hier nicht mehr (Art. 7 Abs. 3 DSGVO), und gelesene Hinweise ohne
    Einwilligung beider loescht der Abruf nebenbei (wie der Loeschlauf).
    """
    if not schalter_wirksam("spielgefuehl_buehne", settings):
        return MusterHinweiseResponse(
            aktiv=False, frist_tage=MUSTER_FRIST_TAGE, hinweise=[]
        )
    try:
        # Hinweise aus Zustimmungen nur mit wirksamem muster_stimmen und nur, wenn
        # beide Konten aktuell zum Wortlaut mit Zustimmungen eingewilligt haben.
        mit_stimmen = stimmen_aktiv(settings)
        hinweise = await asyncio.to_thread(
            service.hinweise,
            lambda kennungen: punkte_eingewilligte(kennungen, settings),
            stimmen_eingewilligte if mit_stimmen else None,
        )
        namen = await asyncio.to_thread(
            get_anzeigename_service().namen,
            [k for h in hinweise for k in (h.konto_a, h.konto_b)],
        )
    except Exception as e:
        logger.error(f"Error fetching pattern notes: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return MusterHinweiseResponse(
        aktiv=True,
        frist_tage=MUSTER_FRIST_TAGE,
        hinweise=[
            MusterHinweisEintrag(
                konto_a=h.konto_a,
                name_a=namen.get(h.konto_a),
                konto_b=h.konto_b,
                name_b=namen.get(h.konto_b),
                art=h.art,
                tage=h.tage,
                erster_tag=h.erster_tag,
                letzter_tag=h.letzter_tag,
            )
            for h in hinweise
        ],
    )
