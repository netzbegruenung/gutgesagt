import asyncio
from dataclasses import replace
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Depends, Query, Request
from typing import FrozenSet, List, Optional

from core.config import settings
from core.logging import get_logger

# Search scoring constants live in the orchestrator (single source of truth);
# re-exported here for backwards compatibility / external references.
from services.search.search_orchestrator import (
    SearchOrchestrator,
    ContentTypeSearchSpec,
    MINIMUM_SCORE_THRESHOLD,
    DIRECT_MATCH_PENALTY,
    STATEMENT_WEIGHT,
    RELEVANCE_WEIGHT,
)

from auth.authorization import require_auth
from dependencies import (
    get_aufrufer,
    get_aussage_themen_service,
    get_commentary_service,
    get_generic_text_service,
    get_image_service,
    get_post_service,
    get_statement_service,
    get_reference_service,
    get_suchen_ohne_treffer_service,
    get_themen_aussagen_service,
    get_voting_service,
)
from services.usage_tracking_service import get_usage_service
from services.anzeigename_service import angemeldet
from services.blockieren_service import blockierte_kennungen
from services.beitrag_fuer_aufrufer import Aufrufer
from services.guete_service import guete_ergaenzen
from services.voting_service import VotingService
from services.aussage_themen_service import AussageThemenService
from services.themen_aussagen_service import (
    ALLE_HOECHSTENS,
    IM_KASTEN,
    ThemenAussagenService,
)
from domain.themen import NACH_SCHLUESSEL, Thema
from domain.themen_abgleich import passende_themen as themen_zur_eingabe
from services.search_tracking_service import (
    get_search_tracking_service,
    tagespseudonym,
)
from services.suchen_ohne_treffer_service import (
    NULL_TREFFER_ANZAHL,
    SuchenOhneTrefferService,
)
from services.schalter_service import notaus_wirksam
from services.embeddings.qdrant_embeddings_manager import (
    einbettungen_geteilt,
    einbettungen_teilen,
)
from services.search.search_query_statement import (
    SearchQueryStatementRecorder,
    get_search_query_statement_recorder,
)
from utils.besucher_pseudonym import besucher_merkmal
from utils.client_identity import derive_client_key
from services.polarity_filter_service import (
    PolarityFilterResult,
    get_polarity_filter_service,
)
from services.search.bezug import get_aussage_bezug
from services.search.inhaltstor import inhaltstor_fuer
from services.search.polaritaet_nli import get_nli_polaritaet
from services.keyword_overlap_service import get_keyword_overlap_service
from dtos.search import (
    AussageDesThemasDto,
    AussagenDesThemasResponse,
    PassendesThemaDto,
    CommentarySearchResult,
    GenericTextSearchResult,
    ImageSearchResult,
    PostSearchResult,
    SearchByTextRequest,
    SearchResponse,
)
from domain.models.commentary import fuer_eigene_leute
from domain.models.content_type import ContentType
from domain.models.statement import StatementSearchResult
from services.content.commentary_service import CommentaryService
from services.content.statement_service import StatementService
from repositories.implementations.qdrant.statement_repository import (
    ist_unbeantwortete_suchanfrage,
)
from services.content.generic_text_service import GenericTextService
from services.content.reference_service import ReferenceService
from core.fehler import INTERNER_FEHLER
from repositories.varianten_repository import (
    VariantenRepository,
    get_varianten_repository,
)

logger = get_logger(__name__)

router = APIRouter()


