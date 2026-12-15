"""
Anregungen Stufe 1 (#804, GLOSSARY.md "Anregung"): die sichtbaren Posts mit Kniff als Anregung
zum Selbstposten, neueste zuerst, optional nach einem Kniff gefiltert.

Nur mit dem Schalter ``anregungen`` (sonst 200 mit ``aktiv: false``, kein 404 wegen der
404-Sperre); ohne Anmeldung lesbar wie die Suche. Nur Posts mit mindestens einem Kniff
(Entscheidung 09.12.2026); ``kniff`` grenzt auf einen ein.
Die Felder sind die der Suche: Wer einen Post eingestellt hat, sehen nur Angemeldete
(``als_responses``), die Kennung nie. Gezaehlt wird nichts, auch kein Abruf (Jura-Ampel
09.12.2026); die Seite holt kein Bild und nichts von der Plattform.
"""

import logging
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from dependencies import get_aufrufer, get_post_service, get_settings
from domain.anregung import Kniff
from dtos.beitrag import PostResponse
from services.beitrag_fuer_aufrufer import Aufrufer, als_responses
from services.content.base_content_service import BaseContentService
from services.schalter_service import schalter_wirksam

logger = logging.getLogger(__name__)
router = APIRouter()

# So viele Kacheln hoechstens je Abruf; die Seite zeigt keine weiteren Seiten.
ANREGUNGEN_HOECHSTENS = 60
ANREGUNGEN_STANDARD = 30


class AnregungenResponse(BaseModel):
    anregungen: List[PostResponse]
    # Schalter aus: 200 mit aktiv=False statt 404, damit Seitenaufrufe nicht in die
    # 404-Sperre (fail2ban) laufen (CODING_STANDARDS „Endpoints“)
    aktiv: bool = True


@router.get("", response_model=AnregungenResponse)
async def anregungen(
    kniff: Optional[Kniff] = Query(default=None),
    limit: int = Query(default=ANREGUNGEN_STANDARD, ge=1, le=ANREGUNGEN_HOECHSTENS),
    settings: Settings = Depends(get_settings),
    post_service: BaseContentService = Depends(get_post_service),
    aufrufer: Aufrufer = Depends(get_aufrufer),
) -> AnregungenResponse:
    if not schalter_wirksam("anregungen", settings):
        return AnregungenResponse(anregungen=[], aktiv=False)
    try:
        # Ein Listenfeld trifft in Qdrant, wenn ein Eintrag gleich ist.
        posts = await post_service.get_recent(
            limit,
            feld_gleich=("kniffe", kniff) if kniff else None,
            feld_nicht_leer="kniffe",
        )
        return AnregungenResponse(
            anregungen=als_responses(PostResponse, posts, aufrufer)
        )
    except Exception as e:
        logger.error(f"/anregungen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
