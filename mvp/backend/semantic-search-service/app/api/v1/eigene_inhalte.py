"""
Eigene Texte beim Widerruf und beim Konto-Loeschen (GLOSSARY.md "Eigene Texte"):
vollstaendig auflisten und das Ausgewaehlte endgueltig loeschen. Ablauf:
services/eigene_inhalte_service.py.

Nur fuer die eigene Person (``X-User``), ohne Art.-9-Einwilligung und ohne Schalter:
Loeschen geht immer.
"""

from fastapi import APIRouter, Depends, HTTPException

from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import require_user
from dtos.eigene_inhalte import (
    EigeneInhalteResponse,
    LoeschenRequest,
    LoeschenResponse,
    SchluesselDto,
    als_antwort,
)
from services import eigene_inhalte_service
from services.eigene_inhalte_service import (
    LOESCH_FASSUNG,
    FremderInhalt,
    RestNichtBestaetigt,
    StandGeaendert,
)

logger = get_logger(__name__)

router = APIRouter()

# Kennzeichen fuer das Frontend
STAND_GEAENDERT = "eigene_inhalte_stand_geaendert"
REST_NICHT_BESTAETIGT = "eigene_inhalte_rest_nicht_bestaetigt"
FASSUNG_VERALTET = "eigene_inhalte_fassung_veraltet"


def _service():
    return eigene_inhalte_service.get_eigene_inhalte_service()


@router.get("/inhalte", response_model=EigeneInhalteResponse)
async def eigene_inhalte(
    user_id: str = Depends(require_user),
) -> EigeneInhalteResponse:
    try:
        return als_antwort(await _service().liste(user_id))
    except Exception as e:
        logger.error(f"Own content not listed: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@router.post("/inhalte/loeschen", response_model=LoeschenResponse)
async def eigene_inhalte_loeschen(
    anfrage: LoeschenRequest, user_id: str = Depends(require_user)
) -> LoeschenResponse:
    if anfrage.fassung != LOESCH_FASSUNG:
        raise HTTPException(status_code=409, detail=FASSUNG_VERALTET)
    try:
        ergebnis = await _service().bestaetigen(
            user_id,
            anfrage.anlass,
            anfrage.stand,
            [(s.art, s.id) for s in anfrage.auswahl],
            anfrage.rest_bestaetigt,
        )
    except FremderInhalt:
        logger.warning(
            f"Deletion of foreign content rejected for {log_pseudonym(user_id)}"
        )
        raise HTTPException(status_code=403, detail="Nicht dein Text")
    except StandGeaendert:
        raise HTTPException(status_code=409, detail=STAND_GEAENDERT)
    except RestNichtBestaetigt:
        raise HTTPException(status_code=422, detail=REST_NICHT_BESTAETIGT)
    except Exception as e:
        logger.error(f"Own content not deleted: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    # Hier nur Zahlen. Die ID jedes entfernten Beitrags schreibt delete_content auf
    # INFO ins Log, ohne Person und Text
    logger.info(
        f"{ergebnis.geloescht} own texts deleted, "
        f"{len(ergebnis.fehlgeschlagen)} failed"
    )
    return LoeschenResponse(
        geloescht=ergebnis.geloescht,
        fehlgeschlagen=[
            SchluesselDto(art=art, id=kennung)
            for art, kennung in ergebnis.fehlgeschlagen
        ],
        bestaetigt=ergebnis.bestaetigt,
    )
