import uuid
from datetime import date
from typing import Dict, List, Optional, Tuple, TYPE_CHECKING
from fastapi import Depends, Header, HTTPException

if TYPE_CHECKING:
    # Only needed for the type annotation on the lazily-built Post service; imported
    # under TYPE_CHECKING to avoid pulling the registry/service graph at module load.
    from services.content.base_content_service import BaseContentService
    from services.abzeichen_service import AbzeichenService
    from services.themen_vorschlag import ThemenVorschlagService
    from services.punkteflug_service import PunkteflugMesser
from core.config import settings, Settings
from utils.rate_limiter import RateLimiter
from services.orchestration.content_orchestrator import ContentOrchestrator
from services.content.commentary_service import CommentaryService
from services.content.reference_service import ReferenceService
from services.content.statement_service import StatementService
from services.content.generic_text_service import GenericTextService
from services.voting_service import VotingService
from services.anzeigename_service import angemeldet, get_anzeigename_service
from services import art9_einwilligung_service, nutzungsbedingungen_service
from services.beitrag_fuer_aufrufer import Aufrufer
from services.content.beitrag_aendern_service import BeitragAendernService
from services.content.beitrag_loeschen_service import BeitragLoeschenService
from services.beitrag_laden import BeitragLader, beitrag_laden
from repositories.interfaces.content_repository import IContentRepository
from repositories.implementations.qdrant.moderation_repository import (
    get_moderation_repository,
)
from services.suchen_ohne_treffer_service import (
    SuchenOhneTrefferService,
    get_personen_des_tages,
)
from services.unbeantwortete_aussagen_service import UnbeantworteteAussagenService
from services.aussage_themen_service import AussageThemenService
from services.themen_aussagen_service import ThemenAussagenService
from repositories.aussage_themen_repository import get_aussage_themen_repository
from repositories.implementations.qdrant.qdrant_repository_factory import (
    QdrantRepositoryFactory,
)
from repositories.suchen_ohne_treffer_repository import (
    get_suchen_ohne_treffer_repository,
)
from repositories.suchanfrage_freigabe_repository import (
    get_suchanfrage_freigabe_repository,
)
from repositories.feedback_repository import get_feedback_repository
from services.feedback_service import FeedbackService
from repositories.suche_rueckmeldung_repository import (
    get_suche_rueckmeldung_repository,
)
from services.suche_rueckmeldung_service import SucheRueckmeldungService
from repositories.einladung_repository import get_einladung_repository
from services.einladung_service import EinladungService
from infrastructure.keycloak_konten import KeycloakKonten
from services.bilanz_service import BilanzService
from services.dashboard_service import DashboardService
from repositories.search_tracking_repository import get_search_tracking_repository
from repositories.usage_tracking_repository import get_usage_repository
from services.gegenlesen.gegenlesen_service import (
    SPRACHWERKZEUGE,
    GegenlesenService,
    lade_parteistimme,
    lade_statt_sag_liste,
    lade_urteil_liste,
)
from services.kuerzungsvorschlag_service import KuerzungsvorschlagService
from services.loeschfristen_service import LoeschfristenService
from services.muster_hinweise_service import MusterHinweiseService
from services.meilensteine_service import MeilensteineService
from services.punkte_service import PunkteService
from services.spracherkennung.spracherkennung import SPRACHERKENNUNG, Spracherkennung
from services.moderation_service import ModerationService
from repositories.content_report_repository import get_content_report_repository
from repositories.einwurf_repository import get_einwurf_repository
from repositories.sperre_repository import get_sperre_repository
from repositories.loeschauftrag_repository import get_loeschauftrag_repository
from repositories.schalter_repository import get_schalter_repository
from repositories.team_repository import get_team_repository
from repositories.team_fortschritt_repository import get_team_fortschritt_repository
from repositories.haeppchen_geuebt_repository import get_haeppchen_geuebt_repository
from repositories.ankunft_repository import get_ankunft_repository
from repositories.erster_weg_repository import get_erster_weg_repository
from repositories.aufrufe_repository import get_aufrufe_repository
from repositories.haeppchen_zaehler_repository import get_haeppchen_zaehler_repository
from repositories.wochenzahlen_repository import get_wochenzahlen_repository
from services.wochenzahlen_service import WochenzahlenService
from repositories.vorgaenge_repository import get_vorgaenge_repository
from services.vorgaenge_service import VorgaengeService
from repositories.einstiegs_auswertung_repository import (
    get_einstiegs_auswertung_repository,
)
from services.einstiegs_auswertung_service import EinstiegsAuswertungService
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger

logger = get_logger(__name__)


# Global manager instances
statement_service_instance: Optional[StatementService] = None
commentary_service_instance: Optional[CommentaryService] = None
reference_service_instance: Optional[ReferenceService] = None
generic_text_service_instance: Optional[GenericTextService] = None
# Registry-driven content type (Post): a generic BaseContentService built from a spec,
# lazily instantiated on first use (no per-type service subclass / no orchestrator seeding).
post_service_instance: Optional["BaseContentService"] = None
# Registry-driven content type (Image): same pattern as Post.
image_service_instance: Optional["BaseContentService"] = None
content_orchestrator_instance: Optional[ContentOrchestrator] = None
voting_service_instance: Optional[VotingService] = None


def get_settings() -> Settings:
    return settings


