"""
Art.-9-Einwilligung der angemeldeten Person (#489): Stand lesen, einwilligen,
widerrufen. Die Person kommt aus ``X-User``. Was die Einwilligung sperrt:
services/art9_einwilligung_service.py.
"""

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import require_user
from domain.art9_einwilligung import (
    AKTUELLER_WORTLAUT,
    AUSWERTUNG_WORTLAUT,
    WORTLAUT_KENNUNG_MAX,
    WORTLAUTE,
)
from api.v1.nutzungsbedingungen import NbStandResponse, nb_stand
from services.schalter_service import schalter_wirksam
from services import art9_einwilligung_service
from services.abzeichen_service import get_abzeichen_service
from services import haeppchen_punkte_service, rangliste_service, spielgefuehl_service
from services.art9_einwilligung_service import UnbekannterWortlaut, WortlautGiltNicht

logger = get_logger(__name__)

router = APIRouter()


class Wortlaut(BaseModel):
    kennung: str
    text: str


class StandResponse(BaseModel):
    eingewilligt: bool
    # Kennung des Wortlauts, dem die Person zugestimmt hat, auch nach einem Widerruf
    wortlaut: Optional[str]
    # Der Text dazu, auch wenn die App inzwischen einen anderen zeigt
    wortlaut_text: Optional[str] = None
    eingewilligt_am: Optional[datetime]
    widerrufen_am: Optional[datetime]
    # Der Wortlaut, den die App zum Einwilligen zeigt
    aktueller_wortlaut: Wortlaut
    # Zu welchem Wortlaut die Person bewusst ohne Einwilligung weiterging (B2), sonst
    # None; die App fuehrt dann nicht bei jedem Start auf /einwilligung.
    ohne_wortlaut: Optional[str] = None
    # Die Zustimmung zu den Nutzungsbedingungen (api/v1/nutzungsbedingungen.py): Die
    # App fragt beides auf derselben Seite und fuehrt hin, solange eins davon fehlt.
    nutzungsbedingungen: Optional[NbStandResponse] = None


class EinwilligenRequest(BaseModel):
    wortlaut: str = Field(..., max_length=WORTLAUT_KENNUNG_MAX)


def _service():
    return art9_einwilligung_service.get_art9_einwilligung_service()


