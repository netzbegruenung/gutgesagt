"""
Suchrueckmeldung (GLOSSARY.md): "Passt nicht zu meiner Suche" an einem Treffer oder
"Nichts Passendes dabei" unter allen. Senden darf jede Person, auch ohne Anmeldung
(POST /senden); lesen, als erledigt markieren und einzeln loeschen duerfen nur Admins
(Admin-Liste "Unpassende Treffer"). Was gespeichert wird:
services/suche_rueckmeldung_service.py.
"""

import math
import uuid
from datetime import date
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field, field_validator

from core.config import Settings
from core.logging import get_logger
from dependencies import get_settings, get_suche_rueckmeldung_service, require_admin
from services.suche_rueckmeldung_service import (
    AUFBEWAHRUNG_TAGE,
    AUSSAGE_TEXT_MAX,
    FREITEXT_MAX,
    ID_MAX,
    LIMIT_STANDARD,
    SUCHTEXT_MAX,
    THEMA_MAX,
    TREFFER_MAX,
    GezeigterTreffer,
    SucheRueckmeldung,
    SucheRueckmeldungEintrag,
    SucheRueckmeldungService,
    rueckmeldung_an,
)
from utils.client_identity import derive_client_key
from utils.rate_limiter import suche_rueckmeldung_rate_limiter

logger = get_logger(__name__)

router = APIRouter()


def _leer_ist_keins(wert: Optional[str]) -> Optional[str]:
    if wert is None:
        return None
    return wert.strip() or None


class GezeigterTrefferDto(BaseModel):
    beitrag_id: str = Field(..., min_length=1, max_length=ID_MAX)
    gruppe: Literal["beste", "weniger"]
    score: Optional[float] = None

    @field_validator("score", mode="before")
    @classmethod
    def _nur_endliche_scores(cls, wert):
        # NaN/Infinity (json.loads nimmt sie an) nimmt die JSON-Spalte nicht; dann kein Score
        if isinstance(wert, float) and not math.isfinite(wert):
            return None
        return wert


class SucheRueckmeldungRequest(BaseModel):
    suchtext: str = Field(..., max_length=SUCHTEXT_MAX)
    aussage_id: Optional[str] = Field(None, max_length=ID_MAX)
    aussage_text: Optional[str] = Field(None, max_length=AUSSAGE_TEXT_MAX)
    themenfilter: Optional[str] = Field(None, max_length=THEMA_MAX)
    gezeigte_treffer: List[GezeigterTrefferDto] = Field(
        default_factory=list, max_length=TREFFER_MAX
    )
    # None: "Nichts Passendes dabei"
    markierter_treffer: Optional[str] = Field(None, max_length=ID_MAX)
    freitext: Optional[str] = Field(None, max_length=FREITEXT_MAX)

    @field_validator("suchtext")
    @classmethod
    def _suchtext_nicht_leer(cls, wert: str) -> str:
        wert = wert.strip()
        if not wert:
            raise ValueError("Suchtext darf nicht leer sein")
        return wert

    @field_validator(
        "aussage_id", "aussage_text", "themenfilter", "markierter_treffer", "freitext"
    )
    @classmethod
    def _leer_ist_keine_angabe(cls, wert: Optional[str]) -> Optional[str]:
        return _leer_ist_keins(wert)

    def als_rueckmeldung(self) -> SucheRueckmeldung:
        return SucheRueckmeldung(
            suchtext=self.suchtext,
            aussage_id=self.aussage_id,
            aussage_text=self.aussage_text,
            themenfilter=self.themenfilter,
            gezeigte_treffer=[
                GezeigterTreffer(t.beitrag_id, t.gruppe, t.score)
                for t in self.gezeigte_treffer
            ],
            markierter_treffer=self.markierter_treffer,
            freitext=self.freitext,
        )


class SucheRueckmeldungSendenResponse(BaseModel):
    success: bool


class GezeigterTrefferResponse(BaseModel):
    beitrag_id: str
    gruppe: str
    score: Optional[float] = None