def initialize_services() -> None:
    """
    Initializes the singleton instances for the content services and orchestrator.

    NOTE: This function now only creates the service instances without blocking data loading.
    Data loading is handled by the SeedingService in the background.
    """
    global content_orchestrator_instance
    if content_orchestrator_instance is not None:
        logger.debug(
            "ContentOrchestrator already initialized. Skipping initialize_services()"
        )
        return

    logger.info("===== Starting Lightweight Content Service Initialization =====")

    settings_instance = get_settings()
    logger.debug("got settings...")

    # Create content service instances (lightweight - no data loading)
    global statement_service_instance
    statement_service_instance = StatementService(settings=settings_instance)
    # NLI-Stufe (#387): das Modell im Hintergrund laden, damit die erste Suche nicht
    # darauf wartet. Ohne Modell gilt die Schwelle, der Start scheitert nicht daran.
    statement_service_instance.nli_vorladen()
    # Die Polaritaet der Suche (#574) und der Bezug (services/search/bezug.py) nutzen
    # dasselbe Modell; ist die NLI-Stufe aus, laedt es hier, sonst wartete die Suche
    # vergeblich auf ein nie geladenes Modell.
    if (
        settings_instance.suche_polaritaet_nli != "aus"
        or settings_instance.suche_bezug_nli
    ) and settings_instance.dieselbe_aussage_nli == "aus":
        from core.config import NLI_MODELL
        from services.dieselbe_behauptung.nli_modell import nli_modell

        nli_modell(NLI_MODELL).vorladen()

    global commentary_service_instance
    commentary_service_instance = CommentaryService(settings=settings_instance)

    global reference_service_instance
    reference_service_instance = ReferenceService(settings=settings_instance)

    global generic_text_service_instance
    generic_text_service_instance = GenericTextService(settings=settings_instance)

    global voting_service_instance
    voting_service_instance = VotingService(settings_instance.startkonto_kennungen())
    logger.debug("created content service instances...")

    # Create the content orchestrator instance (without triggering data load)
    content_orchestrator_instance = ContentOrchestrator(
        settings=settings_instance,
        statement_service=statement_service_instance,
        commentary_service=commentary_service_instance,
        reference_service=reference_service_instance,
        generic_text_service=generic_text_service_instance,
    )
    logger.debug("created content orchestrator instance...")

    # NOTE: Removed blocking initialize_repositories() call
    # Data loading is now handled by SeedingService in background

    logger.info("===== Finished Lightweight Content Service Initialization =====")


# Dependency injection functions


def get_content_orchestrator() -> ContentOrchestrator:
    if content_orchestrator_instance is None:
        raise ValueError("ContentOrchestrator has not been initialized.")
    return content_orchestrator_instance


def get_statement_service() -> StatementService:
    if statement_service_instance is None:
        raise ValueError("StatementService has not been initialized.")
    return statement_service_instance


def get_suchen_ohne_treffer_service(
    statement_service: StatementService = Depends(get_statement_service),
) -> SuchenOhneTrefferService:
    return SuchenOhneTrefferService(
        get_suchen_ohne_treffer_repository(),
        statement_service,
        get_personen_des_tages(),
        get_suchanfrage_freigabe_repository(),
    )


def get_bilanz_service(
    settings: Settings = Depends(get_settings),
) -> BilanzService:
    # Ohne Bereinigungsjob bleiben die Nutzungsereignisse, eine Frist gilt dann nicht.
    return BilanzService(
        get_search_tracking_repository(),
        get_usage_repository(),
        settings.usage_retention_days if settings.enable_bereinigungsjob else None,
    )


def get_dashboard_service() -> DashboardService:
    """Admin-Dashboard der Bilanz: Teamlinks und Haeppchen-Wiederkehr, nur Summen."""
    from repositories.dashboard_repository import get_dashboard_repository
    from services.haeppchen_punkte_service import haeppchen_punkte_wirksam

    return DashboardService(
        EinladungService(get_einladung_repository(), None),
        get_dashboard_repository(),
        haeppchen_punkte_wirksam,
    )


def get_wochenzahlen_service() -> WochenzahlenService:
    """Wochenzahlen der Admins: Zahl neuer Eintraege je Woche, ohne Kennung."""
    from domain.content_registry import BEITRAGSTYPEN_WERTE

    async def beitraege(von, bis, ausgenommen) -> int:
        return await get_content_repository(settings).anzahl_angelegt(
            von, bis, BEITRAGSTYPEN_WERTE, ausgenommen
        )

    return WochenzahlenService(
        beitraege,
        get_wochenzahlen_repository(),
        get_haeppchen_zaehler_repository(),
        settings.startkonto_kennungen(),
        _haeppchen_je_tag,
    )


def _haeppchen_je_tag(von):
    """Geuebte Haeppchen je Tag, erst ab dem Tag des Einschaltens; sonst None."""
    from repositories.schalter_repository import get_schalter_repository
    from services.schalter_service import schalter_wirksam

    if not schalter_wirksam("mehr_auswertung", settings):
        return None
    seit = get_schalter_repository().eingeschaltet_am("mehr_auswertung")
    if seit is None:
        return None
    from datetime import timezone

    tag = seit.astimezone(timezone.utc).date()
    return tag, get_haeppchen_zaehler_repository().tage(von)


def get_einstiegs_auswertung_service() -> EinstiegsAuswertungService:
    """Einstiegs-Auswertung der Admins: gerundete Summen, beim Abruf gerechnet."""
    from domain.content_registry import BEITRAGSTYPEN_WERTE
    from repositories.schalter_repository import get_schalter_repository

    async def beitraege(kennungen):
        return await get_content_repository(settings).autoren_und_zeiten(
            kennungen, BEITRAGSTYPEN_WERTE
        )

    return EinstiegsAuswertungService(
        get_einstiegs_auswertung_repository().zeitpunkte,
        beitraege,
        get_schalter_repository().eingeschaltet_am,
        settings.startkonto_kennungen(),
    )


def get_vorgaenge_service() -> VorgaengeService:
    """Vorgangszaehler: angefangen und abgeschlossen je Tag, ohne Kennung."""
    return VorgaengeService(get_vorgaenge_repository())


def get_aussage_themen_service(
    statement_service: StatementService = Depends(get_statement_service),
) -> AussageThemenService:
    from repositories.themen_stimmen_repository import get_themen_stimmen_repository
    from services.schalter_service import schalter_wirksam

    return AussageThemenService(
        get_aussage_themen_repository(),
        statement_service,
        # "Themen gemeinsam zuordnen": erst beim Abstimmen die Datenbank
        stimmen=_SpaetesRepository(get_themen_stimmen_repository),
        gemeinsam=lambda: schalter_wirksam("themen_gemeinsam"),
        ausgenommen=lambda: get_settings().startkonto_kennungen(),
    )


class _SpaetesRepository:
    """Holt das Repository erst beim ersten Zugriff: ohne Schalter keine Verbindung."""

    def __init__(self, holen):
        self._holen = holen

    def __getattr__(self, name):
        return getattr(self._holen(), name)


