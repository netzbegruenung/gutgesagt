import asyncio
import uuid
from typing import FrozenSet, Optional

from fastapi import APIRouter, Depends, HTTPException, Header, Query, Request
from pydantic import ValidationError

from middleware.tagesdeckel import nichts_angelegt
from dependencies import (
    require_art9_einwilligung,
    require_nutzungsbedingungen,
    get_aufrufer,
    get_aussage_themen_service,
    get_settings,
    get_statement_service,
    get_suchen_ohne_treffer_service,
    get_themen_vorschlag_service,
    get_unbeantwortete_aussagen_service,
    require_admin,
    require_user,
)
from dtos.statement import (
    AehnlicheAussagenRequest,
    AddReplysuggestionToStatementRequest,
    AddReplysuggestionToStatementResponse,
    AddStatementRequest,
    AddStatementResponse,
    AussageMitThemenDto,
    AussagenMitThemenResponse,
    AussageResponse,
    AussageTreffer,
    AussageVorabRequest,
    AussageVorabResponse,
    GetCategoriesResponse,
    GetStatementsOfCategoryRequest,
    GetStatementsOfCategoryResponse,
    GetStatementsOfTopicRequest,
    GetStatementsOfTopicResponse,
    GetStatementByIdResponse,
    GetTopicsResponse,
    SearchStatementByTextRequest,
    StatementSearchResponse,
    StatementGetAllResponse,
    ThemaDto,
    ThemaZahlDto,
    ThemenResponse,
    ThemenStimmeDto,
    ThemenStimmenGeloescht,
    ThemenStimmenLoeschenRequest,
    ThemenStimmeResponse,
    ThemenDatenschutzResponse,
    ThemenTestsetResponse,
    ThemenVorschlagRequest,
    ThemenVorschlagResponse,
    ThemenZuordnenRequest,
    ThemenZuordnenResponse,
    ThemenZuordnungDto,
    AussageZumSortierenDto,
    SortierrundeResponse,
    SortierrundeZuordnenRequest,
    SortierrundeZuordnenResponse,
    UnbeantworteteAussageDto,
    themen_dtos,
    UnbeantworteteAussagenResponse,
)
from services.beitrag_fuer_aufrufer import AUSSAGE, Aufrufer, als_responses
from services.content.statement_service import (
    AussageNichtGefunden,
    StatementService,
    SuchanfrageNichtFreigegeben,
)
from core.logging import get_logger, log_pseudonym
from domain.models.statement import Statement
from repositories.implementations.qdrant.qdrant_repository_factory import (
    QdrantRepositoryFactory,
)
from repositories.implementations.qdrant.statement_repository import (
    ist_unbeantwortete_suchanfrage,
)
from domain.models.content_status import NEW_CONTENT_STATUS
from services.suchen_ohne_treffer_service import SuchenOhneTrefferService
from services.unbeantwortete_aussagen_service import UnbeantworteteAussagenService
from repositories import themen_stimmen_repository
from services.aussage_themen_service import AussageThemenService, themen_beim_anlegen
from domain.themen import NACH_SCHLUESSEL, THEMEN, ThemaUngueltig, Zuordnungsart
from core.fehler import INTERNER_FEHLER
from utils.client_identity import derive_client_key
from utils.rate_limiter import (
    aehnliche_aussagen_rate_limiter,
    themen_vorschlag_rate_limiter,
)
from services.themen_vorschlag import ThemenVorschlagService
from services.schalter_service import schalter_wirksam
from core.config import Settings

logger = get_logger(__name__)

router = APIRouter()


async def _ueber_der_schwelle_fuer(
    aufrufer: Aufrufer, suchen_ohne_treffer: SuchenOhneTrefferService
) -> Optional[FrozenSet[uuid.UUID]]:
    """
    Welche Aussagen aus Suchanfragen ohne Antwort der Aufrufer sehen darf (#436):
    Admins alle (None: kein Filter), alle anderen nur die ueber der Schwelle der
    Kennzahl "Suchen ohne Treffer", die ein Admin freigegeben hat (Vormoderation,
    13.11.2026), wie in "Hier fehlt eine Antwort". Eine leere Menge heisst dann: nur
    kuratierte Aussagen, nicht etwa kein Filter.
    """
    if aufrufer.ist_admin:
        return None
    return await suchen_ohne_treffer.sichtbar_fuer_alle()