class SucheRueckmeldungEintragResponse(BaseModel):
    id: uuid.UUID
    suchtext: str
    aussage_id: Optional[str]
    aussage_text: Optional[str]
    themenfilter: Optional[str]
    gezeigte_treffer: List[GezeigterTrefferResponse]
    markierter_treffer: Optional[str]
    freitext: Optional[str]
    eingegangen_am: date
    erledigt: bool

    @classmethod
    def aus(cls, e: SucheRueckmeldungEintrag) -> "SucheRueckmeldungEintragResponse":
        return cls(
            id=e.id,
            suchtext=e.suchtext,
            aussage_id=e.aussage_id,
            aussage_text=e.aussage_text,
            themenfilter=e.themenfilter,
            gezeigte_treffer=[
                GezeigterTrefferResponse(
                    beitrag_id=str(t.get("beitrag_id", "")),
                    gruppe=str(t.get("gruppe", "")),
                    score=t.get("score"),
                )
                for t in e.gezeigte_treffer
                if isinstance(t, dict)
            ],
            markierter_treffer=e.markierter_treffer,
            freitext=e.freitext,
            eingegangen_am=e.eingegangen_am,
            erledigt=e.erledigt,
        )


class SucheRueckmeldungErledigtRequest(BaseModel):
    erledigt: bool


class SucheRueckmeldungListeResponse(BaseModel):
    aufbewahrung_tage: int
    eintraege: List[SucheRueckmeldungEintragResponse]


@router.post("/senden", status_code=201, response_model=SucheRueckmeldungSendenResponse)
async def suche_rueckmeldung_senden(
    request: SucheRueckmeldungRequest,
    http_request: Request,
    service: SucheRueckmeldungService = Depends(get_suche_rueckmeldung_service),
    settings: Settings = Depends(get_settings),
):
    """
    Eine Suchrueckmeldung speichern. Ohne Anmeldung erreichbar
    (BFF/Proxy/EndpointPolicy.cs); das Rate-Limit haengt deshalb an der Adresse, als
    prozesslokaler Hash, weder gespeichert noch geloggt. X-User wird bewusst nicht
    gelesen. Greift der Not-Aus, antwortet der Dienst 409 (eine Handlung, kein 404),
    und der Dialog sagt, dass es gerade nicht geht.
    """
    if not rueckmeldung_an(settings):
        raise HTTPException(status_code=409, detail="Suchrueckmeldung is off")
    if await suche_rueckmeldung_rate_limiter.is_rate_limited(
        derive_client_key(http_request)
    ):
        raise HTTPException(
            status_code=429, detail="Too much feedback. Please wait a moment."
        )
    try:
        service.senden(request.als_rueckmeldung())
    except Exception as e:
        logger.error(
            f"Error storing Suchrueckmeldung: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail="Failed to store Suchrueckmeldung")
    return SucheRueckmeldungSendenResponse(success=True)


@router.get("", response_model=SucheRueckmeldungListeResponse)
async def suche_rueckmeldung_liste(
    limit: int = Query(LIMIT_STANDARD, ge=1, le=500),
    erledigt: Optional[bool] = Query(None),
    admin_user: str = Depends(require_admin),
    service: SucheRueckmeldungService = Depends(get_suche_rueckmeldung_service),
):
    """Das Neueste zuerst; erledigt=false nur offene, erledigt=true nur erledigte."""
    try:
        eintraege = service.neueste(limit, erledigt)
    except Exception as e:
        logger.error(
            f"Error fetching Suchrueckmeldung: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail="Failed to fetch Suchrueckmeldung")
    return SucheRueckmeldungListeResponse(
        aufbewahrung_tage=AUFBEWAHRUNG_TAGE,
        eintraege=[SucheRueckmeldungEintragResponse.aus(e) for e in eintraege],
    )


@router.patch("/{rueckmeldung_id}", response_model=SucheRueckmeldungEintragResponse)
async def suche_rueckmeldung_erledigt_setzen(
    rueckmeldung_id: uuid.UUID,
    request: SucheRueckmeldungErledigtRequest,
    admin_user: str = Depends(require_admin),
    service: SucheRueckmeldungService = Depends(get_suche_rueckmeldung_service),
):
    """Als erledigt markieren oder das zuruecknehmen; die Frist bleibt."""
    eintrag = service.erledigt_setzen(rueckmeldung_id, request.erledigt)
    if eintrag is None:
        raise HTTPException(status_code=404, detail="Suchrueckmeldung not found")
    return SucheRueckmeldungEintragResponse.aus(eintrag)


@router.delete("/{rueckmeldung_id}", status_code=204)
async def suche_rueckmeldung_loeschen(
    rueckmeldung_id: uuid.UUID,
    admin_user: str = Depends(require_admin),
    service: SucheRueckmeldungService = Depends(get_suche_rueckmeldung_service),
):
    """Eine Suchrueckmeldung sofort loeschen, vor der Frist."""
    if not service.loeschen(rueckmeldung_id):
        raise HTTPException(status_code=404, detail="Suchrueckmeldung not found")
    return Response(status_code=204)