def _themen_punkte(kennung: str):
    """
    Punkte fuer gleich gewaehlte Themen je Tag: nur mit Schalter und einer Einwilligung,
    deren Wortlaut sie nennt (THEMEN_WORTLAUTE), und nur fuer Wahlen ab ihr.
    """
    from domain.themen_stimmen import punkte_je_tag
    from repositories.themen_stimmen_repository import get_themen_stimmen_repository
    from services.schalter_service import schalter_wirksam
    from services.spielgefuehl_service import themen_einwilligung_seit

    if not schalter_wirksam("themen_gemeinsam"):
        return {}
    seit = themen_einwilligung_seit(kennung)
    if seit is None:
        return {}
    zeilen = get_themen_stimmen_repository().punktezeilen(kennung, seit.date())
    return punkte_je_tag(zeilen)


_themen_vorschlag_service: Optional["ThemenVorschlagService"] = None


class _EinbetterDesDienstes:
    """Der Embeddings-Manager erst beim Einbetten geholt: Ist er noch nicht gestartet,
    scheitert der Vorschlag im Service (leere Liste), nicht schon die Dependency."""

    async def encode_query_async(self, query: str):
        from services.embeddings.qdrant_embeddings_manager import (
            get_embeddings_manager,
        )

        return await get_embeddings_manager().encode_query_async(query)


def get_themen_vorschlag_service() -> "ThemenVorschlagService":
    """
    Der eine ThemenVorschlagService des Prozesses (#401): Er haelt die Prototypen und die
    Vektoren der Zuordnungen von Hand im Speicher; die Beispiele kommen aus dem Testset
    (AussageThemenService.testset). Wirft nicht: Fehlt der Statement-Service oder das
    Modell noch, scheitert erst der Bau bzw. die Einbettung, und der Vorschlag ist leer.
    Die Schwellen liest er einmal beim ersten Aufruf; geaendert wirken sie nach einem
    Neustart.
    """
    global _themen_vorschlag_service
    if _themen_vorschlag_service is None:
        from core.config import NLI_MODELL
        from services.dieselbe_behauptung.nli_modell import nli_modell
        from services.themen_vorschlag import Schwellen, ThemenVorschlagService

        einstellungen = get_settings()

        async def beispiele_laden():
            themen_service = AussageThemenService(
                get_aussage_themen_repository(), get_statement_service()
            )
            return [(z.text, list(z.themen)) for z in await themen_service.testset()]

        _themen_vorschlag_service = ThemenVorschlagService(
            einbetter=_EinbetterDesDienstes(),
            beispiele_laden=beispiele_laden,
            schwellen=Schwellen(
                einstellungen.themen_vorschlag_ab,
                einstellungen.themen_vorschlag_abstand_hoechstens,
                einstellungen.themen_vorschlag_folgerung_ab,
            ),
            folgerer=(
                nli_modell(NLI_MODELL) if einstellungen.themen_vorschlag_nli else None
            ),
        )
    return _themen_vorschlag_service


def get_themen_aussagen_service(
    statement_service: StatementService = Depends(get_statement_service),
) -> ThemenAussagenService:
    """
    "Alles zum Thema" (#754). Die Nutzung erst beim Aufruf nachschlagen: Das
    Repository baut beim ersten Zugriff eine Verbindung auf.
    """
    return ThemenAussagenService(
        get_aussage_themen_repository(),
        statement_service,
        lambda ids: get_usage_repository().get_usage_counts_batch(ids),
    )


def get_unbeantwortete_aussagen_service(
    statement_service: StatementService = Depends(get_statement_service),
    suchen_ohne_treffer: SuchenOhneTrefferService = Depends(
        get_suchen_ohne_treffer_service
    ),
    themen: AussageThemenService = Depends(get_aussage_themen_service),
) -> UnbeantworteteAussagenService:
    return UnbeantworteteAussagenService(statement_service, suchen_ohne_treffer, themen)


# Wie viele Aussagen hoechstens fuer den Bedarf der Team-Quests gelesen werden.
TEAM_BEDARF_HOECHSTENS = 5000


async def team_bedarf() -> Tuple[Optional[str], int]:
    """
    Der Bedarf fuer die Team-Quests (#792): das Thema mit den meisten Aussagen aus "Hier
    fehlt eine Antwort" und deren Zahl. Solange es kein Wochenthema gibt, gilt dieses
    Thema. Die Dienste erst beim Aufruf geholt, einmal je Woche
    (services/team_fortschritt_service.py).
    """
    from services.team_fortschritt_service import bedarf_aus

    statement_service = get_statement_service()
    dienst = get_unbeantwortete_aussagen_service(
        statement_service,
        get_suchen_ohne_treffer_service(statement_service),
        get_aussage_themen_service(statement_service),
    )
    liste = await dienst.liste(limit=TEAM_BEDARF_HOECHSTENS)
    return bedarf_aus(a.themen for a in liste)


async def team_duell_liste() -> Tuple[Optional[str], List[str]]:
    """
    Die gemeinsame Liste fuers Duell der Woche: das Thema mit dem meisten Bedarf (wie bei
    der Team-Quest) und die IDs seiner Aussagen ohne Antwort, in der Reihenfolge von "Hier
    fehlt eine Antwort". Einmal je Woche beim Paaren (services/team_duell_service.py).
    """
    from services.team_fortschritt_service import bedarf_aus

    statement_service = get_statement_service()
    dienst = get_unbeantwortete_aussagen_service(
        statement_service,
        get_suchen_ohne_treffer_service(statement_service),
        get_aussage_themen_service(statement_service),
    )
    liste = await dienst.liste(limit=TEAM_BEDARF_HOECHSTENS)
    thema, _ = bedarf_aus(a.themen for a in liste)
    if thema is None:
        return None, []
    return thema, [str(a.statement_id) for a in liste if thema in a.themen]


def get_feedback_service() -> FeedbackService:
    return FeedbackService(get_feedback_repository())


def get_suche_rueckmeldung_service() -> SucheRueckmeldungService:
    return SucheRueckmeldungService(get_suche_rueckmeldung_repository())