async def aussagetreffer_finden(statement_service: StatementService, query_text: str):
    """
    Die Aussagen mit Antworten, die zur Suchanfrage passen, gewichtet mit
    Polaritaetsstrafe (Wortlisten oder NLI-Modell, #574) und Schlagwort-Ueberlappung.
    Aussagen ohne Bezug (services/search/bezug.py) stehen am Ende mit Score 0 und einem
    Eintrag antworten_ausschliessen/antworten_direkt_ab in den Metadaten: So haelt der
    Orchestrator ihre Antworten vom direkten Weg fern. Ueber die Aussage selbst fallen
    sie nur weg, weil der kombinierte Score (hoechstens 0,3) unter jeder Schwelle liegt.
    Liefert die Treffer und die Polaritaets-Metadaten je Aussage. Eigene Funktion, damit das Suchtestset
    (tests/regression/suche_messen.py) genau so sucht und gewichtet wie die Suche.
    """
    # Query most similar statements that do contain replysuggestions from the statement index
    statement_index_results: List[StatementSearchResult] = (
        await statement_service.search_statements(
            query_text,
            settings.statement_search_limit,
            settings.min_reply_suggestions_for_search,
        )
    )
    logger.debug(f"📊 Statement search results: {len(statement_index_results)} items")
    for aussage in statement_index_results:
        aussage.aehnlichkeit = aussage.score

    # Aussagen ohne inhaltlichen Bezug zur Suchanfrage (services/search/bezug.py),
    # an der Aehnlichkeit der Einbettung vor Polaritaet und Schlagwoertern gemessen.
    positionen_ohne_bezug = await get_aussage_bezug().ohne_bezug(
        query_text, statement_index_results, lambda r: r.text, lambda r: r.score
    )
    ohne_bezug = [
        r for i, r in enumerate(statement_index_results) if i in positionen_ohne_bezug
    ]
    statement_index_results = [
        r
        for i, r in enumerate(statement_index_results)
        if i not in positionen_ohne_bezug
    ]

    polarity_filter = get_polarity_filter_service(
        enable_filtering=settings.enable_polarity_filtering
    )
    # Wortlisten oder das NLI-Modell, je nach suche_polaritaet_nli (#574).
    statement_index_results, polarity_metadata = await get_nli_polaritaet().gewichten(
        polarity_filter,
        query_text,
        statement_index_results,
        lambda r: r.text,
    )
    logger.debug(
        f"📊 After polarity filtering: {len(statement_index_results)} statement results"
    )

    keyword_overlap_service = get_keyword_overlap_service(
        enable_boosting=settings.enable_keyword_overlap_boost,
        boost_strength=settings.keyword_overlap_boost_strength,
    )
    statement_index_results, _keyword_metadata = (
        keyword_overlap_service.analyze_and_boost_results(
            query_text=query_text,
            results=statement_index_results,
            get_text_fn=lambda r: r.text,
        )
    )
    logger.debug(
        f"📊 After keyword overlap boosting: {len(statement_index_results)} statement results"
    )
    # Ohne Bezug: Score 0, und ihre Antworten kommen ueber den direkten Weg nur mit
    # eigener Aehnlichkeit ab suche_bezug_direkt_ab. Sonst stand eine Antwort auf die
    # fremde Aussage dort als beste Antwort ("Open Source ist unsicher!": ein kurzer
    # Kommentar zur Migranten-Aussage, eigene Aehnlichkeit 0,83 ueber der Schwelle 0,82).
    for aussage in ohne_bezug:
        polarity_metadata[aussage.id] = PolarityFilterResult(
            original_score=aussage.score,
            adjusted_score=0.0,
            polarity_penalty_applied=0.0,
            polarity_mismatch_detected=False,
            query_polarity="bezug",
            result_polarity="ohne_bezug",
            explanation="kein Bezug zur Suchanfrage",
            antworten_ausschliessen=True,
            antworten_direkt_ab=settings.suche_bezug_direkt_ab,
        )
        aussage.score = 0.0
    return statement_index_results + ohne_bezug, polarity_metadata


async def treffer_sammeln(
    orchestrator: SearchOrchestrator,
    query_text: str,
    limit: int,
    statement_index_results: List[StatementSearchResult],
    polarity_metadata: dict,
) -> None:
    """
    Phase 1 (Antworten ueber die Aussagen), Phase 2 (direkte Treffer), Phase 3
    (sortieren und kuerzen). Danach haelt der Orchestrator, was die Suche zeigt; die
    Anreicherung folgt im Endpunkt. Auch vom Suchtestset genutzt.
    """
    await orchestrator.collect_statement_based(
        statement_index_results, limit, polarity_metadata, query_text=query_text
    )
    await orchestrator.collect_direct(query_text, limit)
    orchestrator.sort_and_truncate(limit)


