"""
Update-Mail (domain/update_mail.py, services/update_mail_service.py, Schalter
``update_mail``).

Fuer Angemeldete (``/api/v1/update-mail``):

- ``GET /einwilligung``: Stand und Wortlaut fuers Haekchen in den
  Datenschutz-Einstellungen. Immer 200 (die Seite fragt beim Oeffnen, Gateway-fail2ban);
  ohne Schalter ``aktiv: false``, ein gespeichertes Ja steht trotzdem drin, damit es
  sich widerrufen laesst.
- ``PUT /einwilligung``: einwilligen nur mit Schalter (sonst 409) und geltendem
  Wortlaut; widerrufen immer (Art. 7 Abs. 3 DSGVO).

Ohne Anmeldung (am BFF freigegeben):

- ``POST /abbestellen``: das Token aus dem Abmeldelink, als ``?t=`` (List-Unsubscribe-Post
  nach RFC 8058, der Rumpf ist dann ``List-Unsubscribe=One-Click``) oder als JSON
  ``{"token": …}`` von der Seite /update-mail/abbestellen. Immer 200, auch ohne
  Schalter; ``abbestellt`` sagt, ob das Token zu einem Konto gehoerte. Kein GET: Ein
  Linkscanner, der Links vorab oeffnet, meldet so niemanden ab.

Fuer Admins (``/api/v1/moderation/update-mail``), alles ausser dem Stand nur mit
Schalter (sonst 409): Stand, Zahl der Empfaenger:innen, Vorschau, Test an die eigene
Adresse und der Versand an alle mit Einwilligung.
"""

import asyncio
import base64
import binascii
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse, Response
from pydantic import BaseModel, Field

from core.config import Settings
from core.logging import get_logger, log_pseudonym
from dependencies import (
    get_settings,
    get_update_mail_service,
    require_admin,
    require_user,
)
from domain import update_mail as um
from repositories.update_mail_repository import get_update_mail_repository
from services.schalter_service import schalter_wirksam
from services.update_mail_service import (
    AnzahlGeaendert,
    KeineAdresse,
    NichtEingerichtet,
    UpdateMailService,
    ZuFrueh,
    token_karte_verwerfen,
)

logger = get_logger(__name__)

router = APIRouter()
admin_router = APIRouter()

SCHALTER = "update_mail"


def _an(settings: Settings) -> bool:
    return schalter_wirksam(SCHALTER, settings)


# -- Einwilligung ---------------------------------------------------------------


class Wortlaut(BaseModel):
    kennung: str
    text: str


class EinwilligungResponse(BaseModel):
    # false: Schalter aus; das Haekchen wird dann nur zum Widerrufen gezeigt
    aktiv: bool
    eingewilligt: bool
    wortlaut: Optional[str] = None
    aktueller_wortlaut: Wortlaut


class EinwilligungRequest(BaseModel):
    eingewilligt: bool
    wortlaut: str = Field(..., max_length=64)


@router.get("/einwilligung", response_model=EinwilligungResponse)
async def einwilligung(
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
):
    try:
        stand = await asyncio.to_thread(
            get_update_mail_repository().lesen, current_user
        )
    except Exception as e:
        logger.error(
            f"Update-Mail consent of {log_pseudonym(current_user)} not read: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")
    return EinwilligungResponse(
        aktiv=_an(settings),
        eingewilligt=stand is not None and stand.gilt,
        wortlaut=stand.wortlaut if stand else None,
        aktueller_wortlaut=Wortlaut(
            kennung=um.AKTUELLER_WORTLAUT, text=um.WORTLAUTE[um.AKTUELLER_WORTLAUT]
        ),
    )


class DatenschutzResponse(BaseModel):
    aktiv: bool
    # Ob Antworten (Einwilligungen, Widerrufe) gespeichert sind
    gespeichert: bool


@router.get("/datenschutz", response_model=DatenschutzResponse)
async def datenschutz(settings: Settings = Depends(get_settings)):
    """
    Fuer die Datenschutzerklaerung, ohne Anmeldung: Der Absatz „Neuigkeiten per Mail“
    steht, solange der Schalter an ist oder Antworten gespeichert sind (Jura 09.12.2026,
    F3). Kein Personenbezug, nur zwei Wahrheitswerte. Kann die Datenbank nicht antworten,
    gilt „gespeichert“: lieber ein Absatz zu viel als einer zu wenig.
    """
    try:
        gespeichert = await asyncio.to_thread(
            get_update_mail_repository().gibt_antworten
        )
    except Exception as e:
        logger.warning(f"Update-Mail privacy state not read: {type(e).__name__}")
        gespeichert = True
    return DatenschutzResponse(aktiv=_an(settings), gespeichert=gespeichert)