def _sichtbare_beitraege(settings: Settings):
    """Die sichtbaren Beitraege einer Person, fuer Punkte und Meilensteine."""
    from domain.content_registry import BEITRAGSTYPEN_WERTE
    from repositories.aggregated.content_repository import ContentRepository

    async def sichtbare_beitraege(user_id: str):
        # get_by_author laesst gesperrte und geloeschte Beitraege aus: Sie verlieren
        # ihre Punkte (#352) und zaehlen nicht fuer Meilensteine (#351).
        return await ContentRepository(settings).get_by_author(
            # Alle Beitraege der Person, wie get_user_statistics.
            user_id,
            limit=10000,
            offset=0,
            content_types=BEITRAGSTYPEN_WERTE,
        )

    return sichtbare_beitraege


def _quest_tage_mit_doppelsiegen(kennung: str, beitraege) -> Dict[date, int]:
    """Quest-Tage der Team-Quests plus Doppelsiege (beide Dienste fragen ihre Schalter)."""
    from services.team_duell_service import get_team_duell_service
    from services.team_fortschritt_service import get_team_fortschritt_service

    beitraege = list(beitraege)
    tage = dict(get_team_fortschritt_service().quest_tage(kennung, beitraege))
    for tag, n in get_team_duell_service().doppelsieg_tage(kennung, beitraege).items():
        tage[tag] = tage.get(tag, 0) + n
    return tage


def get_punkte_service(
    settings: Settings = Depends(get_settings),
) -> PunkteService:
    from repositories.punkte_repository import get_punkte_repository
    from repositories.usage_tracking_repository import get_usage_repository
    from services.haeppchen_punkte_service import get_haeppchen_punkte_service
    from services.team_fortschritt_service import get_team_fortschritt_service

    return PunkteService(
        _sichtbare_beitraege(settings),
        get_usage_repository(),
        get_punkte_repository(),
        settings,
        # Team-Quests (#792): Der Dienst fragt seinen Schalter selbst.
        # Ein Doppelsieg im Duell der Woche zaehlt wie eine weitere Team-Quest.
        quest_tage=_quest_tage_mit_doppelsiegen,
        quests_wirksam=get_team_fortschritt_service().quests_wirksam,
        # Kontern-Haeppchen: Der Dienst fragt seinen Schalter selbst.
        # Erst beim Abruf: ohne wirksamen Schalter keine Datenbank
        haeppchen_je_tag=lambda k: get_haeppchen_punkte_service().punkte_je_tag(k),
        uebungen_freigegeben=_uebungen_freigegeben,
        themen_punkte=_themen_punkte,
    )


def _uebungen_freigegeben(kennung: str):
    """
    Freigabetage der eigenen Uebungen fuer Punkte und Meilensteine, die einzige Quelle auch
    fuer Rangliste, Punkteflug und Abzeichen. Nur mit einer Einwilligung, die Uebungen nennt.
    """
    from services.schalter_service import schalter_wirksam
    from services.spielgefuehl_service import uebungen_eingewilligt
    from services.uebung_einreichung_service import (
        SCHALTER,
        get_uebung_einreichung_service,
    )

    # Ohne wirksamen Schalter keine (und kein Datenbankzugriff), wie bei den Haeppchen
    if not schalter_wirksam(SCHALTER) or not uebungen_eingewilligt(kennung):
        return []
    return get_uebung_einreichung_service().freigabetage(kennung)


def get_punkteflug_messer(
    settings: Settings = Depends(get_settings),
) -> "PunkteflugMesser":
    """Punkteflug (seit 19.12.2026 Basisfunktion): Der Punktedienst entsteht erst beim
    Rechnen."""
    from services.punkteflug_service import PunkteflugMesser

    return PunkteflugMesser(lambda: punkte_fuer_den_flug(settings), settings)


def punkte_fuer_den_flug(settings: Settings) -> PunkteService:
    """Der Punktedienst des Punkteflugs; eigene Naht, damit Unit-Tests jeder Aktion mit
    Punkten ohne Datenbank laufen (tests/conftest.py, punkteflug_ohne_datenbank)."""
    return get_punkte_service(settings)


def abzeichen_service_bauen(settings: Settings) -> "AbzeichenService":
    """Fuer main.py: der Dienst der sichtbaren Abzeichen, mit den Meilensteinen (#351)."""
    from repositories.abzeichen_sichtbarkeit_repository import (
        get_abzeichen_sichtbarkeit_repository,
    )
    from services.abzeichen_service import AbzeichenService

    meilensteine = get_meilensteine_service(settings)

    async def alle_meilensteine(user_id: str):
        # Seit dem 28.11.2026 zaehlen alle Meilensteine des Servers, auch die Wegmarken.
        return await meilensteine.meilensteine(user_id)

    from domain.spielgefuehl import in_rangliste
    from repositories.spielgefuehl_repository import get_spielgefuehl_repository
    from services.spielgefuehl_service import buehne_aktiv

    def spielt_mit(user_id: str) -> bool:
        antwort = get_spielgefuehl_repository().lesen(user_id)
        return antwort is not None and in_rangliste(antwort.wirksame_stufe)

    return AbzeichenService(
        get_abzeichen_sichtbarkeit_repository(),
        alle_meilensteine,
        settings,
        # Spielgefuehl-Modell: Abzeichen nur in der Rangliste (domain/spielgefuehl.py)
        buehne_aktiv=lambda: buehne_aktiv(settings),
        mitspielende=lambda: list(get_spielgefuehl_repository().teilnehmende()),
        spielt_mit=spielt_mit,
    )


def get_meilensteine_service(
    settings: Settings = Depends(get_settings),
) -> MeilensteineService:
    from repositories.punkte_repository import get_punkte_repository
    from repositories.usage_tracking_repository import get_usage_repository

    async def beantwortet_einer(beitrag_ids):
        # Erst beim Abruf geholt, damit sich der Dienst auch vor der Initialisierung
        # bauen laesst (abzeichen_service_bauen, Tests).
        return await get_statement_service().beantwortet_einer(beitrag_ids)

    return MeilensteineService(
        _sichtbare_beitraege(settings),
        get_usage_repository(),
        get_punkte_repository(),
        settings,
        beantwortet_einer,
        uebungen_freigegeben=_uebungen_freigegeben,
    )


def _punkte_eingewilligte(kennungen):
    from services.spielgefuehl_service import punkte_eingewilligte

    return punkte_eingewilligte(kennungen)


def _stimmen_eingewilligte(kennungen):
    from services.spielgefuehl_service import stimmen_eingewilligte

    return stimmen_eingewilligte(kennungen)