def echte_treffer_zaehlen(*trefferlisten: List, direkt_ab: float) -> int:
    """
    Wie viele Treffer als echte Treffer gelten: jeder ueber eine Aussage (Phase 1, mit
    statement_id) und jeder direkte (Phase 2, Suchtext gegen Beitrag) mit Rohscore ab
    ``direkt_ab``. Der Rohscore ist der angezeigte Score ohne DIRECT_MATCH_PENALTY. Null
    heisst Naechstbeste bzw. keine Treffer: Die Suche zaehlt als Suche ohne Treffer.
    """
    # Toleranz fuer die Rueckrechnung (0,84 * 0,7 / 0,7 ist nicht genau 0,84)
    ab = direkt_ab * DIRECT_MATCH_PENALTY - 1e-9
    return sum(
        1
        for treffer in trefferlisten
        for eintrag in treffer
        if eintrag.statement_id is not None or eintrag.score >= ab
    )


async def treffer_zaehlen(query_text: str, limit: int = 10) -> int:
    """
    Wie viele Beitraege die Suche zu ``query_text`` zeigte, ohne Spuren: keine Aussage
    anlegen, kein Suchereignis, kein Zaehler "Suchen ohne Treffer". Fuer den Saal-Spruch
    (api/v1/saal_spruch.py): Hat er keine Antwort, fuehrte "Antworten ansehen" auf
    "noch nichts drin". Dieselbe Pipeline wie searchByText, ohne die Anreicherung.
    """
    statement_service = get_statement_service()
    with einbettungen_teilen():
        statement_index_results, polarity_metadata = await aussagetreffer_finden(
            statement_service, query_text
        )
        orchestrator = SearchOrchestrator(
            suchspezifikationen(
                get_commentary_service(),
                get_generic_text_service(),
                get_post_service(),
                get_image_service(),
            ),
            reference_service=get_reference_service(),
            usage_service=get_usage_service(),
            voting_service=get_voting_service(),
            inhaltstor=inhaltstor_fuer(statement_service),
        )
        await treffer_sammeln(
            orchestrator, query_text, limit, statement_index_results, polarity_metadata
        )
    return len(orchestrator.inhalte())


async def antworten_ohne_spuren(
    query_text: str, limit: int = 3, blockiert: FrozenSet[str] = frozenset()
) -> List:
    """
    Die Beitraege, die die Suche zu ``query_text`` zeigte, ohne Spuren wie
    ``treffer_zaehlen``: keine Aussage, kein Suchereignis, kein Zaehler "Suchen ohne
    Treffer". Fuer Uebertoenen an einem Braunbrocken (api/v1/einwurf.py): Sein Text darf
    nie als Suchanfrage in Statistik oder Vormoderation landen. Nur Kommentare und
    Hintergrundinfos mit Text (zum Kopieren), hoechstens ``limit``, in der Reihenfolge
    der Suche; Beitraege blockierter Personen fallen weg.
    """
    statement_service = get_statement_service()
    with einbettungen_teilen():
        statement_index_results, polarity_metadata = await aussagetreffer_finden(
            statement_service, query_text
        )
        orchestrator = SearchOrchestrator(
            suchspezifikationen(
                get_commentary_service(),
                get_generic_text_service(),
                get_post_service(),
                None,
            ),
            reference_service=get_reference_service(),
            usage_service=get_usage_service(),
            voting_service=get_voting_service(),
            inhaltstor=inhaltstor_fuer(statement_service),
        )
        await treffer_sammeln(
            orchestrator,
            query_text,
            max(limit * 3, 10),
            statement_index_results,
            polarity_metadata,
        )
        orchestrator.ohne_personen(blockiert)
    kopierbar = (ContentType.COMMENTARY, ContentType.GENERIC_TEXT)
    return [
        inhalt
        for inhalt in orchestrator.inhalte()
        if inhalt.content_type in kopierbar and inhalt.text
    ][:limit]


def suchspezifikationen(
    commentary_service, generictext_service, post_service, image_service
) -> List[ContentTypeSearchSpec]:
    """Die Beitragstypen, die die Suche durchsucht, in dieser Reihenfolge."""
    return [
        ContentTypeSearchSpec(
            content_type=ContentType.COMMENTARY,
            service=commentary_service,
            result_cls=CommentarySearchResult,
            result_field="commentary_result",
            # Je Aussage die Kommentare fuer die Kommentarspalte vor denen fuer
            # die eigenen Leute (#357, entschieden in #456: Variante B).
            nachrangig=fuer_eigene_leute,
        ),
        ContentTypeSearchSpec(
            content_type=ContentType.GENERIC_TEXT,
            service=generictext_service,
            result_cls=GenericTextSearchResult,
            result_field="generictext_result",
        ),
        ContentTypeSearchSpec(
            content_type=ContentType.POST,
            service=post_service,
            result_cls=PostSearchResult,
            result_field="post_result",
        ),
        *(
            [
                ContentTypeSearchSpec(
                    content_type=ContentType.IMAGE,
                    service=image_service,
                    result_cls=ImageSearchResult,
                    result_field="image_result",
                )
            ]
            if image_service is not None
            else []
        ),
    ]


