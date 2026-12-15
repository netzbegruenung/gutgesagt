from typing import List
from fastapi import APIRouter, HTTPException, Depends, Header, Query
import datetime
import logging
import uuid
from uuid import UUID

from dependencies import (
    get_aufrufer,
    get_aussage_themen_service,
    get_image_service,
    get_punkteflug_messer,
    get_statement_service,
    require_art9_einwilligung,
)
from services.punkteflug_service import PunkteflugMesser
from domain.models.punkteflug import flug_antwort
from dtos.image import (
    AddImageRequest,
    AddImageResponse,
    BildResponse,
    ImageGetAllResponse,
)
from services.beitrag_fuer_aufrufer import Aufrufer, als_responses
from services.content.base_content_service import BaseContentService
from domain.models.image import ImageDbEntry
from domain.models.author_entry import AuthorEntry
from domain.models.content_status import NEW_CONTENT_STATUS
from domain.models.content_origin import ContentOrigin
from domain.models.content_type import ContentType
from services.antwort_auf import als_antwort_verknuepfen
from api.v1.saal_spruch import antwort_gespeichert
from services.aussage_themen_service import AussageThemenService
from services.content.statement_service import StatementService
from core.fehler import INTERNER_FEHLER, UNGUELTIGE_ANFRAGE, Validierungsfehler
from domain.team_fortschritt import Art as TeamArt
from services.team_fortschritt_service import team_zaehlen_async

router = APIRouter()

# Gewicht der Verknuepfung, wenn die Person die Aussage selbst nennt (#619); wie
# beim Kommentar (api/v1/commentary.py). Gerankt wird je Beitragstyp.
BILD_RELEVANZ = 1.0
logger = logging.getLogger(__name__)


@router.get("/getById", response_model=BildResponse)
async def get_by_id(
    image_id: UUID = Query(..., description="The UUID of the image to retrieve"),
    image_service: BaseContentService = Depends(get_image_service),
    aufrufer: Aufrufer = Depends(get_aufrufer),
) -> BildResponse:
    try:
        image = await image_service.get(image_id)
        return als_responses(BildResponse, [image], aufrufer)[0]
    except HTTPException:
        raise
    except ValueError as e:
        logger.info(f"Image with id {image_id} not found: {type(e).__name__}")
        raise HTTPException(
            status_code=404, detail=f"Image with id {image_id} not found"
        )
    except Exception as e:
        logger.error(f"Error fetching image with id {image_id}: {type(e).__name__}")
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@router.get("/getAll", response_model=ImageGetAllResponse)
async def get_all(
    image_service: BaseContentService = Depends(get_image_service),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    aufrufer: Aufrufer = Depends(get_aufrufer),
) -> ImageGetAllResponse:
    try:
        offset = (page - 1) * page_size
        results: List[ImageDbEntry] = await image_service.get_all(
            limit=page_size, offset=offset
        )
        return ImageGetAllResponse(
            results_count=len(results),
            results=als_responses(BildResponse, results, aufrufer),
            total_records_count=await image_service.count(),
        )
    except Exception as e:
        logger.error(f"Error in /getAll: {type(e).__name__}")
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@router.post(
    "/addImage",
    response_model=AddImageResponse,
    status_code=201,
    dependencies=[Depends(require_art9_einwilligung)],
)
async def add_image(
    request: AddImageRequest,
    image_service: BaseContentService = Depends(get_image_service),
    statement_service: StatementService = Depends(get_statement_service),
    themen_service: AussageThemenService = Depends(get_aussage_themen_service),
    x_user: str = Header(...),
    messer: PunkteflugMesser = Depends(get_punkteflug_messer),
) -> AddImageResponse:
    """
    Ein Bild mit Unterschrift speichern; es ist sofort sichtbar. Returns 201.

    Die Unterschrift ist Pflicht (AddImageRequest, sonst 422); sie kommt von der Person
    (ADR 0003). Mit Aussage (ID oder Text) haengt das Bild danach als Antwort an ihr
    (#619); scheitert das, bleibt es gespeichert, und verknuepft ist False.
    """
    try:
        # Punkteflug: Gesamtpunkte vorher (ohne Schalter kein Abruf)
        punkte_vorher = await messer.vorher(x_user)
        now = datetime.datetime.now(datetime.timezone.utc)
        entry = ImageDbEntry(
            **request.image.model_dump(),
            id=uuid.uuid4(),
            created=now,
            last_modified=now,
            original_author=x_user,
            last_modified_by=x_user,
            authors=[AuthorEntry(name=x_user)],
            status=NEW_CONTENT_STATUS,
            origin=ContentOrigin.MANUALLY_CREATED,
            cc0_wortlaut=request.cc0_wortlaut,
        )

        image_id = await image_service.add(entry)
        # Zaehlt fuer die Teams der Person (Team-Fortschritt, #784).
        await team_zaehlen_async(x_user, TeamArt.BEITRAG, str(image_id))
        antwort_auf = await als_antwort_verknuepfen(
            request,
            image_id,
            ContentType.IMAGE,
            BILD_RELEVANZ,
            x_user,
            statement_service,
            themen_service,
        )
        if antwort_auf.statement_text:
            # Antwort auf den Saal-Spruch: Die Startseite sagt es gleich (Fund 1)
            antwort_gespeichert(request.statement_text, antwort_auf.statement_text)
        return AddImageResponse(
            id=image_id,
            **antwort_auf.model_dump(),
            punkteflug=flug_antwort(await messer.nachher(x_user, punkte_vorher)),
        )

    except HTTPException:
        raise
    except Validierungsfehler as e:
        logger.error(f"Validation error in add_image: {type(e).__name__}")
        raise HTTPException(status_code=400, detail=e.antworttext)
    except ValueError as e:
        logger.error(f"Validation error in add_image: {type(e).__name__}")
        raise HTTPException(status_code=400, detail=UNGUELTIGE_ANFRAGE)
    except Exception as e:
        logger.error(f"Unexpected error in add_image: {type(e).__name__}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while adding the image. Please try again later.",
        )