def get_muster_hinweise_service() -> MusterHinweiseService:
    """
    Mit den Bedingungen fuer den Abgleich im Loeschlauf: Nutzungen wie im
    Admin-Dashboard ("Punkte und Meilensteine" bzw. Spielgefuehl ab "Nur fuer mich"),
    Zustimmungen Wortlaut -27 ab "Nur fuer mich" und Art.-9-Einwilligung.
    """
    from repositories.muster_hinweis_repository import get_muster_hinweis_repository

    from services.schalter_service import get_schalter_service

    return MusterHinweiseService(
        get_muster_hinweis_repository(),
        eingewilligte=_punkte_eingewilligte,
        stimmen_eingewilligte=_stimmen_eingewilligte,
        stand_sichern=lambda: get_schalter_service().admin_werte_streng(),
    )


def _keycloak_konten() -> Optional[KeycloakKonten]:
    """Ohne Zugang zur Keycloak-Admin-Schnittstelle None; so laeuft es im Dev-Stack."""
    if not (
        settings.keycloak_url
        and settings.keycloak_admin_client_id
        and settings.keycloak_admin_client_secret
    ):
        return None
    return KeycloakKonten(
        basis_url=settings.keycloak_url,
        realm=settings.keycloak_realm,
        client_id=settings.keycloak_admin_client_id,
        client_secret=settings.keycloak_admin_client_secret,
        app_client_id=settings.keycloak_app_client_id,
        app_url=settings.app_url,
    )


def get_adressen_im_realm() -> Optional[KeycloakKonten]:
    """
    Bestaetigte Adressen im Realm, etwa fuer die Mail "Konto ist gelöscht"
    (mvp/scripts/manual/loeschung_bestaetigen.py); ohne Zugang None.
    """
    return _keycloak_konten()


def get_konten_zusammenfuehren_service():
    """
    Konten zusammenfuehren (services/wartung/konten_zusammenfuehren.py): ohne Zugang zur
    Keycloak-Admin-Schnittstelle None, die Admin-Seite sagt dann, dass es fehlt.
    """
    realm = _keycloak_konten()
    if realm is None:
        return None
    from infrastructure.database.connection import get_app_database
    from services.embeddings.qdrant_embeddings_manager import get_embeddings_manager
    from services.wartung.konten_zusammenfuehren import KontenZusammenfuehrenService

    manager = get_embeddings_manager()
    return KontenZusammenfuehrenService(
        get_app_database().engine,
        manager.client,
        manager.collection_name,
        realm,
        admins=[u.strip() for u in settings.admin_users.split(",") if u.strip()],
        startkonten=settings.startkonto_kennungen(),
    )


def get_update_mail_service():
    """
    Update-Mail (services/update_mail_service.py): Realm und SMTP wie bei Einladungen
    und Meldungen; fehlt eins, sagt die Admin-Seite was und verschickt nichts.
    """
    from infrastructure.mail.versand import get_mailversand
    from repositories.update_mail_repository import get_update_mail_repository
    from services.update_mail_service import UpdateMailService

    return UpdateMailService(
        get_update_mail_repository(),
        _keycloak_konten(),
        get_mailversand(settings),
        settings,
    )


def get_einladung_service() -> EinladungService:
    """
    Ohne Zugang zur Keycloak-Admin-Schnittstelle lassen sich Einladungen verwalten,
    aber nicht einloesen (503).
    """
    from services.team_service import get_team_service

    return EinladungService(
        get_einladung_repository(), _keycloak_konten(), get_team_service()
    )


_gegenlesen_service: Optional[GegenlesenService] = None


_nutzung_rate_limiter: Optional[RateLimiter] = None


def get_nutzung_rate_limiter() -> RateLimiter:
    """Das Rate-Limit am Zaehl-Endpunkt (#352), Werte aus der Konfiguration."""
    global _nutzung_rate_limiter
    if _nutzung_rate_limiter is None:
        _nutzung_rate_limiter = RateLimiter(
            max_requests=settings.nutzung_rate_limit_anfragen,
            window_minutes=settings.nutzung_rate_limit_minuten,
        )
    return _nutzung_rate_limiter


_ereignis_rate_limiter: Optional[RateLimiter] = None


def get_ereignis_rate_limiter() -> RateLimiter:
    """
    Drosselung von POST /api/v1/ereignis (#799): ein Schluessel fuer alle, Fenster
    eine Sekunde, nur im Arbeitsspeicher; keine Adresse, kein Wochenbezug.
    """
    global _ereignis_rate_limiter
    if _ereignis_rate_limiter is None:
        _ereignis_rate_limiter = RateLimiter(
            max_requests=settings.ereignis_je_sekunde, window_seconds=1
        )
    return _ereignis_rate_limiter


_haeppchen_rate_limiter: Optional[RateLimiter] = None


def get_haeppchen_rate_limiter() -> RateLimiter:
    """
    Drosselung von POST /api/v1/haeppchen/gezaehlt (#935): ein Schluessel fuer alle,
    Fenster eine Sekunde, nur im Arbeitsspeicher; keine Adresse.
    """
    global _haeppchen_rate_limiter
    if _haeppchen_rate_limiter is None:
        _haeppchen_rate_limiter = RateLimiter(
            max_requests=settings.haeppchen_zaehlen_je_sekunde, window_seconds=1
        )
    return _haeppchen_rate_limiter


_ankunft_rate_limiter: Optional[RateLimiter] = None


def get_ankunft_rate_limiter() -> RateLimiter:
    """
    Drosselung von POST /api/v1/ankunft (Ankuenfte je Kampagnenwort): wie bei
    /api/v1/ereignis ein Schluessel fuer alle, Fenster eine Sekunde, nur im
    Arbeitsspeicher; keine Adresse. POST /api/v1/erster-weg nutzt sie mit eigenem
    Schluessel, also eigenem Kontingent.
    """
    global _ankunft_rate_limiter
    if _ankunft_rate_limiter is None:
        _ankunft_rate_limiter = RateLimiter(
            max_requests=settings.ankunft_je_sekunde, window_seconds=1
        )
    return _ankunft_rate_limiter