async def _aussage_fuer_aufrufer(
    aufrufer: Aufrufer,
    statement_service: StatementService,
    suchen_ohne_treffer: SuchenOhneTrefferService,
    neu: bool,
    statement_id,
    statement_text: str,
    query_text: str,
):
    """
    ID und Text der Aussage zur Suchanfrage, wie die Antwort sie nennt (Vormoderation,
    13.11.2026). Ist sie eine unbeantwortete Suchanfrage, die Nicht-Admins nicht sehen
    (unter der Schwelle oder nicht freigegeben), gibt es weder ihre ID noch ihren
    Wortlaut, sondern den eigenen Suchtext ohne ID: Das Formular braucht keine ID
    (es nimmt den Text), und "Nicht dabei?" schlaegt solche Aussagen ohnehin nicht
    vor. Das gilt auch fuer Admins: Eine Antwort an eine verborgene Suchanfrage
    haengt das Backend nicht an (SuchanfrageNichtFreigegeben); Admins sehen sie in
    der Moderation. Eben aus dieser Suche angelegt heisst ungeprueft. Laesst sich
    das nicht pruefen, wird verborgen.
    """
    if statement_id is None:
        return statement_id, statement_text
    if not neu:
        try:
            aussage = await statement_service.get(statement_id)
            if not ist_unbeantwortete_suchanfrage(aussage):
                return statement_id, statement_text
            if statement_id in await suchen_ohne_treffer.sichtbar_fuer_alle():
                return statement_id, statement_text
        except Exception as e:
            logger.warning(
                f"Could not check search query statement: {type(e).__name__}"
            )
    return None, query_text


async def _passendes_thema(
    service: ThemenAussagenService,
    thema: Thema,
    hoechstens: int,
    nur_kommentare: bool = False,
) -> PassendesThemaDto:
    aussagen, anzahl = (
        await service.mit_kommentar(thema.schluessel)
        if nur_kommentare
        else await service.meistgenutzte(thema.schluessel, hoechstens)
    )
    return PassendesThemaDto(
        schluessel=thema.schluessel,
        name=thema.name,
        motiv=thema.motiv,
        aussagen=[
            AussageDesThemasDto(
                statement_id=a.statement_id, text=a.text, antworten=a.antworten
            )
            for a in aussagen
        ],
        anzahl_aussagen=anzahl,
    )


async def themen_zum_suchtext(
    service: ThemenAussagenService, query_text: str
) -> Optional[List[PassendesThemaDto]]:
    """
    "Alles zum Thema" (#754): die Themen, zu denen eine kurze Eingabe passt
    (domain/themen_abgleich.py), je mit ihren meistgenutzten Aussagen. Ein Thema
    ohne Aussage mit Antwort faellt weg; der Kasten zeigte sonst nur eine Ueberschrift.
    None, wenn nichts passt oder das Nachschlagen scheitert: Die Suche bleibt dann,
    wie sie ist. Laeuft nach den Treffern und aendert sie nicht.
    """
    themen = themen_zur_eingabe(query_text)
    if not themen:
        return None
    try:
        passend = await asyncio.gather(
            *(_passendes_thema(service, t, IM_KASTEN) for t in themen)
        )
    except Exception as e:
        # Nur der Fehlertyp, nie der Suchtext (#239, #275).
        logger.warning(f"Failed to look up Themen for search: {type(e).__name__}")
        return None
    return [t for t in passend if t.aussagen] or None


