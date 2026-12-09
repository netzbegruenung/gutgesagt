"""
Neutraler Sammelpfad fuer Meldungen ohne Konto (#799): ``POST /api/v1/ereignis``.

Die Art der Meldung steht nur im Body, nie im Pfad oder in der Query: Zugriffsprotokolle
von Webserver und BFF sehen nur den neutralen Pfad und lassen keinen Rueckschluss zu,
dass jemand "Ja, gepostet" gemeldet hat (Bedingung Jura, 25.11.2026). Der Weg mit Konto
(``/api/v1/usage/users/me/gepostet``) bleibt unveraendert.

Zwei Arten:

- ``gepostet_ohne_konto``: je Klick +1 auf die Zahl der Kalenderwoche
  (services/gepostet_ohne_konto_service.py). Kein Beitrag: Das Wirkungs-Echo (#790)
  zaehlt je Beitrag nur mit Konto, entdoppelt ueber die Kennung.
- ``danke`` (Schalter ``danke_ohne_konto``, Variante B, Jura 09.12.2026): je Klick +1
  am genannten Beitrag. Die Beitrags-ID steht nur im Body, damit kein Protokoll Adresse
  und Beitrag zusammen festhaelt. Kein Pruefwert, kein Besuchermerkmal, im Browser wird
  nichts gespeichert; Mehrfachklicks werden hingenommen. Gedrosselt wird je Anschluss
  nur im Arbeitsspeicher, ohne Bezug zum Beitrag.

Unbekannte Felder werden abgewiesen (422), damit kein Client still etwas mitschickt, das
nicht gezaehlt werden darf; ``content_id`` gibt es nur bei ``danke``.
"""

import asyncio
import uuid
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, model_validator

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger
from dependencies import (
    get_beitrag_laden,
    get_current_user_optional,
    get_ereignis_rate_limiter,
    get_nutzung_rate_limiter,
    get_settings,
)
from services.beitrag_laden import BeitragLader, BeitragUnlesbar
from services.gepostet_ohne_konto_service import (
    GepostetOhneKontoService,
    get_gepostet_ohne_konto_service,
)
from services.schalter_service import notaus_wirksam, schalter_wirksam
from services.wirkung_service import get_wirkung_service
from utils.aufrufer import ANONYM
from utils.client_identity import derive_client_key
from utils.rate_limiter import RateLimiter

logger = get_logger(__name__)

router = APIRouter()

# Ein Schluessel fuer alle: die Drosselung kennt keine Adresse und keine Person.
DROSSEL_SCHLUESSEL = "ereignis"


class EreignisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    art: Literal["gepostet_ohne_konto", "danke"]
    # Nur bei "danke": der Beitrag, dem gedankt wird
    content_id: Optional[str] = None

    @model_validator(mode="after")
    def _beitrag_nur_beim_danke(self):
        if (self.art == "danke") != (self.content_id is not None):
            raise ValueError("content_id nur und immer bei art=danke")
        return self


class EreignisResponse(BaseModel):
    # False fuer Angemeldete: Sie melden ueber /users/me/gepostet und zaehlen dort als
    # Menschen; hier wuerden sie sonst zusaetzlich als Meldung ohne Konto zaehlen.
    gezaehlt: bool


@router.post("", response_model=EreignisResponse)
async def ereignis(
    body: EreignisRequest,
    request: Request,
    aufrufer: Optional[str] = Depends(get_current_user_optional),
    settings: Settings = Depends(get_settings),
    limiter: RateLimiter = Depends(get_ereignis_rate_limiter),
    danke_limiter: RateLimiter = Depends(get_nutzung_rate_limiter),
    dienst: GepostetOhneKontoService = Depends(get_gepostet_ohne_konto_service),
    laden: BeitragLader = Depends(get_beitrag_laden),
) -> EreignisResponse:
    """
    Eine Meldung ohne Konto zaehlen. Ist die Art abgeschaltet (Not-Aus
    ``gepostet_ohne_konto``, beim Danke die Schalter ``wirkungs_echo`` und
    ``danke_ohne_konto``), 404 und nichts gezaehlt; ueber der Drosselung 429.
    Geloggt wird nichts zur Person, auch keine Adresse und kein Beitrag.
    """
    if body.art == "danke":
        return await _danke(
            body.content_id, request, aufrufer, settings, danke_limiter, laden
        )
    if not notaus_wirksam("gepostet_ohne_konto", settings):
        raise HTTPException(status_code=404, detail="Not found")
    if aufrufer and aufrufer != ANONYM:
        return EreignisResponse(gezaehlt=False)
    if await limiter.is_rate_limited(DROSSEL_SCHLUESSEL):
        raise HTTPException(status_code=429, detail="Too many requests. Please wait.")
    try:
        await asyncio.to_thread(dienst.melden)
    except Exception as e:
        logger.error(f"Meldung ohne Konto nicht gezaehlt: {type(e).__name__}")
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return EreignisResponse(gezaehlt=True)


async def _danke(
    content_id: str,
    request: Request,
    aufrufer: Optional[str],
    settings: Settings,
    limiter: RateLimiter,
    laden: BeitragLader,
) -> EreignisResponse:
    """
    Danke ohne Konto (Variante B): +1 am Beitrag, ohne Pruefwert und ohne Merkmal.
    Angemeldete danken ueber /usage/content/{id}/danke (entdoppelt ueber die Kennung)
    und zaehlen hier nicht.
    """
    if not (
        schalter_wirksam("wirkungs_echo", settings)
        and schalter_wirksam("danke_ohne_konto", settings)
    ):
        raise HTTPException(status_code=404, detail="Not found")
    if aufrufer and aufrufer != ANONYM:
        return EreignisResponse(gezaehlt=False)
    try:
        content_uuid = uuid.UUID(content_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid content ID format")
    # Der Schluessel kennt nur den Anschluss (gehasht, im Arbeitsspeicher), nie den Beitrag.
    if await limiter.is_rate_limited(f"danke:{derive_client_key(request)}"):
        raise HTTPException(status_code=429, detail="Too many requests. Please wait.")
    try:
        beitrag = await laden(content_uuid)
    except BeitragUnlesbar:
        return EreignisResponse(gezaehlt=False)
    except Exception as e:
        logger.error(f"Danke ohne Konto: Beitrag nicht lesbar: {type(e).__name__}")
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if beitrag is None:
        raise HTTPException(status_code=404, detail="Content not found")
    try:
        await asyncio.to_thread(get_wirkung_service().danke_ohne_konto, content_uuid)
    except Exception as e:
        logger.error(f"Danke ohne Konto nicht gezaehlt: {type(e).__name__}")
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return EreignisResponse(gezaehlt=True)