def get_gegenlesen_service() -> GegenlesenService:
    """Einmal je Prozess: die Listen "statt X sag Y", Parteistimme und Urteil werden
    beim ersten Aufruf gelesen."""
    global _gegenlesen_service
    if _gegenlesen_service is None:
        _gegenlesen_service = GegenlesenService(
            statt_sag=lade_statt_sag_liste(),
            werkzeuge=SPRACHWERKZEUGE,
            parteistimme=lade_parteistimme(),
            urteil=lade_urteil_liste(),
            # Regeln zum Ton (#897), seit 19.12.2026 Basisfunktion; der Dienst cacht die Abfrage.
            ton_an=_gegenlesen_ton_an,
        )
    return _gegenlesen_service


def _gegenlesen_ton_an() -> bool:
    from services.schalter_service import schalter_wirksam

    return schalter_wirksam("gegenlesen_ton")


_guete_service = None


def get_guete_service():
    """
    Einmal je Prozess (#427): haelt das Gegenlesen je Titel und Text im Speicher vor
    und teilt sich Sprachmodell und Stimmen-Tabelle mit Gegenlesen und Abstimmen.
    """
    global _guete_service
    if _guete_service is None:
        from domain.guete import Guetegewichte
        from repositories.vote_repository import VoteRepository
        from services.guete_service import GueteService

        einstellungen = get_settings()
        _guete_service = GueteService(
            get_gegenlesen_service(),
            VoteRepository(),
            einstellungen.startkonto_kennungen(),
            Guetegewichte(
                stimmen_ab=einstellungen.guete_stimmen_ab,
                stimmen_gewicht_max=einstellungen.guete_stimmen_gewicht_max,
                stimmen_halbwert=einstellungen.guete_stimmen_halbwert,
                kriterien_hoechstens=einstellungen.guete_kriterien_hoechstens,
            ),
        )
    return _guete_service


def get_spracherkennung() -> Spracherkennung:
    """Eine Instanz je Prozess; der Start lädt Lingua vor (main.py)."""
    return SPRACHERKENNUNG


_kuerzungsvorschlag_service: Optional[KuerzungsvorschlagService] = None


def get_kuerzungsvorschlag_service() -> KuerzungsvorschlagService:
    """Einmal je Prozess; teilt sich das Sprachmodell mit dem Gegenlesen (#403)."""
    global _kuerzungsvorschlag_service
    if _kuerzungsvorschlag_service is None:
        _kuerzungsvorschlag_service = KuerzungsvorschlagService(
            werkzeuge=SPRACHWERKZEUGE
        )
    return _kuerzungsvorschlag_service


def get_moderation_service() -> ModerationService:
    """
    Der Moderationsdienst ueber die Repository-Singletons. Die Repositories, die erst
    das endgueltige Entfernen braucht (Stimmen, Einwuerfe, Sperren), holt der Dienst
    selbst, wenn es so weit ist; vorher oeffnet er keine Verbindung dafuer.
    """
    return ModerationService(
        report_repo=get_content_report_repository(),
        moderation_repo=get_moderation_repository(),
    )


def _loeschantrag_repository():
    from repositories.loeschantrag_repository import get_loeschantrag_repository

    return get_loeschantrag_repository()


def get_loeschfristen_service() -> LoeschfristenService:
    from repositories.eigene_inhalte_repository import get_eigene_inhalte_repository

    return LoeschfristenService(
        get_content_report_repository(),
        get_einwurf_repository(),
        get_moderation_repository(),
        get_moderation_service(),
        get_sperre_repository(),
        # Ohne Zugang zur Keycloak-Admin-Schnittstelle bleiben Konten im Realm unberuehrt.
        _keycloak_konten(),
        # Suchereignisse abgeschlossener Tage zu Tageszaehlern verdichten (#495).
        get_search_tracking_repository(),
        # Erledigte Loeschauftraege nach dem Widerruf (DSFA R9b).
        get_loeschauftrag_repository(),
        # Verlauf der Schalter nach einem Jahr (#708).
        get_schalter_repository(),
        # Teamdaten nie benutzter Konten gehen mit dem Konto.
        get_team_repository(),
        # Abgelaufene offene Team-Einladungen am Tag nach ihrem letzten Tag.
        offene_einladungen=get_einladung_repository(),
        # Ankuenfte je Kampagnenwort und Tag nach zwoelf Monaten.
        ankuenfte=get_ankunft_repository(),
        # Erster Weg je Kampagnenwort und Tag nach zwoelf Monaten.
        erster_weg=get_erster_weg_repository(),
        haeppchen_tage=get_haeppchen_zaehler_repository(),
        loesch_vermerke=get_eigene_inhalte_repository(),
        # Vorgangszaehler je Tag nach zwoelf Monaten.
        vorgaenge=get_vorgaenge_repository(),
        # Aufrufe je Seite und Tag nach zwoelf Monaten (#761).
        aufrufe=get_aufrufe_repository(),
        # Stundenzaehler des Team-Fortschritts quasi-live mit dem Wochenwechsel.
        team_stunden=get_team_fortschritt_repository(),
        # Geuebte Kontern-Haeppchen nach 400 Tagen.
        haeppchen_geuebt=get_haeppchen_geuebt_repository(),
        # Nachweis der Update-Mail-Einwilligung drei Jahre nach dem Widerruf.
        update_mail=_update_mail_repository(),
        # Duellwerte und Duelle (Duell der Woche) nach 400 Tagen.
        team_duelle=_team_duell_repository(),
        # Loeschantraege aus der App: ueberfaellige als WARNING.
        loeschantraege=_loeschantrag_repository(),
        # Abgelehnte Uebungs-Einreichungen nach 90 Tagen.
        uebung_einreichungen=_uebung_einreichung_repository(),
        themen_stimmen=_themen_stimmen_repository(),
    )


def _themen_stimmen_repository():
    from repositories.themen_stimmen_repository import get_themen_stimmen_repository

    return get_themen_stimmen_repository()


def _uebung_einreichung_repository():
    from repositories.uebung_einreichung_repository import (
        get_uebung_einreichung_repository,
    )

    return get_uebung_einreichung_repository()


def _team_duell_repository():
    from repositories.team_duell_repository import get_team_duell_repository

    return get_team_duell_repository()


def _update_mail_repository():
    from repositories.update_mail_repository import get_update_mail_repository

    return get_update_mail_repository()