# Searches for content in various indexes using similarity search
# later to probably be split up in specific seach operations
# returns analysis of input content (=identified statement), topics (TBD), commentaries & generictext snippets
@router.post("/searchByText", response_model=SearchResponse)
# Die Suchanfrage wird hier mehrfach gebraucht: Dublettenpruefung und Speichern der
# Aussage, Aussagensuche, Direktsuche. Eingebettet wird sie nur einmal (#304).
@einbettungen_geteilt
async def search_by_text(
    request: SearchByTextRequest,
    http_request: Request,
    statement_service: StatementService = Depends(get_statement_service),
    commentary_service: CommentaryService = Depends(get_commentary_service),
    generictext_service: GenericTextService = Depends(get_generic_text_service),
    post_service=Depends(get_post_service),
    image_service=Depends(get_image_service),
    reference_service: ReferenceService = Depends(get_reference_service),
    voting_service: VotingService = Depends(get_voting_service),
    recorder: SearchQueryStatementRecorder = Depends(
        get_search_query_statement_recorder
    ),
    suchen_ohne_treffer: SuchenOhneTrefferService = Depends(
        get_suchen_ohne_treffer_service
    ),
    aufrufer: Aufrufer = Depends(get_aufrufer),
    themen_service: AussageThemenService = Depends(get_aussage_themen_service),
    varianten: VariantenRepository = Depends(get_varianten_repository),
    themen_aussagen: ThemenAussagenService = Depends(get_themen_aussagen_service),
) -> SearchResponse:
    try:
        # Keine Logzeile je Suche: Der Suchtext ist der sensibelste Einzelwert der
        # Plattform, und schon die Uhrzeit der Zeile passte, je Tag durchgezaehlt, zum
        # Anlagezeitpunkt der Aussage aus derselben Suche (#239, #275).

        # Handle both authenticated and anonymous users
        if aufrufer.kennung:
            validated_user = require_auth(aufrufer.kennung, operation="read")
            # Ohne Kennung: zusammen mit der Zeile darueber waere sonst genau die
            # Verknuepfung "wer hat wonach gesucht" im Log, die hier vermieden wird.
            logger.debug("👤 Authorized user search")
        else:
            validated_user = "anonymous"
            logger.debug("👤 Anonymous user search")
        # Ab hier gilt die gepruefte Kennung, fuer Stimmen wie fuer Anzeigenamen.
        aufrufer = replace(aufrufer, kennung=validated_user)

        # Check that request is valid
        if request.query_text is None or request.query_text == "":
            raise HTTPException(status_code=400, detail="query_text cannot be empty")
        if request.limit is None or request.limit < 1 or request.limit > 20:
            raise HTTPException(
                status_code=400,
                detail="limit must be a positive integer between 1 and 20",
            )

        statement_was_new = False
        statement_id = None
        statement_text = request.query_text

        # Die Suchanfrage wird als Aussage aufgenommen (SEARCH_QUERY, Systemautor)
        # - nur hier, das Frontend legt nichts mehr an. Rate-Limit und Sperre je
        # Text: services/search/search_query_statement.py.
        try:
            statement_was_new, statement_id, statement_text = await recorder.anlegen(
                statement_service,
                request.query_text,
                derive_client_key(http_request),
            )
        except Exception as e:
            logger.warning(
                f"Failed to auto-create statement during search: {type(e).__name__}"
            )
            # Continue with search even if auto-creation fails

        statement_index_results, polarity_metadata = await aussagetreffer_finden(
            statement_service, request.query_text
        )

        # Run the type-agnostic search pipeline over the registered content types.
        specs = suchspezifikationen(
            commentary_service, generictext_service, post_service, image_service
        )
        orchestrator = SearchOrchestrator(
            specs,
            reference_service=reference_service,
            usage_service=get_usage_service(),
            voting_service=voting_service,
            inhaltstor=inhaltstor_fuer(statement_service),
        )

        await treffer_sammeln(
            orchestrator,
            request.query_text,
            request.limit,
            statement_index_results,
            polarity_metadata,
        )

        # Then enrich with usage counts and (if any) user votes.
        orchestrator.enrich_with_usage()
        if validated_user and validated_user != "anonymous":
            orchestrator.apply_user_votes(validated_user)
        # Zaehlen vor dem Blockieren (Zweckbindung, LOESCHKONZEPT): Suchereignis,
        # "Suchen ohne Treffer" und "schon N-mal gesucht" sehen alle Treffer, sonst
        # flossen Blockierungen in Kennzahlen und in die Zahl, die andere sehen.
        alle_listen = [
            orchestrator.results_for(typ)
            for typ in (
                ContentType.COMMENTARY,
                ContentType.GENERIC_TEXT,
                ContentType.POST,
                ContentType.IMAGE,
            )
        ]
        alle_treffer = sum(len(liste) for liste in alle_listen)
        alle_echten = echte_treffer_zaehlen(
            *alle_listen, direkt_ab=settings.suche_naechstbeste_direkt_ab
        )
        # Vor fuer_aufrufer: Die Guete laesst die Stimme des Autors aus (#427).
        # Blockieren (Schalter blockieren): Beitraege blockierter Personen fallen weg,
        # nur fuer die Antwort an den Aufrufer
        orchestrator.ohne_personen(blockierte_kennungen(aufrufer))
        await guete_ergaenzen(orchestrator.inhalte())
        orchestrator.fuer_aufrufer(aufrufer)
        orchestrator.varianten_ergaenzen(varianten)
        try:
            orchestrator.themen_ergaenzen(themen_service)
        except Exception as e:
            # Ohne Themen bleibt die Suche nutzbar; nur der Filter fehlt dann. None
            # statt leer, damit die Seite kein Zuordnen anbietet (es ersetzte die
            # vorhandenen Themen).
            logger.warning(
                f"Failed to add Themen to search results: {type(e).__name__}"
            )
            orchestrator.themen_unbekannt()

        commentary_search_results = orchestrator.results_for(ContentType.COMMENTARY)
        generictext_search_results = orchestrator.results_for(ContentType.GENERIC_TEXT)
        post_search_results = orchestrator.results_for(ContentType.POST)
        image_search_results = orchestrator.results_for(ContentType.IMAGE)

        logger.debug(
            f"🎯 Final results: {len(commentary_search_results)} commentaries, "
            f"{len(generictext_search_results)} generictexts"
        )

        antwort_id, antwort_text = await _aussage_fuer_aufrufer(
            aufrufer,
            statement_service,
            suchen_ohne_treffer,
            statement_was_new,
            statement_id,
            statement_text,
            request.query_text,
        )
        response = SearchResponse(
            # Verriete Nicht-Admins, ob schon jemand fast gleich gesucht hat
            # (Vormoderation, P6); das Frontend liest es nicht.
            query_was_newly_added_as_statement=(
                statement_was_new if aufrufer.ist_admin else False
            ),
            statement_id=str(antwort_id) if antwort_id is not None else None,
            statement_text=antwort_text,
            commentary_search_results_count=len(commentary_search_results),
            commentary_search_results=commentary_search_results,
            generictext_search_results_count=len(generictext_search_results),
            generictext_search_results=generictext_search_results,
            post_search_results_count=len(post_search_results),
            post_search_results=post_search_results,
            image_search_results_count=len(image_search_results),
            image_search_results=image_search_results,
            passende_themen=await themen_zum_suchtext(
                themen_aussagen, request.query_text
            ),
        )

        total_results = (
            len(commentary_search_results)
            + len(generictext_search_results)
            + len(post_search_results)
            + len(image_search_results)
        )
        # Echte Treffer: ueber eine Aussage oder direkt mit hohem Rohscore. Gibt es
        # Treffer, aber keinen echten, zeigt die Seite die naechstbesten (GLOSSARY).
        # Diese beiden Zahlen gelten nur fuer die Antwort (ohne Blockierte); Kennzahlen
        # zaehlen alle_treffer und alle_echten von oben.
        echte_treffer = echte_treffer_zaehlen(
            commentary_search_results,
            generictext_search_results,
            post_search_results,
            image_search_results,
            direkt_ab=settings.suche_naechstbeste_direkt_ab,
        )
        response.naechstbeste = total_results > 0 and echte_treffer == 0

        # Suchereignis und "Suchen ohne Treffer" bilden das Tagespseudonym aus
        # derselben Kennung und demselben Zeitpunkt: So ist es fuer beide dasselbe,
        # und Pseudonym und Tag gehoeren zusammen, auch kurz vor Mitternacht.
        # Besucher erkennt der Server an ihrem Anschluss, nicht an einer
        # Sitzungskennung aus dem Browser (#446) und nicht am User-Agent (#495);
        # Angemeldete an ihrer Kennung allein.
        user_id = validated_user if angemeldet(validated_user) else None
        jetzt = datetime.now(timezone.utc)
        merkmal = None if user_id else besucher_merkmal(http_request)

        # Track search event for metrics (fire-and-forget, don't block response)
        try:
            search_tracking_service = get_search_tracking_service()

            # Neither the query text nor the client IP is handed on: the search
            # text was stored in full without ever being read back, and the IP
            # hash was written but never evaluated. The user id or the
            # Besuchermerkmal is turned into a daily pseudonym inside the
            # tracking service.
            search_tracking_service.track_search(
                results_count=alle_treffer,
                besucher_merkmal=merkmal,
                user_id=user_id,
                moment=jetzt,
            )
        except Exception as e:
            # Don't fail the search if tracking fails
            logger.warning(f"Failed to track search event: {type(e).__name__}")

        # Kennzahl "Suchen ohne Treffer": gezaehlt an der Aussage zur Suchanfrage,
        # getrennt vom Suchereignis. Das Tagespseudonym dient nur dazu, Personen zu
        # unterscheiden, gespeichert wird es dort nicht. Als ohne Treffer zaehlt eine
        # Suche ohne echten Treffer: auch, wenn nur schwache direkte Treffer kamen und
        # die Seite die naechstbesten zeigt (GLOSSARY "Naechstbeste").
        gezaehlt = False
        try:
            suchen_ohne_treffer.erfassen(
                statement_id,
                alle_echten,
                tagespseudonym(user_id=user_id, besucher_merkmal=merkmal, moment=jetzt),
                heute=jetzt.date(),
            )
            gezaehlt = True
        except Exception as e:
            # Nur der Fehlertyp: SQLAlchemy-Fehler tragen die Parameter, und
            # statement_id neben dem Zeitstempel der Logzeile waere genau der
            # Zeitpunkt, den die Tabelle nicht speichert.
            logger.warning(f"Failed to count search without hits: {type(e).__name__}")

        # "Danach wurde schon N-mal gesucht" (#362): nur mit dem Schalter
        # null_treffer_anzahl, nur nach einer Suche ohne echten Treffer (ganz ohne
        # Treffer oder Naechstbeste, DSE "nichts Passendes", #898), die gezaehlt wurde,
        # nur die Zahl und erst ab drei (Jura vorlaeufig 26.11.). Nur zu einer Aussage, die
        # der Aufrufer sehen darf (antwort_id, Vormoderation P6): Zu einer verborgenen
        # oder abgelehnten Suchanfrage verriete die Zahl, dass gerade jemand fast
        # dasselbe gesucht hat. Eben angelegt heisst ohnehin einmal. Scheitert das
        # Lesen, fehlt nur der Hinweis.
        if (
            alle_echten == 0
            and gezaehlt
            and antwort_id is not None
            and not statement_was_new
            and notaus_wirksam(NULL_TREFFER_ANZAHL)
        ):
            try:
                response.schon_gesucht_anzahl = await suchen_ohne_treffer.schon_gesucht(
                    statement_id, heute=jetzt.date()
                )
            except Exception as e:
                logger.warning(
                    f"Failed to read searches without hits: {type(e).__name__}"
                )

        return response

    except HTTPException:
        # Intentional client errors (e.g. invalid limit) must surface with their own
        # status code, not be re-wrapped as a 500 by the catch-all below.
        raise
    except Exception as e:
        logger.error(f"❌ Error in searchByText: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


# "Alle Aussagen zum Thema" (#754): die Aussagen eines Themas mit Antwort,
# meistgenutzte zuerst, fuer den Kasten "Alles zum Thema" auf der Ergebnisseite. Unter
# /search, damit es wie die Suche auch fuer Besucher offen ist (BFF EndpointPolicy).
@router.get("/thema/{schluessel}", response_model=AussagenDesThemasResponse)
async def aussagen_des_themas(
    schluessel: str,
    nur_kommentare: bool = Query(
        default=False,
        description="Nur Kommentare als Antwort zaehlen (Themenseite)",
    ),
    themen_aussagen: ThemenAussagenService = Depends(get_themen_aussagen_service),
) -> AussagenDesThemasResponse:
    thema = NACH_SCHLUESSEL.get(schluessel)
    if thema is None:
        raise HTTPException(status_code=404, detail="Unknown Thema")
    try:
        return AussagenDesThemasResponse(
            thema=await _passendes_thema(
                themen_aussagen, thema, ALLE_HOECHSTENS, nur_kommentare
            )
        )
    except Exception as e:
        logger.error(f"Error in /thema: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