# Alle Aussagen, seitenweise; was Nicht-Admins sehen: _ueber_der_schwelle_fuer.
@router.get("/getAll", response_model=StatementGetAllResponse)
async def get_all(
    statement_service: StatementService = Depends(get_statement_service),
    suchen_ohne_treffer: SuchenOhneTrefferService = Depends(
        get_suchen_ohne_treffer_service
    ),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    aufrufer: Aufrufer = Depends(get_aufrufer),
) -> StatementGetAllResponse:
    try:
        logger.debug("/getAll was called")

        offset = (page - 1) * page_size
        ueber_der_schwelle = await _ueber_der_schwelle_fuer(
            aufrufer, suchen_ohne_treffer
        )
        if ueber_der_schwelle is None:
            statement_index_results = await statement_service.get_all(
                limit=page_size, offset=offset
            )
            total_records_count = await statement_service.count()
        else:
            statement_index_results = await statement_service.get_all_curated(
                limit=page_size, offset=offset, ueber_der_schwelle=ueber_der_schwelle
            )
            total_records_count = await statement_service.count_curated(
                ueber_der_schwelle=ueber_der_schwelle
            )

        logger.debug(f"/getAll got {len(statement_index_results)} results")

        response = StatementGetAllResponse(
            results_count=len(statement_index_results),
            results=als_responses(
                AussageResponse, statement_index_results, aufrufer, AUSSAGE
            ),
            total_records_count=total_records_count,
        )

        return response
    except Exception as e:
        logger.error(f"Error in /getAll: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


# Eine Aussage per ID - fuer Beitragsformulare, die mit ?aussage=<id> geoeffnet
# werden. Liefert bewusst nur ID und Text, nicht die Antwortvorschlaege. Fuer
# Nicht-Admins dieselbe Auswahl wie getAll (#436): Eine unbeantwortete Suchanfrage
# unter der Schwelle oder ohne Freigabe gibt es fuer sie nicht (404, wie eine
# geloeschte). Das Formular
# faellt dann auf den Text aus ?searchQuery= zurueck (statement.service.ts).
@router.get("/getById", response_model=GetStatementByIdResponse)
async def get_by_id(
    statement_id: uuid.UUID = Query(..., description="ID der Aussage"),
    statement_service: StatementService = Depends(get_statement_service),
    suchen_ohne_treffer: SuchenOhneTrefferService = Depends(
        get_suchen_ohne_treffer_service
    ),
    aufrufer: Aufrufer = Depends(get_aufrufer),
) -> GetStatementByIdResponse:
    try:
        statement = await statement_service.get(statement_id)
    except ValidationError as e:
        # Vor ValueError: Pydantics ValidationError ist eine Unterklasse davon. Ein
        # Datensatz, der sich nicht lesen laesst, ist kaputt, nicht abwesend - das
        # gehoert ins Log und als 500 zum Aufrufer, nicht als 404 unter den Teppich.
        logger.error(
            f"Statement {statement_id} ist nicht lesbar: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Statement not readable")
    except ValueError:
        # Das Repository meldet "nicht gefunden" und "anderer Inhaltstyp unter
        # dieser ID" als ValueError - beides heisst: diese Aussage gibt es nicht.
        raise HTTPException(status_code=404, detail="Statement not found")
    except Exception as e:
        logger.error(f"Error in /getById: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)

    if ist_unbeantwortete_suchanfrage(statement):
        try:
            ueber_der_schwelle = await _ueber_der_schwelle_fuer(
                aufrufer, suchen_ohne_treffer
            )
        except Exception as e:
            logger.error(f"Error in /getById: {type(e).__name__}", exc_info=True)
            raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
        if ueber_der_schwelle is not None and statement.id not in ueber_der_schwelle:
            raise HTTPException(status_code=404, detail="Statement not found")

    return GetStatementByIdResponse(
        statement_id=statement.id, statement_text=statement.text
    )


# "Hier fehlt eine Antwort": unbeantwortete Aussagen fuer Mitwirkende. Nur
# Aussagen, dazu aus der Kennzahl "Suchen ohne Treffer" die Zahl der Personen, nicht
# die der Suchen; eine Aussage aus einer Suchanfrage erst ab der Schwelle der
# Kennzahl und nach Freigabe durch einen Admin, nie die einer einzelnen Person
# (services/unbeantwortete_aussagen_service.py).
@router.get("/unbeantwortet", response_model=UnbeantworteteAussagenResponse)
async def unbeantwortet(
    thema: Optional[str] = Query(
        default=None, description="Nur Aussagen mit diesem Thema (Schluessel)"
    ),
    vorschau: bool = Query(
        default=False,
        description="Mit thema: nur die ersten, ohne Zahl der Personen (Themenseite)",
    ),
    user_id: str = Depends(require_user),
    service: UnbeantworteteAussagenService = Depends(
        get_unbeantwortete_aussagen_service
    ),
) -> UnbeantworteteAussagenResponse:
    if thema is not None and thema not in NACH_SCHLUESSEL:
        raise HTTPException(status_code=422, detail="Unknown Thema")
    try:
        aussagen = (
            await service.vorschau(thema)
            if vorschau and thema
            else await service.liste(thema=thema)
        )
    except Exception as e:
        logger.error(f"Error in /unbeantwortet: {type(e).__name__}", exc_info=True)
        raise HTTPException(
            status_code=500, detail="Failed to fetch unanswered statements"
        )
    return UnbeantworteteAussagenResponse(
        aussagen=[
            UnbeantworteteAussageDto(
                statement_id=a.statement_id,
                statement_text=a.text,
                personen_ohne_treffer=a.personen_ohne_treffer,
                themen=themen_dtos(a.themen),
            )
            for a in aussagen
        ]
    )


# Eine Aussage vorab anlegen, fuer ein absehbares Thema, bevor jemand danach sucht.
# Die Person ist Autorin; dieselbe vorhandene Aussage wird nicht doppelt angelegt,
# sondern zurueckgegeben (statement_was_new = false, StatementService.vorab_anlegen).
# Die gewaehlten Themen bekommt die neue Aussage; eine vorhandene nur, wenn sie noch
# keine hat (themen_beim_anlegen). Die Antwort nennt die Themen, die die Aussage
# jetzt hat. Schlaegt das Zuordnen fehl, bleibt die Aussage angelegt und die Antwort
# ohne Themen: Die Aussage gibt es dann, und die Seite sagt das.
@router.post(
    "/vorab",
    response_model=AussageVorabResponse,
    dependencies=[Depends(require_art9_einwilligung)],
)
async def vorab_anlegen(
    request: AussageVorabRequest,
    http_request: Request,
    user_id: str = Depends(require_user),
    statement_service: StatementService = Depends(get_statement_service),
    themen_service: AussageThemenService = Depends(get_aussage_themen_service),
) -> AussageVorabResponse:
    try:
        statement_was_new, statement_id, statement_text = (
            await statement_service.vorab_anlegen(request.text, user_id)
        )
    except Exception as e:
        logger.error(f"Error in /vorab: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to add statement")
    if not statement_was_new:
        # Eine schon bekannte Aussage: nichts angelegt, zaehlt nicht zum Tagesdeckel.
        nichts_angelegt(http_request)
    themen = await themen_beim_anlegen(
        themen_service, statement_id, request.themen, user_id, request.themen_wahl
    )
    return AussageVorabResponse(
        statement_was_new=statement_was_new,
        statement_id=statement_id,
        statement_text=statement_text,
        themen=themen_dtos(themen),
    )


# Die feste Themenliste (domain/themen.json), fuer die Auswahl beim Zuordnen.
@router.get("/themen", response_model=ThemenResponse)
async def themen_liste(settings: Settings = Depends(get_settings)) -> ThemenResponse:
    return ThemenResponse(
        themen=[
            ThemaDto(schluessel=t.schluessel, name=t.name, motiv=t.motiv)
            for t in THEMEN
        ],
        vorschlaege=settings.themen_vorschlaege,
    )


# Themenvorschlaege (#401) zu einem Text, waehrend jemand eine Aussage anlegt oder
# einwirft: nur ein Vorschlag, gespeichert wird nichts, auch nicht der Text. Faellt der
# Vorschlag aus (Modell, Datenbank), ist die Liste leer: Waehlen geht wie vorher.
@router.post(
    "/themen/vorschlaege",
    response_model=ThemenVorschlagResponse,
    dependencies=[Depends(require_art9_einwilligung)],
)
async def themen_vorschlaege(
    request: ThemenVorschlagRequest,
    user_id: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
    vorschlag_service: ThemenVorschlagService = Depends(get_themen_vorschlag_service),
) -> ThemenVorschlagResponse:
    if await themen_vorschlag_rate_limiter.is_rate_limited(user_id):
        raise HTTPException(status_code=429, detail="Too many requests")
    if not settings.themen_vorschlaege:
        return ThemenVorschlagResponse(themen=[])
    try:
        themen = await vorschlag_service.vorschlagen(request.text, request.hoechstens)
    except Exception as e:
        # Nur der Typ, nie der Text.
        logger.warning(f"Themenvorschlag gescheitert: {type(e).__name__}")
        themen = []
    return ThemenVorschlagResponse(themen=themen)


# Die Themen einer Aussage nachsehen, etwa wenn das Beitragsformular eine vorhandene
# Aussage gewaehlt hat oder die Seite "Gespeichert" sie zeigt: Dort laesst sie sich
# zuordnen wie auf der Ergebnisseite. Nur die Themen, kein Text; eine unbekannte
# Aussage hat keine. Schluessel, die nicht mehr in der Liste stehen, fallen weg.
@router.get(
    "/themen/von",
    response_model=ThemenZuordnenResponse,
    response_model_exclude_none=True,
)
async def themen_von(
    statement_id: uuid.UUID = Query(..., description="ID der Aussage"),
    user_id: str = Depends(require_user),
    themen_service: AussageThemenService = Depends(get_aussage_themen_service),
) -> ThemenZuordnenResponse:
    try:
        themen = themen_service.themen_von([statement_id]).get(statement_id, [])
    except Exception as e:
        logger.error(f"Error in /themen/von: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return ThemenZuordnenResponse(statement_id=statement_id, themen=themen_dtos(themen))


SCHALTER_THEMEN = "themen_gemeinsam"
# Ein Client, der den Hinweis zum Speichern nicht gezeigt hat (alter Stand im Browser)
WAHL_FEHLT = "Bitte lade die Seite neu und wähle noch einmal."


def _stimme_dto(stand) -> ThemenStimmeDto:
    return ThemenStimmeDto(
        meine=stand.meine,
        andere=[
            ThemaZahlDto(**t.model_dump(), anzahl=stand.andere[t.schluessel])
            for t in themen_dtos(
                sorted(stand.andere, key=lambda s: -stand.andere[s]),
            )
        ],
        eigene=stand.eigene,
        startkonto=stand.startkonto,
    )


# Fuer die Datenschutzerklaerung, ohne Anmeldung (wie bei blockieren): Der Absatz zu
# den Themenwahlen steht, solange der Schalter an ist oder Wahlen gespeichert sind.
# Kann die Datenbank nicht antworten, gilt "gespeichert".
@router.get("/themen/datenschutz", response_model=ThemenDatenschutzResponse)
async def themen_datenschutz(
    settings: Settings = Depends(get_settings),
) -> ThemenDatenschutzResponse:
    if schalter_wirksam(SCHALTER_THEMEN, settings):
        return ThemenDatenschutzResponse(gespeichert=True)
    try:
        gespeichert = await asyncio.to_thread(
            lambda: themen_stimmen_repository.get_themen_stimmen_repository().gibt_eintraege()
        )
    except Exception as e:
        logger.warning(f"Themen privacy state not read: {type(e).__name__}")
        gespeichert = True
    return ThemenDatenschutzResponse(gespeichert=gespeichert)


# Mit "Themen gemeinsam zuordnen": die eigene Wahl zu einer Aussage, und erst nach ihr
# die Zahlen der anderen. Ohne Schalter 200 mit aktiv false, ohne Abfrage.
@router.get("/themen/stimme", response_model=ThemenStimmeResponse)
async def themen_stimme(
    statement_id: uuid.UUID,
    user_id: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
    themen_service: AussageThemenService = Depends(get_aussage_themen_service),
) -> ThemenStimmeResponse:
    if not schalter_wirksam(SCHALTER_THEMEN, settings):
        return ThemenStimmeResponse(aktiv=False)
    try:
        stand = await themen_service.stimme(statement_id, user_id)
    except AussageNichtGefunden:
        raise HTTPException(status_code=404, detail="Statement not found")
    except Exception as e:
        logger.error(f"Error in /themen/stimme: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return ThemenStimmeResponse(
        aktiv=True, themen=themen_dtos(stand.themen), stimme=_stimme_dto(stand)
    )


# Admin: Die Stimmen eines gesperrten Kontos loeschen und die Themen nachziehen.
# Die Kennung steht im Body, nicht im Pfad: Pfade landen in Zugriffsprotokollen.
@router.delete("/themen/stimmen", response_model=ThemenStimmenGeloescht)
async def themen_stimmen_loeschen(
    request: ThemenStimmenLoeschenRequest,
    admin_id: str = Depends(require_admin),
    themen_service: AussageThemenService = Depends(get_aussage_themen_service),
) -> ThemenStimmenGeloescht:
    try:
        geloescht = await themen_service.konto_entfernen(request.kennung)
    except Exception as e:
        logger.error(f"Themen votes not deleted: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(f"{geloescht} themen votes deleted by {log_pseudonym(admin_id)}")
    return ThemenStimmenGeloescht(geloescht=geloescht)


# Die Themen einer Aussage von Hand setzen: ersetzt die bisherigen, eine leere
# Liste entfernt alle. Jede angemeldete Person darf zuordnen; gespeichert wird
# nicht, wer es war (services/aussage_themen_service.py).
# Die Zuordnung sehen alle (Themenfilter): nur mit Zustimmung zu den Nutzungsbedingungen.
@router.put(
    "/themen/zuordnen",
    response_model=ThemenZuordnenResponse,
    response_model_exclude_none=True,
    dependencies=[Depends(require_nutzungsbedingungen)],
)
async def themen_zuordnen(
    request: ThemenZuordnenRequest,
    user_id: str = Depends(require_user),
    themen_service: AussageThemenService = Depends(get_aussage_themen_service),
    settings: Settings = Depends(get_settings),
    x_is_admin: Optional[str] = Header(None, alias="X-Is-Admin"),
) -> ThemenZuordnenResponse:
    # Mit "Themen gemeinsam zuordnen" setzt nur noch die Redaktion (Admins) allein;
    # fuer alle anderen ist es eine Stimme, nur mit Art.-9-Einwilligung (Jura 23.12.).
    gemeinsam = schalter_wirksam(SCHALTER_THEMEN, settings)
    redaktion = gemeinsam and x_is_admin == "true"
    stimme = None
    if gemeinsam and not redaktion:
        require_art9_einwilligung(user_id)
        if not request.wahl:
            raise HTTPException(status_code=409, detail=WAHL_FEHLT)
    try:
        if gemeinsam and not redaktion:
            stand = await themen_service.abstimmen(
                request.statement_id, user_id, request.themen
            )
            themen, stimme = stand.themen, _stimme_dto(stand)
        elif redaktion:
            themen = await themen_service.zuordnen(
                request.statement_id, request.themen, Zuordnungsart.REDAKTION
            )
        else:
            themen = await themen_service.zuordnen(request.statement_id, request.themen)
    except ThemaUngueltig as e:
        raise HTTPException(status_code=422, detail=e.antworttext)
    except AussageNichtGefunden:
        raise HTTPException(status_code=404, detail="Statement not found")
    except Exception as e:
        logger.error(f"Error in /themen/zuordnen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to assign Themen")
    return ThemenZuordnenResponse(
        statement_id=request.statement_id, themen=themen_dtos(themen), stimme=stimme
    )


# Admin: alle Aussagen ohne die unbeantworteten Suchanfragen, mit ihren Themen,
# zum nachtraeglichen Zuordnen; die ohne Thema zuerst.
@router.get("/themen/aussagen", response_model=AussagenMitThemenResponse)
async def themen_aussagen(
    admin_id: str = Depends(require_admin),
    themen_service: AussageThemenService = Depends(get_aussage_themen_service),
) -> AussagenMitThemenResponse:
    try:
        aussagen = await themen_service.aussagen_zum_zuordnen()
    except Exception as e:
        logger.error(f"Error in /themen/aussagen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to fetch statements")
    return AussagenMitThemenResponse(
        aussagen=[
            AussageMitThemenDto(
                statement_id=a.statement_id,
                statement_text=a.text,
                themen=themen_dtos(a.themen),
                im_testset=a.im_testset,
                antworten=a.antworten,
                vorgeschlagen=a.vorgeschlagen,
            )
            for a in aussagen
        ]
    )


# Themen-Runde (Schalter sortierrunde): Aussagen ohne Thema fuer
# Angemeldete, die mit den meisten Antworten zuerst, ohne die eigenen. Die Seite fragt
# selbst danach: ohne Schalter 200 mit aktiv false und ohne Abfrage, kein 404
# (Gateway-fail2ban, docs/ARCHITECTURE.md). Liest nur; vermerkt wird nichts.
@router.get("/themen/sortierrunde", response_model=SortierrundeResponse)
async def sortierrunde(
    ab: int = Query(
        default=0,
        ge=0,
        le=10000,
        description="Wie viele Aussagen die Seite schon uebersprungen hat (nur die Zahl)",
    ),
    user_id: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
    themen_service: AussageThemenService = Depends(get_aussage_themen_service),
) -> SortierrundeResponse:
    if not schalter_wirksam("sortierrunde", settings):
        return SortierrundeResponse(aktiv=False)
    try:
        aussagen, weitere = await themen_service.zum_sortieren(user_id, ab=ab)
    except Exception as e:
        logger.error(
            f"Error in /themen/sortierrunde: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return SortierrundeResponse(
        aussagen=[
            AussageZumSortierenDto(
                statement_id=a.statement_id,
                statement_text=a.text,
                antworten=a.antworten,
            )
            for a in aussagen
        ],
        weitere=weitere,
    )


def _sortierrunde_an(settings: Settings = Depends(get_settings)) -> None:
    """Ohne Schalter 404: Die Aktion gibt es dann nicht. Vor den Einwilligungen."""
    if not schalter_wirksam("sortierrunde", settings):
        raise HTTPException(status_code=404, detail="Not found")


# Eine Aussage in der Themen-Runde zuordnen: setzt die Themen nur, wenn sie noch keine
# hat (AussageThemenService.in_der_runde_zuordnen), als Zuordnung von Hand. Gespeichert
# wird nur die Zuordnung, nicht, wer sie gewaehlt hat (DSE, Jura-Kurzpruefung 01.12.).
# Nur mit Art.-9-Einwilligung: Die Runde ist Mitwirkung (Entscheidung Maintainer 01.12.).
@router.post(
    "/themen/sortierrunde/zuordnen",
    response_model=SortierrundeZuordnenResponse,
    response_model_exclude_none=True,
    dependencies=[
        Depends(_sortierrunde_an),
        # prueft auch die Nutzungsbedingungen
        Depends(require_art9_einwilligung),
    ],
)
async def sortierrunde_zuordnen(
    request: SortierrundeZuordnenRequest,
    user_id: str = Depends(require_user),
    themen_service: AussageThemenService = Depends(get_aussage_themen_service),
    settings: Settings = Depends(get_settings),
) -> SortierrundeZuordnenResponse:
    stimme = None
    gemeinsam = schalter_wirksam(SCHALTER_THEMEN, settings)
    if gemeinsam and not request.wahl:
        raise HTTPException(status_code=409, detail=WAHL_FEHLT)
    try:
        if gemeinsam:
            # Derselbe Weg wie auf der Ergebnisseite; hier braucht es eine Wahl
            if not request.themen:
                raise ThemaUngueltig("Mindestens ein Thema")
            stand = await themen_service.abstimmen(
                request.statement_id, user_id, request.themen
            )
            themen, uebernommen = stand.themen, True
            stimme = _stimme_dto(stand)
        else:
            themen, uebernommen = await themen_service.in_der_runde_zuordnen(
                request.statement_id, request.themen
            )
    except ThemaUngueltig as e:
        raise HTTPException(status_code=422, detail=e.antworttext)
    except AussageNichtGefunden:
        raise HTTPException(status_code=404, detail="Statement not found")
    except Exception as e:
        logger.error(
            f"Error in /themen/sortierrunde/zuordnen: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Failed to assign Themen")
    return SortierrundeZuordnenResponse(
        statement_id=request.statement_id,
        themen=themen_dtos(themen),
        uebernommen=uebernommen,
        stimme=stimme,
    )


# Admin: die Zuordnungen von Hand als Testset fuer spaetere Themenvorschlaege,
# ohne Personendaten (kein Autor, keine Kennung, kein Zeitpunkt).
@router.get("/themen/testset", response_model=ThemenTestsetResponse)
async def themen_testset(
    admin_id: str = Depends(require_admin),
    themen_service: AussageThemenService = Depends(get_aussage_themen_service),
) -> ThemenTestsetResponse:
    try:
        zuordnungen = await themen_service.testset()
    except Exception as e:
        logger.error(f"Error in /themen/testset: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to export Themen-Testset")
    return ThemenTestsetResponse(
        zuordnungen=[
            ThemenZuordnungDto(
                statement_id=z.statement_id,
                text=z.text,
                themen=z.themen,
                zuordnungsart=z.zuordnungsart,
            )
            for z in zuordnungen
        ]
    )


# Vorschlaege im Feld "Antwort auf": so viele mal das Limit werden gesucht, bevor die
# widersprechenden wegfallen (#387).
VORSCHLAG_VORRAT = 3
# Hoechstens so viele Vorschlaege (das Frontend fragt 3 an, VORSCHLAG_ANZAHL).
VORSCHLAG_HOECHSTENS = 5


# Aehnliche Aussagen. Fuer Nicht-Admins dieselbe Auswahl wie in getAll (#436);
# nur_kuratiert laesst fuer alle auch die Suchanfragen ueber der Schwelle weg
# (Vorschlaege im Antwort-auf-Feld).
@router.post("/searchStatements", response_model=StatementSearchResponse)
async def search_statements(
    request: SearchStatementByTextRequest,
    statement_service: StatementService = Depends(get_statement_service),
    suchen_ohne_treffer: SuchenOhneTrefferService = Depends(
        get_suchen_ohne_treffer_service
    ),
    aufrufer: Aufrufer = Depends(get_aufrufer),
) -> StatementSearchResponse:
    try:
        logger.debug("/searchStatements was called")

        # vorschlaege: Feld "Antwort auf" - gepflegte Aussagen ab der Schwelle des
        # Dienstes, Widersprueche fallen danach weg (#387).
        min_similarity = request.min_similarity
        limit = request.limit
        if request.vorschlaege:
            # Schwelle und Menge legt der Dienst fest, nicht die Anfrage: Jeder
            # Kandidat kostet zwei Modellaufrufe.
            min_similarity = statement_service.settings.aussage_vorschlag_schwelle
            limit = min(request.limit, VORSCHLAG_HOECHSTENS)
            # Mehr holen, als gezeigt wird: Faellt ein Widerspruch weg, rueckt der
            # naechste passende nach.
            vorrat = limit * VORSCHLAG_VORRAT
        else:
            vorrat = limit

        # nur_kuratiert: fuer jede Rolle ohne Suchanfragen ohne Antwort, auch ohne
        # die ueber der Schwelle; die Kennzahl wird dann nicht abgefragt.
        if request.nur_kuratiert or request.vorschlaege:
            ueber_der_schwelle = frozenset()
        else:
            ueber_der_schwelle = await _ueber_der_schwelle_fuer(
                aufrufer, suchen_ohne_treffer
            )

        if ueber_der_schwelle is None and min_similarity is None:
            statement_index_results = await statement_service.search(
                request.query_text, vorrat
            )
        else:
            statement_index_results = await statement_service.search_filtered(
                request.query_text,
                vorrat,
                nur_kuratiert=ueber_der_schwelle is not None,
                min_similarity=min_similarity,
                ueber_der_schwelle=ueber_der_schwelle or frozenset(),
            )
        if request.vorschlaege:
            statement_index_results = (
                await statement_service.ohne_widerspruch(
                    request.query_text, statement_index_results, hoechstens=limit
                )
            )[:limit]
        logger.debug(f"/searchStatements got {len(statement_index_results)} results")

        response: StatementSearchResponse = StatementSearchResponse(
            results=als_responses(
                AussageTreffer, statement_index_results, aufrufer, AUSSAGE
            )
        )

        return response
    except Exception as e:
        logger.error(f"Error in /searchStatements: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


# "Nicht dabei?" auf der Ergebnisseite (#642): aehnliche Aussagen, auch fuer Besucher
# (EndpointPolicy.cs). Dieselbe Auswahl wie die Vorschlaege fuer Angemeldete
# (vorschlaege, nur gepflegte Aussagen, ohne Widerspruch); Anzeigenamen und Kennungen
# blendet fuer_aufrufer fuer Besucher aus. Rate-Limit je Adresse wie die Suchaussage.
@router.post("/aehnliche", response_model=StatementSearchResponse)
async def aehnliche_aussagen(
    request: AehnlicheAussagenRequest,
    http_request: Request,
    statement_service: StatementService = Depends(get_statement_service),
    suchen_ohne_treffer: SuchenOhneTrefferService = Depends(
        get_suchen_ohne_treffer_service
    ),
    aufrufer: Aufrufer = Depends(get_aufrufer),
) -> StatementSearchResponse:
    if await aehnliche_aussagen_rate_limiter.is_rate_limited(
        derive_client_key(http_request)
    ):
        raise HTTPException(status_code=429, detail="Too many requests")
    # Bewusst ueber search_statements, damit die Auswahl dieselbe bleibt wie fuer
    # Angemeldete. Alle Filter stehen hier fest (nur_kuratiert, vorschlaege), auch
    # fuer Admins; test_aehnliche_aussagen_api.py haelt das je Rolle fest. Wer
    # search_statements um Felder erweitert, prueft, was sie hier anonym bewirken.
    return await search_statements(
        SearchStatementByTextRequest(
            query_text=request.query_text,
            limit=request.limit,
            nur_kuratiert=True,
            vorschlaege=True,
        ),
        statement_service,
        suchen_ohne_treffer,
        aufrufer,
    )


# Adds a new statement to the statement_index
@router.post(
    "/addStatement",
    response_model=AddStatementResponse,
    dependencies=[Depends(require_art9_einwilligung)],
)
async def add_statement(
    request: AddStatementRequest,
    http_request: Request,
    statement_service: StatementService = Depends(get_statement_service),
    x_user: str = Header(...),
) -> AddStatementResponse:
    try:
        logger.debug("/addStatement was called")

        if not x_user:
            raise HTTPException(status_code=400, detail="X-User header missing")

        # TODO: Validate ReplySuggestions

        # Create StatementInput object from the statement in the request
        statement: Statement = Statement(
            text=request.statement.text,
            replysuggestions=request.statement.replysuggestions,
        )

        # Nur der ausdrueckliche Weg: Die Person ist Autorin. Suchanfragen legt
        # allein /searchByText an, mit Systemautor (StatementSource).
        author = x_user

        # Aussagen sind sofort sichtbar.
        statement_was_new, statement_id, statement_text = (
            await statement_service.add_statement(
                statement,
                author,
                NEW_CONTENT_STATUS,
                request.source.to_content_origin(),
            )
        )

        if not statement_was_new:
            # Eine schon bekannte Aussage: nichts angelegt, zaehlt nicht zum Tagesdeckel.
            nichts_angelegt(http_request)

        # Create response object
        response = AddStatementResponse(
            statement_was_new=statement_was_new,
            statement_id=statement_id,
            statement_text=statement_text,
        )

        return response

    except Exception as e:
        # Improve error handling by returning specific exception types
        logger.error(f"Error in /addStatement: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


# Adds a reply suggestion to a statement
@router.post(
    "/addReplysuggestionToStatement",
    response_model=AddReplysuggestionToStatementResponse,
    # Haengt einen Beitrag als Antwort an eine Aussage, sichtbar fuer alle: nur mit
    # Zustimmung zu den Nutzungsbedingungen.
    dependencies=[Depends(require_nutzungsbedingungen)],
)
async def add_replysuggestion_to_statement(
    request: AddReplysuggestionToStatementRequest,
    statement_service: StatementService = Depends(get_statement_service),
) -> AddReplysuggestionToStatementResponse:
    try:
        logger.debug("/addReplysuggestionToStatement was called")

        # Use content_type directly from the request - no need to look it up
        success = await statement_service.add_statementreplysuggestion_to_statement(
            statement_id=request.statement_id,
            replysuggestion_id=request.replysuggestion_id,
            content_type=request.content_type,  # Now coming from request
            relevance=request.relevance,
        )

        # Create response object
        response = AddReplysuggestionToStatementResponse(success=success)

        return response

    except AussageNichtGefunden:
        # Nur "gibt es nicht" ist 404; alles andere (nicht lesbar, Speicherfehler,
        # andere ValueErrors) ist ein echter Fehler.
        raise HTTPException(status_code=404, detail="Statement not found")
    except SuchanfrageNichtFreigegeben:
        # Vormoderation: erst freigeben, dann antworten (StatementService).
        raise HTTPException(
            status_code=409, detail="Search query statement awaits moderation"
        )
    except Exception as e:
        logger.error(
            f"Error in /addReplysuggestionToStatement: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


# Retrieves the topics of the statement_index
@router.get("/getTopics", response_model=GetTopicsResponse)
def get_topics(
    statement_service: StatementService = Depends(get_statement_service),
) -> GetTopicsResponse:
    try:
        logger.debug("statement/getTopics was called")

        statement_index_topics = statement_service.get_topics()

        response: GetTopicsResponse = GetTopicsResponse(topics=statement_index_topics)

        return response
    except Exception as e:
        logger.error(
            f"Error in get_statement_topics: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


# Retrieves the statements of a specific topic from the statement_index
@router.post("/getStatementsOfTopic", response_model=GetStatementsOfTopicResponse)
def get_statement_topics(
    request: GetStatementsOfTopicRequest,
    statement_service: StatementService = Depends(get_statement_service),
    aufrufer: Aufrufer = Depends(get_aufrufer),
) -> GetStatementsOfTopicResponse:
    try:
        logger.debug("/getStatementsOfTopic was called")

        statement_index_results = statement_service.get_items_of_topic(
            request.topic, request.limit
        )

        response: GetStatementsOfTopicResponse = GetStatementsOfTopicResponse(
            results=als_responses(
                AussageResponse, statement_index_results, aufrufer, AUSSAGE
            )
        )

        return response
    except Exception as e:
        logger.error(
            f"Error in get_statement_topics: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


# Retrieves the categories of the statement_index
@router.get("/getCategories", response_model=GetCategoriesResponse)
def get_categories(
    statement_service: StatementService = Depends(get_statement_service),
) -> GetCategoriesResponse:
    try:
        logger.debug("statement/getTopics was called")

        statement_index_categories = statement_service.get_categories()

        response: GetCategoriesResponse = GetCategoriesResponse(
            categories=statement_index_categories
        )

        return response
    except Exception as e:
        logger.error(
            f"Error in get_statement_topics: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


# Retrieves the statements of a specific category from the statement_index
@router.post("/getStatementsOfCategory", response_model=GetStatementsOfCategoryResponse)
def get_statements_of_category(
    request: GetStatementsOfCategoryRequest,
    statement_service: StatementService = Depends(get_statement_service),
    aufrufer: Aufrufer = Depends(get_aufrufer),
) -> GetStatementsOfCategoryResponse:
    try:
        logger.debug("/getStatementsOfCategory was called")

        statement_index_results = statement_service.get_items_of_category(
            request.category, request.limit
        )

        response: GetStatementsOfCategoryResponse = GetStatementsOfCategoryResponse(
            results=als_responses(
                AussageResponse, statement_index_results, aufrufer, AUSSAGE
            )
        )

        return response
    except Exception as e:
        logger.error(
            f"Error in get_statements_of_category: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