def get_content_repository(
    settings: Settings = Depends(get_settings),
) -> IContentRepository:
    """Das aggregierte Content-Repository: liest und loescht jeden Beitragstyp."""
    return QdrantRepositoryFactory().create_content_repository(settings)


def get_beitrag_laden(settings: Settings = Depends(get_settings)) -> BeitragLader:
    """
    ``beitrag_laden`` ueber das aggregierte Repository, fuer Nutzung und Stimmen.

    Das Repository entsteht erst beim Laden, nicht beim Aufloesen der Dependency:
    Scheitert es, faengt das ``try`` des Endpunkts den Fehler wie einen Ausfall des
    Suchindex (die Stimme zaehlt trotzdem, die Nutzung antwortet mit ihrem 500).
    """

    async def laden(content_id: uuid.UUID):
        return await beitrag_laden(content_id, get_content_repository(settings))

    return laden


def get_beitrag_loeschen_service(
    repository: IContentRepository = Depends(get_content_repository),
) -> BeitragLoeschenService:
    """Ueber das aggregierte Repository: Loeschen gilt fuer jeden Beitragstyp."""
    return BeitragLoeschenService(repository, get_moderation_repository())


def get_beitrag_aendern_service(
    repository: IContentRepository = Depends(get_content_repository),
) -> BeitragAendernService:
    """Ueber das aggregierte Repository, wie das Loeschen (#299)."""
    from repositories.vote_repository import VoteRepository

    return BeitragAendernService(
        repository,
        get_reference_service().herkunft_id,
        get_content_report_repository().hat_offene_meldung,
        # Stimmen verfallen bei anderer Behauptung (#427); ohne StatementService
        # (Start noch nicht durch) entscheidet niemand, die Stimmen bleiben.
        gleiche_behauptung=(
            statement_service_instance.gleiche_behauptung
            if statement_service_instance is not None
            else None
        ),
        stimmen_loeschen=VoteRepository().loeschen_fuer_beitrag,
        # ... und bei gleichem Titel, wenn der Text ein ganz anderer ist (#636).
        gleicher_text=(
            statement_service_instance.gleicher_text
            if statement_service_instance is not None
            else None
        ),
    )


def get_commentary_service() -> CommentaryService:
    if commentary_service_instance is None:
        raise ValueError("CommentaryService has not been initialized.")
    return commentary_service_instance


def get_reference_service() -> ReferenceService:
    if reference_service_instance is None:
        raise ValueError("ReferenceService has not been initialized.")
    return reference_service_instance


def get_generic_text_service() -> GenericTextService:
    if generic_text_service_instance is None:
        raise ValueError("GenericTextService has not been initialized.")
    return generic_text_service_instance


def get_post_service():
    """
    Dependency for the Post content service.

    Post is a registry-driven type: instead of a hand-written PostService, a generic
    BaseContentService is built from REGISTRY[POST] on first use. Lazy init keeps it out
    of the orchestrator's seeding path (registry types are not seeded from JSON).
    """
    global post_service_instance
    if post_service_instance is None:
        from domain.content_registry import REGISTRY, create_content_service
        from domain.models.content_type import ContentType
        from repositories.implementations.qdrant.qdrant_repository_factory import (
            QdrantRepositoryFactory,
        )
        from services.embeddings.qdrant_embeddings_manager import (
            get_embeddings_manager,
        )

        # QdrantEmbeddingsManager is a process-wide singleton (see its __new__): the
        # QdrantRepositoryFactory below resolves that same shared instance the rest of
        # the app started during lifespan, so Post search/ingest uses the same started
        # manager as every other content type. Resolve it explicitly here so that, if
        # this lazy dependency is ever exercised before startup has completed, we fail
        # loudly with a clear error instead of silently building a repository on an
        # unstarted manager.
        get_embeddings_manager()  # raises if the shared manager is not yet initialized
        post_service_instance = create_content_service(
            REGISTRY[ContentType.POST], get_settings(), QdrantRepositoryFactory()
        )
    return post_service_instance


def get_image_service():
    """
    Dependency for the Image content service.

    Returns None if the embeddings manager is not yet initialized (e.g. in unit
    tests without Qdrant). Callers must guard against None before use.
    """
    global image_service_instance
    if image_service_instance is None:
        from domain.content_registry import REGISTRY, create_content_service
        from domain.models.content_type import ContentType
        from repositories.implementations.qdrant.qdrant_repository_factory import (
            QdrantRepositoryFactory,
        )
        from services.embeddings.qdrant_embeddings_manager import (
            get_embeddings_manager,
        )

        try:
            get_embeddings_manager()
        except RuntimeError:
            return None
        image_service_instance = create_content_service(
            REGISTRY[ContentType.IMAGE], get_settings(), QdrantRepositoryFactory()
        )
    return image_service_instance


def get_voting_service() -> VotingService:
    if voting_service_instance is None:
        raise ValueError("VotingService has not been initialized.")
    return voting_service_instance


def get_current_user_optional(
    x_user_id: Optional[str] = Header(None, alias="X-User"),
) -> Optional[str]:
    """
    Optional authentication dependency.
    Returns the user ID from the X-User header if present, None otherwise.
    Used for tracking anonymous vs authenticated usage.

    Der Alias ist zwingend: ohne ihn leitet FastAPI den Header-Namen aus dem
    Parameternamen ab (x_user_id -> X-User-Id). Das BFF setzt aber X-User, also
    kam hier fuer jeden echten Request None an -- und /usage-stats hat den
    Eigentuemer seiner eigenen Daten mit 403 abgewiesen. Siehe require_admin
    unten, das denselben Header schon immer korrekt liest.
    """
    return x_user_id


def anzeigename_merken(
    x_user: Optional[str] = Header(None, alias="X-User"),
    x_user_display_name: Optional[str] = Header(None, alias="X-User-Display-Name"),
    x_user_full_name: Optional[str] = Header(None, alias="X-User-Full-Name"),
) -> None:
    """
    App-weite Dependency (main.py): den Anzeigenamen aus dem BFF-Header ablegen.
    Den vollen Namen nimmt der Dienst nur fuer Startkonten (anzeigename_service).

    Synchron, damit FastAPI sie im Threadpool ausfuehrt - der seltene Schreibzugriff
    blockiert so nicht die Event-Loop. Ohne Header passiert nichts, auch kein
    Datenbankzugriff.
    """
    if x_user_display_name:
        get_anzeigename_service().merken(x_user, x_user_display_name, x_user_full_name)


