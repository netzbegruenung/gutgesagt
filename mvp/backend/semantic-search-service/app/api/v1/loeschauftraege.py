"""
Loeschauftraege nach dem Widerruf der Art.-9-Einwilligung (GLOSSARY.md
"Loeschauftrag", DSFA R9b), nur fuer Admins: offene Auftraege mit Frist lesen und
den Loeschablauf fuer einen Auftrag ausfuehren. Ablauf:
services/loeschauftrag_service.py.

Dazu die Loeschantraege (GLOSSARY.md "Loeschantrag"): Personen, die in der App die
Loeschung ihres Kontos beantragt haben (api/v1/konto.py). Sie stehen in derselben
Antwort, damit Liste, Zahl am Umschalter und "Zu tun" ohne eigene Abfrage nachladen.
Ausfuehren ist hier Handarbeit nach dem Loeschkonzept; "Erledigt" entfernt den Antrag.
"Zurueckgezogen" (die Person hat per Mail zurueckgezogen) laesst nur den Tag stehen.
"""

import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import require_admin
from repositories import loeschantrag_repository
from repositories.loeschantrag_repository import FRIST_TAGE as ANTRAG_FRIST_TAGE
from services import loeschauftrag_service
from services.loeschauftrag_service import (
    AuftragErledigt,
    AuftragUnbekannt,
    StandGeaendert,
)

logger = get_logger(__name__)

router = APIRouter()

# Kennzeichen fuer das Frontend: anders als "schon erledigt" erneut ausfuehren
STAND_GEAENDERT = "loeschauftrag_stand_geaendert"


class OffenerAuftragResponse(BaseModel):
    id: uuid.UUID
    # Admins sehen die Kennung (Glossar "Kennung"), dazu den Anzeigenamen, falls es ihn gibt
    user_id: str
    anzeigename: Optional[str]
    # Juengster Widerruf; widerruft die Person nach einer neuen Einwilligung erneut,
    # bleibt es bei einem offenen Auftrag
    widerrufen_am: datetime
    angelegt_am: datetime
    frist: datetime
    ueberfaellig: bool
    # Neue Einwilligung nach dem juengsten Widerruf: was ab da kam, bleibt
    neu_eingewilligt_am: Optional[datetime]


class LoeschantragResponse(BaseModel):
    id: uuid.UUID
    user_id: str
    anzeigename: Optional[str]
    beantragt_am: datetime
    frist: datetime
    ueberfaellig: bool


class OffeneAuftraegeResponse(BaseModel):
    frist_tage: int
    auftraege: List[OffenerAuftragResponse]
    # Konto loeschen in der App; aeltere Frontends lesen das Feld nicht
    antrag_frist_tage: int = ANTRAG_FRIST_TAGE
    loeschantraege: List[LoeschantragResponse] = []
    # Die Antraege liessen sich nicht lesen; die Auftraege stehen trotzdem da.
    antraege_fehler: bool = False


class AusfuehrungResponse(BaseModel):
    beitraege: int
    einwuerfe: int
    saetze: int


def _service():
    return loeschauftrag_service.get_loeschauftrag_service()


def _antraege():
    return loeschantrag_repository.get_loeschantrag_repository()


def _anzeigenamen(kennungen: List[str]) -> Dict[str, str]:
    if not kennungen:
        return {}
    from repositories.user_repository import get_user_repository

    return get_user_repository().anzeigenamen(kennungen)


def _loeschantraege() -> List[LoeschantragResponse]:
    antraege = _antraege().offene()
    namen = _anzeigenamen([a.user_id for a in antraege])
    jetzt = datetime.now(timezone.utc)
    return [
        LoeschantragResponse(
            id=a.id,
            user_id=a.user_id,
            anzeigename=namen.get(a.user_id),
            beantragt_am=a.beantragt_am,
            frist=a.frist,
            ueberfaellig=a.frist < jetzt,
        )
        for a in antraege
    ]