@router.get("", response_model=StandResponse)
def stand(user_id: str = Depends(require_user)) -> StandResponse:
    try:
        einwilligung = _service().stand(user_id)
        ohne_wortlaut = _service().ohne(user_id)
        nutzungsbedingungen = nb_stand(user_id)
    except Exception as e:
        logger.error(
            f"Art.-9-Einwilligung von {log_pseudonym(user_id)} nicht gelesen: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    # Mit der Einstiegs-Auswertung der Wortlaut, der ihren Zweck nennt.
    kennung = (
        AUSWERTUNG_WORTLAUT
        if schalter_wirksam("mehr_auswertung")
        else AKTUELLER_WORTLAUT
    )
    # Beide unterscheiden sich nur im Zweck der Auswertung. Wer zum einen ohne
    # Einwilligung weiterging, wird wegen des anderen nicht erneut gefragt.
    if ohne_wortlaut in (AKTUELLER_WORTLAUT, AUSWERTUNG_WORTLAUT):
        ohne_wortlaut = kennung
    return StandResponse(
        # Nur eine Einwilligung zu einem geltenden Wortlaut; zu einem frueheren
        # fragt die App neu (domain/art9_einwilligung.py, GELTENDE_WORTLAUTE).
        eingewilligt=einwilligung is not None and einwilligung.zaehlt,
        wortlaut=einwilligung.wortlaut if einwilligung else None,
        wortlaut_text=(WORTLAUTE.get(einwilligung.wortlaut) if einwilligung else None),
        eingewilligt_am=einwilligung.eingewilligt_am if einwilligung else None,
        widerrufen_am=einwilligung.widerrufen_am if einwilligung else None,
        aktueller_wortlaut=Wortlaut(kennung=kennung, text=WORTLAUTE[kennung]),
        ohne_wortlaut=ohne_wortlaut,
        nutzungsbedingungen=nutzungsbedingungen,
    )


@router.post("", status_code=204)
def einwilligen(
    request: EinwilligenRequest, user_id: str = Depends(require_user)
) -> Response:
    try:
        _service().einwilligen(user_id, request.wortlaut)
    except UnbekannterWortlaut:
        raise HTTPException(
            status_code=422, detail="Unbekannter Wortlaut der Einwilligung"
        )
    except WortlautGiltNicht:
        # Etwa ein Tab von gestern mit dem vorigen Wortlaut: /einwilligung laedt dann
        # selbst den aktuellen und bittet, ihn zu lesen (domain/art9_einwilligung.py,
        # GELTENDE_WORTLAUTE).
        raise HTTPException(
            status_code=400, detail="Dieser Wortlaut der Einwilligung gilt nicht mehr"
        )
    except Exception as e:
        logger.error(
            f"Art.-9-Einwilligung von {log_pseudonym(user_id)} nicht gespeichert: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return Response(status_code=204)


@router.post("/ohne", status_code=204)
def ohne_einwilligung_weiter(
    request: EinwilligenRequest, user_id: str = Depends(require_user)
) -> Response:
    """
    Die Person geht bewusst ohne Einwilligung weiter (UX-Review B2): am Konto mit dem
    Wortlaut, der da galt. Eine spaetere Einwilligung hebt das auf.
    """
    try:
        _service().ohne_merken(user_id, request.wortlaut)
    except UnbekannterWortlaut:
        raise HTTPException(
            status_code=422, detail="Unbekannter Wortlaut der Einwilligung"
        )
    except Exception as e:
        logger.error(
            f"Ohne Einwilligung von {log_pseudonym(user_id)} nicht gespeichert: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return Response(status_code=204)


@router.delete("", status_code=204)
def widerrufen(user_id: str = Depends(require_user)) -> Response:
    # Ohne Einwilligung keine Meilensteine: das sichtbare Abzeichen sofort weg, und ein
    # frueheres Ja gilt nicht ueber eine neue Einwilligung hinweg (#351). Zuerst und
    # unabhaengig vom Widerruf: Scheitert eines von beiden, laeuft das andere trotzdem.
    zuruecknehmen_fehlgeschlagen = False
    abzeichen = get_abzeichen_service()
    if abzeichen is not None:
        try:
            abzeichen.zuruecknehmen(user_id)
        except Exception as e:
            zuruecknehmen_fehlgeschlagen = True
            logger.error(
                f"Zustimmung zur Sichtbarkeit von {log_pseudonym(user_id)} nicht zurueckgenommen: {type(e).__name__}",
                exc_info=True,
            )
    # Ebenso die Rangliste (#793): ein frueheres Ja gilt als Nein.
    try:
        rangliste_service.zuruecknehmen(user_id)
    except Exception as e:
        zuruecknehmen_fehlgeschlagen = True
        logger.error(
            f"Einwilligung zur Rangliste von {log_pseudonym(user_id)} nicht zurueckgenommen: {type(e).__name__}",
            exc_info=True,
        )
    # Ebenso das Spielgefuehl: Stufe "rangliste" wird zu "fuer_mich", wie im bisherigen
    # Modell nur die Rangliste zurueckgenommen wird (spielgefuehl_service.zuruecknehmen).
    try:
        spielgefuehl_service.zuruecknehmen(user_id)
    except Exception as e:
        zuruecknehmen_fehlgeschlagen = True
        logger.error(
            f"Spielgefuehl von {log_pseudonym(user_id)} nicht zurueckgenommen: {type(e).__name__}",
            exc_info=True,
        )
    # Geuebte Kontern-Haeppchen (haeppchen_punkte) setzen die Art.-9-Einwilligung voraus
    # und gehen mit ihr
    try:
        haeppchen_punkte_service.vergessen(user_id)
    except Exception as e:
        zuruecknehmen_fehlgeschlagen = True
        logger.error(
            f"Haeppchen von {log_pseudonym(user_id)} nicht geloescht: {type(e).__name__}",
            exc_info=True,
        )
    # Der Widerruf loescht alle Stimmen der Person: Muster-Hinweise aus Zustimmungen
    # (Schalter muster_stimmen) verlieren damit ihre Grundlage und gehen mit.
    try:
        spielgefuehl_service.muster_stimmen_hinweise_vergessen(user_id)
    except Exception as e:
        zuruecknehmen_fehlgeschlagen = True
        logger.error(
            f"Muster-Hinweise aus Zustimmungen von {log_pseudonym(user_id)} nicht geloescht: {type(e).__name__}",
            exc_info=True,
        )
    # Vermerk, Loeschen der Stimmen und Loeschauftrag in einer Transaktion
    # (Art9EinwilligungService.widerrufen): Bei einem Fehler gilt die Einwilligung
    # weiter, und die Person kann erneut widerrufen.
    try:
        _service().widerrufen(user_id)
    except Exception as e:
        logger.error(
            f"Widerruf der Art.-9-Einwilligung von {log_pseudonym(user_id)} nicht gespeichert: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if zuruecknehmen_fehlgeschlagen:
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return Response(status_code=204)