def ist_admin_kopf(x_is_admin: Optional[str]) -> bool:
    """
    X-Is-Admin auswerten. Den Header setzt allein das BFF aus den Claims; aus
    Client-Anfragen entfernt es ihn vorher.
    """
    return (x_is_admin or "").lower() == "true"


def get_aufrufer(
    x_user: Optional[str] = Header(None, alias="X-User"),
    x_is_admin: Optional[str] = Header(None, alias="X-Is-Admin"),
) -> Aufrufer:
    """Wer eine Antwort mit Personenbezug bekommt (services/beitrag_fuer_aufrufer.py, #333, #385)."""
    return Aufrufer(kennung=x_user, admin_kopf=ist_admin_kopf(x_is_admin))


def require_user(
    x_user_id: Optional[str] = Header(None, alias="X-User"),
) -> str:
    """
    Die Kennung der angemeldeten Person aus ``X-User``, sonst 401.

    "anonymous" setzt das BFF fuer oeffentliche Endpunkte; es ist keine Kennung.
    """
    if not x_user_id or x_user_id == "anonymous":
        raise HTTPException(status_code=401, detail="Authentication required")
    return x_user_id


# Antworttext, an dem das Frontend erkennt, dass die Art.-9-Einwilligung fehlt
# (auth.interceptor.ts), und dann auf /einwilligung fuehrt.
ART9_EINWILLIGUNG_FEHLT = "art9_einwilligung_fehlt"


# Antworttext, an dem das Frontend erkennt, dass die Zustimmung zu den
# Nutzungsbedingungen fehlt (auth.interceptor.ts), und dann auf /einwilligung fuehrt.
NUTZUNGSBEDINGUNGEN_FEHLEN = "nutzungsbedingungen_fehlen"


def require_nutzungsbedingungen(
    x_user: Optional[str] = Header(None, alias="X-User"),
) -> None:
    """
    Sperrt einen Endpunkt fuer angemeldete Personen ohne geltende Zustimmung zu den
    Nutzungsbedingungen (403 ``nutzungsbedingungen_fehlen``). Fuer Endpunkte, die etwas
    fuer andere Sichtbares anlegen oder fremde Inhalte beeinflussen, aber keine
    Art.-9-Daten speichern (Themen zuordnen, Antwortvorschlag an eine Aussage haengen);
    wo die Art.-9-Einwilligung noetig ist, prueft ``require_art9_einwilligung`` beides.
    Die Liste prueft ``tests/unit/api/test_nutzungsbedingungen_api.py`` (NB_NUR, mit
    GESPERRT aus test_art9_einwilligung_api.py). Ohne Anmeldung laesst sie durch; ob jemand angemeldet sein muss,
    entscheidet der Endpunkt (am BFF sind beide nur angemeldet erreichbar).
    """
    if not angemeldet(x_user):
        return
    _nutzungsbedingungen_pruefen(x_user)


def _nutzungsbedingungen_pruefen(x_user: str) -> None:
    """403, wenn die angemeldete Person den Nutzungsbedingungen nicht zugestimmt hat."""
    try:
        zugestimmt = (
            nutzungsbedingungen_service.get_nutzungsbedingungen_service().zugestimmt(
                x_user
            )
        )
    except Exception as e:
        logger.error(
            f"Zustimmung zu den Nutzungsbedingungen nicht lesbar: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if not zugestimmt:
        raise HTTPException(status_code=403, detail=NUTZUNGSBEDINGUNGEN_FEHLEN)


def require_art9_einwilligung(
    x_user: Optional[str] = Header(None, alias="X-User"),
) -> None:
    """
    Sperrt einen Endpunkt fuer angemeldete Personen ohne geltende Zustimmung zu den
    Nutzungsbedingungen (403 ``nutzungsbedingungen_fehlen``) oder ohne geltende
    Art.-9-Einwilligung (#489, 403 ``art9_einwilligung_fehlt``), in dieser
    Reihenfolge. Beides in einer Pruefung, damit jeder gesperrte Endpunkt, auch einer,
    der sie selbst aufruft (Ausformulieren in api/v1/einwurf.py), beides verlangt. Ob
    jemand angemeldet sein muss, entscheidet der Endpunkt selbst; ohne Anmeldung laesst
    diese Pruefung durch.

    Synchron, damit FastAPI sie im Threadpool ausfuehrt: Sie fragt die Datenbank.
    """
    if not angemeldet(x_user):
        return
    _nutzungsbedingungen_pruefen(x_user)
    try:
        eingewilligt = (
            art9_einwilligung_service.get_art9_einwilligung_service().eingewilligt(
                x_user
            )
        )
    except Exception as e:
        logger.error(
            f"Art.-9-Einwilligung nicht lesbar: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if not eingewilligt:
        raise HTTPException(status_code=403, detail=ART9_EINWILLIGUNG_FEHLT)


def require_redaktion(
    x_user_id: Optional[str] = Header(None, alias="X-User"),
    x_is_admin: Optional[str] = Header(None, alias="X-Is-Admin"),
    x_is_redaktion: Optional[str] = Header(None, alias="X-Is-Redaktion"),
) -> str:
    """
    Die Rolle "Redaktion" (GLOSSARY.md): Inhalte freigeben. Admins duerfen auch. Beide
    Header setzt allein das BFF (BFF/Proxy/IdentityHeaderTransform.cs).
    """
    person = require_user(x_user_id)
    if not (ist_admin_kopf(x_is_admin) or ist_admin_kopf(x_is_redaktion)):
        raise HTTPException(status_code=403, detail="Redaktion privileges required")
    return person


def require_admin(
    x_user_id: Optional[str] = Header(None, alias="X-User"),
    x_is_admin: Optional[str] = Header(None, alias="X-Is-Admin"),
) -> str:
    """
    Require admin authentication dependency.
    Raises HTTPException if user is not authenticated or not admin.
    Returns the user ID if admin.
    """
    require_user(x_user_id)

    if not ist_admin_kopf(x_is_admin):
        raise HTTPException(status_code=403, detail="Admin privileges required")

    return x_user_id