@router.put("/einwilligung", status_code=204)
async def einwilligung_antworten(
    request: EinwilligungRequest,
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
    dienst: UpdateMailService = Depends(get_update_mail_service),
):
    if request.eingewilligt and not _an(settings):
        raise HTTPException(status_code=409, detail="Not active")
    if request.wortlaut not in um.WORTLAUTE or (
        request.eingewilligt and request.wortlaut not in um.GELTENDE_WORTLAUTE
    ):
        raise HTTPException(status_code=422, detail="Unbekannter Wortlaut")
    # Nachweis (Jura-Bedingung 3): ob die Adresse im Realm beim Einwilligen bestaetigt war
    bestaetigt = (
        await asyncio.to_thread(dienst.email_bestaetigt, current_user)
        if request.eingewilligt
        else None
    )
    try:
        await asyncio.to_thread(
            get_update_mail_repository().antworten,
            current_user,
            request.eingewilligt,
            request.wortlaut,
            um.WEG_APP,
            bestaetigt,
        )
    except Exception as e:
        logger.error(
            f"Update-Mail consent of {log_pseudonym(current_user)} not saved: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail="Internal server error")
    if request.eingewilligt:
        # Neue Kennung mit Ja: die Token-Karte des Abbestellens neu bauen
        token_karte_verwerfen()
    return Response(status_code=204)


# -- Abbestellen ohne Anmeldung -----------------------------------------------------


class AbbestellenResponse(BaseModel):
    abbestellt: bool


@router.get("/abbestellen", include_in_schema=False)
async def abbestellen_im_browser(
    t: Optional[str] = None,
    dienst: UpdateMailService = Depends(get_update_mail_service),
):
    """
    Mailprogramme ohne RFC 8058 oeffnen die List-Unsubscribe-Adresse im Browser: weiter
    zur Seite, die per POST abmeldet (Token hinter "#"). Ein GET meldet selbst nie ab;
    Linkscanner rufen so nur die Seite auf.
    """
    ziel = dienst.abbestellen_seite(t if isinstance(t, str) and len(t) <= 100 else None)
    if ziel is None:
        raise HTTPException(status_code=404, detail="Not found")
    return RedirectResponse(ziel, status_code=303)


@router.post("/abbestellen", response_model=AbbestellenResponse)
async def abbestellen(
    request: Request,
    t: Optional[str] = None,
    dienst: UpdateMailService = Depends(get_update_mail_service),
):
    token = t
    if not token:
        try:
            rumpf = await request.json()
            token = rumpf.get("token") if isinstance(rumpf, dict) else None
        except Exception:
            token = None
    if not isinstance(token, str) or len(token) > 100:
        return AbbestellenResponse(abbestellt=False)
    try:
        abbestellt = await asyncio.to_thread(dienst.abbestellen, token)
    except Exception as e:
        logger.error(
            f"Update-Mail unsubscribe failed: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail="Internal server error")
    return AbbestellenResponse(abbestellt=abbestellt)


# -- Admin -----------------------------------------------------------------------


class BildRequest(BaseModel):
    name: str = Field(..., max_length=8)
    # base64 ohne data:-Vorsilbe
    daten: str = Field(..., max_length=um.BILD_BYTES_MAX * 4 // 3 + 8)


class InhaltRequest(BaseModel):
    betreff: str = Field(..., max_length=200)
    text: str = Field(..., max_length=um.TEXT_MAX)
    bilder: List[BildRequest] = Field(default_factory=list, max_length=um.BILDER_MAX)

    def inhalt(self) -> um.Inhalt:
        bilder = []
        for bild in self.bilder:
            try:
                daten = base64.b64decode(bild.daten, validate=True)
            except (binascii.Error, ValueError):
                raise HTTPException(status_code=422, detail=f"{bild.name}: kein Bild")
            art = um.bild_art(daten)
            if art is None:
                raise HTTPException(
                    status_code=422, detail=f"{bild.name} ist kein PNG oder JPEG."
                )
            bilder.append(um.Bild(name=bild.name, mime=art, daten=daten))
        return um.Inhalt(betreff=self.betreff, text=self.text, bilder=tuple(bilder))


class VersandRequest(InhaltRequest):
    # Die Zahl, die der Admin im Dialog bestaetigt hat
    anzahl: int = Field(..., ge=1)


class LetzterVersand(BaseModel):
    am: datetime
    betreff: str
    anzahl: int
    fehlgeschlagen: int
    laeuft: bool
    # Lief seit einem Tag ohne Abschluss (Neustart mitten im Versand)
    abgebrochen: bool = False


class StandResponse(BaseModel):
    aktiv: bool
    # Was fuer Test und Versand fehlt: smtp, realm, geheimnis, anschrift, app_url
    fehlt: List[str]
    letzter_versand: Optional[LetzterVersand] = None
    naechster_versand_ab: Optional[datetime] = None
    mindestabstand_tage: int = um.MINDESTABSTAND_TAGE


class VorschauResponse(BaseModel):
    betreff: str
    html: str
    text: str


class AnzahlResponse(BaseModel):
    anzahl: int


def _schalter_pruefen(settings: Settings) -> None:
    if not _an(settings):
        raise HTTPException(status_code=409, detail="Not active")


def _inhalt(request: InhaltRequest) -> um.Inhalt:
    inhalt = request.inhalt()
    try:
        um.pruefen(inhalt)
    except um.UngueltigerInhalt as e:
        raise HTTPException(status_code=422, detail=e.antworttext)
    return inhalt


def _konflikt(detail: str, **mehr) -> JSONResponse:
    return JSONResponse(status_code=409, content={"detail": detail, **mehr})


@admin_router.get("", response_model=StandResponse)
async def stand(
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: UpdateMailService = Depends(get_update_mail_service),
):
    if not _an(settings):
        return StandResponse(aktiv=False, fehlt=[])
    try:
        letzter = await asyncio.to_thread(dienst.letzter_versand)
        ab = await asyncio.to_thread(dienst.naechster_versand_ab)
    except Exception as e:
        logger.error(f"Update-Mail state not read: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")
    return StandResponse(
        aktiv=True,
        fehlt=dienst.fehlt(),
        letzter_versand=(
            LetzterVersand(
                am=letzter.versendet_am,
                betreff=letzter.betreff,
                anzahl=letzter.anzahl,
                fehlgeschlagen=letzter.fehlgeschlagen,
                laeuft=letzter.laeuft and not letzter.abgebrochen,
                abgebrochen=letzter.abgebrochen,
            )
            if letzter
            else None
        ),
        naechster_versand_ab=ab,
    )


@admin_router.get("/empfaenger", response_model=AnzahlResponse)
async def empfaenger(
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: UpdateMailService = Depends(get_update_mail_service),
):
    """Nur die Zahl; Adressen und Kennungen verlassen den Server nie."""
    _schalter_pruefen(settings)
    try:
        anzahl = len(await asyncio.to_thread(dienst.empfaenger))
    except NichtEingerichtet:
        return _konflikt("nicht_eingerichtet", fehlt=dienst.fehlt())
    except Exception as e:
        logger.error(f"Update-Mail recipients not counted: {type(e).__name__}")
        raise HTTPException(status_code=502, detail="Realm nicht erreichbar")
    return AnzahlResponse(anzahl=anzahl)


@admin_router.post("/vorschau", response_model=VorschauResponse)
async def vorschau(
    request: InhaltRequest,
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: UpdateMailService = Depends(get_update_mail_service),
):
    _schalter_pruefen(settings)
    gerendert = dienst.vorschau(_inhalt(request))
    return VorschauResponse(
        betreff=gerendert.betreff, html=gerendert.html, text=gerendert.text
    )


@admin_router.post("/test", status_code=204)
async def testversand(
    request: InhaltRequest,
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: UpdateMailService = Depends(get_update_mail_service),
):
    """Nur an die bestaetigte Adresse des eigenen Kontos; zaehlt nicht als Versand."""
    _schalter_pruefen(settings)
    inhalt = _inhalt(request)
    try:
        await asyncio.to_thread(dienst.testversand, admin_user, inhalt)
    except NichtEingerichtet:
        return _konflikt("nicht_eingerichtet", fehlt=dienst.fehlt())
    except KeineAdresse:
        return _konflikt("keine_adresse")
    except Exception as e:
        logger.error(f"Update-Mail test not sent: {type(e).__name__}")
        raise HTTPException(status_code=502, detail="Nicht verschickt")
    return Response(status_code=204)


@admin_router.post("/versand", status_code=202, response_model=AnzahlResponse)
async def versand(
    request: VersandRequest,
    hintergrund: BackgroundTasks,
    admin_user: str = Depends(require_admin),
    settings: Settings = Depends(get_settings),
    dienst: UpdateMailService = Depends(get_update_mail_service),
):
    """
    An alle mit Einwilligung und bestaetigter Adresse, hoechstens alle 28 Tage. Die
    Antwort kommt, sobald der Versand angelegt ist; verschickt wird im Hintergrund.
    """
    _schalter_pruefen(settings)
    inhalt = _inhalt(request)
    try:
        vorbereitet = await asyncio.to_thread(
            dienst.versand_vorbereiten, inhalt, request.anzahl
        )
    except NichtEingerichtet:
        return _konflikt("nicht_eingerichtet", fehlt=dienst.fehlt())
    except ZuFrueh:
        ab = await asyncio.to_thread(dienst.naechster_versand_ab)
        return _konflikt("zu_frueh", ab=ab.isoformat() if ab else None)
    except AnzahlGeaendert:
        # Die Seite fragt die Zahl neu und laesst sie neu bestaetigen.
        return _konflikt("anzahl_geaendert")
    except Exception as e:
        logger.error(f"Update-Mail not started: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")
    hintergrund.add_task(dienst.versenden, vorbereitet)
    return JSONResponse(
        status_code=202, content={"anzahl": len(vorbereitet.empfaenger)}
    )