@router.get("", response_model=OffeneAuftraegeResponse)
def offene_auftraege(
    admin_user: str = Depends(require_admin),
) -> OffeneAuftraegeResponse:
    try:
        dienst = _service()
        auftraege = dienst.offene()
    except Exception as e:
        logger.error(
            f"Loeschauftraege nicht gelesen: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    # Eigener Versuch: Ein Fehler bei den Antraegen nimmt die Auftraege (Frist sieben
    # Tage) nicht mit; die Admin-Seite sagt dann, dass die Antraege fehlen.
    antraege_fehler = False
    try:
        antraege = _loeschantraege()
    except Exception as e:
        logger.error(f"Loeschantraege nicht gelesen: {type(e).__name__}", exc_info=True)
        antraege, antraege_fehler = [], True
    return OffeneAuftraegeResponse(
        frist_tage=dienst.frist_tage,
        auftraege=[OffenerAuftragResponse(**vars(a)) for a in auftraege],
        loeschantraege=antraege,
        antraege_fehler=antraege_fehler,
    )


@router.post("/antraege/{antrag_id}/erledigt", status_code=204)
def antrag_erledigt(
    antrag_id: uuid.UUID,
    admin_user: str = Depends(require_admin),
) -> None:
    """
    Nach der Loeschung von Hand (Loeschkonzept): den Antrag erledigen. Es bleibt ein
    Nachweis ohne Kennung mit neuer ID; ein zweiter Klick findet ihn nicht mehr (404).
    """
    try:
        entfernt = _antraege().erledigen(antrag_id)
    except Exception as e:
        logger.error(
            f"Loeschantrag {antrag_id} nicht erledigt: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if not entfernt:
        raise HTTPException(status_code=404, detail="Löschantrag nicht gefunden")
    logger.info(f"Loeschantrag {antrag_id} erledigt von {log_pseudonym(admin_user)}")


@router.post("/antraege/{antrag_id}/zurueckgezogen", status_code=204)
def antrag_zurueckgezogen(
    antrag_id: uuid.UUID,
    admin_user: str = Depends(require_admin),
) -> None:
    """
    Die Person hat den Antrag per Mail zurueckgezogen: Es bleibt nur "zurueckgezogen am
    <Tag>" ohne Kennung (Jura 10.12.2026); die Mail loescht der Admin danach sofort.
    Ein zweiter Klick findet den Antrag nicht mehr (404).
    """
    try:
        entfernt = _antraege().zurueckziehen(antrag_id)
    except Exception as e:
        logger.error(
            f"Loeschantrag {antrag_id} nicht zurueckgezogen: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if not entfernt:
        raise HTTPException(status_code=404, detail="Löschantrag nicht gefunden")
    # Ohne Antrags-ID, wie beim Anlegen (api/v1/konto.py)
    logger.info(
        f"Loeschantrag zurueckgezogen, vermerkt von {log_pseudonym(admin_user)}"
    )


@router.post("/{auftrag_id}/ausfuehren", response_model=AusfuehrungResponse)
def ausfuehren(
    auftrag_id: uuid.UUID,
    admin_user: str = Depends(require_admin),
) -> AusfuehrungResponse:
    try:
        ergebnis = _service().ausfuehren(auftrag_id)
    except AuftragUnbekannt:
        raise HTTPException(status_code=404, detail="Löschauftrag nicht gefunden")
    except AuftragErledigt:
        raise HTTPException(status_code=409, detail="Löschauftrag ist schon erledigt")
    except StandGeaendert:
        # Widerruf oder neue Einwilligung waehrend der Ausfuehrung: Auftrag offen, der
        # naechste Klick nimmt den neuen Stand (Qdrant-Teil ist wiederholbar).
        raise HTTPException(status_code=409, detail=STAND_GEAENDERT)
    except Exception as e:
        logger.error(
            f"Loeschauftrag {auftrag_id} nicht ausgefuehrt: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(
        f"Loeschauftrag {auftrag_id} ausgefuehrt von {log_pseudonym(admin_user)}: "
        f"{ergebnis.beitraege} Beitraege anonymisiert, {ergebnis.einwuerfe} Einwuerfe "
        f"geloescht, {ergebnis.saetze} Saetze mit Platzhalter"
    )
    return AusfuehrungResponse(**vars(ergebnis))
