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

Je Auftrag und Antrag steht, ob die Person ihre Texte selbst durchgesehen und den Rest
bestaetigt hat (services/eigene_inhalte_service.py). Ohne gueltige Bestaetigung sieht
ein Admin die Texte hier vollstaendig, loescht einzelne ganz und fuehrt erst danach
aus (``durchgesehen``).
"""

import asyncio
import uuid
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import require_admin
from dtos.eigene_inhalte import EigeneInhalteResponse, SchluesselDto, als_antwort
from repositories import eigene_inhalte_repository, loeschantrag_repository
from repositories.loeschantrag_repository import FRIST_TAGE as ANTRAG_FRIST_TAGE
from services import eigene_inhalte_service, loeschauftrag_service
from services.eigene_inhalte_service import (
    FremderInhalt,
    Pruefstand,
    bleibt_an_der_person,
)
from services.loeschauftrag_service import (
    AuftragErledigt,
    AuftragUnbekannt,
    StandGeaendert,
)

logger = get_logger(__name__)

router = APIRouter()

# Kennzeichen fuer das Frontend: anders als "schon erledigt" erneut ausfuehren
STAND_GEAENDERT = "loeschauftrag_stand_geaendert"
# Keine gueltige Bestaetigung und nicht als durchgesehen erklaert
DURCHSICHT_FEHLT = "loeschauftrag_durchsicht_fehlt"
# Nach einer neuen Einwilligung angelegt: erfasst der Auftrag nicht
BLEIBT_AN_DER_PERSON = "loeschauftrag_bleibt_an_der_person"
# So kurz vor dem Loeschantrag darf die Bestaetigung liegen: Die App bestaetigt und
# stellt gleich danach den Antrag; Aelteres gehoert nicht zu ihm
BESTAETIGUNG_VOR_ANTRAG = timedelta(days=1)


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
    # Die Person hat ihre Texte gesehen und den Rest bestaetigt; None: von Hand
    bestaetigt_am: Optional[datetime] = None
    # Texte, die seither neu oder geaendert sind: auch dann von Hand
    neu_seit_bestaetigung: int = 0
    # Ganz geloeschte Texte, von der Person und von Admins
    geloescht: int = 0


class LoeschantragResponse(BaseModel):
    id: uuid.UUID
    user_id: str
    anzeigename: Optional[str]
    beantragt_am: datetime
    frist: datetime
    ueberfaellig: bool
    bestaetigt_am: Optional[datetime] = None
    neu_seit_bestaetigung: int = 0
    geloescht: int = 0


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


async def _antrag_stand(antrag) -> Pruefstand:
    return await _pruefstand(
        antrag.user_id, "konto", seit=antrag.beantragt_am - BESTAETIGUNG_VOR_ANTRAG
    )


def _eigene():
    return eigene_inhalte_service.get_eigene_inhalte_service()


def _vermerke():
    return eigene_inhalte_repository.get_eigene_inhalte_repository()


async def _pruefstand(
    user_id: str,
    anlass: str,
    seit: Optional[datetime] = None,
    vor: Optional[datetime] = None,
) -> Pruefstand:
    """Nicht lesbar heisst: nicht bestaetigt, also durchsehen."""
    try:
        return await _eigene().pruefstand(user_id, anlass, seit=seit, vor=vor)
    except Exception as e:
        logger.error(f"Confirmation not read: {type(e).__name__}", exc_info=True)
        return Pruefstand(None, 0, 0)


def _admin_zahl(auftrag_id: uuid.UUID) -> int:
    try:
        return _vermerke().admin_zahl(auftrag_id)
    except Exception as e:
        logger.error(f"Deletion count not read: {type(e).__name__}", exc_info=True)
        return 0


async def _stand_felder(auftrag_id: uuid.UUID, pruef: Pruefstand) -> Dict[str, object]:
    zahl = await asyncio.to_thread(_admin_zahl, auftrag_id)
    return dict(
        bestaetigt_am=pruef.bestaetigt_am,
        neu_seit_bestaetigung=pruef.neu,
        geloescht=pruef.geloescht + zahl,
    )


def _vermerken(
    auftrag_id: uuid.UUID, user_id: str, anlass: str, pruef: Pruefstand
) -> None:
    """Vermerk ohne Person; scheitert er, ist der Auftrag trotzdem ausgefuehrt."""
    try:
        repository = _vermerke()
        repository.vermerken(
            anlass,
            "bestaetigt" if pruef.gilt else "durchgesehen",
            pruef.geloescht + repository.admin_zahl(auftrag_id),
            auftrag_id,
        )
        repository.stand_leeren(user_id, anlass)
    except Exception as e:
        logger.error(f"Deletion note not written: {type(e).__name__}", exc_info=True)


def _anzeigenamen(kennungen: List[str]) -> Dict[str, str]:
    if not kennungen:
        return {}
    from repositories.user_repository import get_user_repository

    return get_user_repository().anzeigenamen(kennungen)


async def _loeschantraege() -> List[LoeschantragResponse]:
    antraege = await asyncio.to_thread(_antraege().offene)
    namen = await asyncio.to_thread(_anzeigenamen, [a.user_id for a in antraege])
    jetzt = datetime.now(timezone.utc)
    return [
        LoeschantragResponse(
            id=a.id,
            user_id=a.user_id,
            anzeigename=namen.get(a.user_id),
            beantragt_am=a.beantragt_am,
            frist=a.frist,
            ueberfaellig=a.frist < jetzt,
            **await _stand_felder(a.id, await _antrag_stand(a)),
        )
        for a in antraege
    ]


@router.get("", response_model=OffeneAuftraegeResponse)
async def offene_auftraege(
    admin_user: str = Depends(require_admin),
) -> OffeneAuftraegeResponse:
    try:
        dienst = _service()
        auftraege = await asyncio.to_thread(dienst.offene)
    except Exception as e:
        logger.error(
            f"Loeschauftraege nicht gelesen: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    # Eigener Versuch: Ein Fehler bei den Antraegen nimmt die Auftraege (Frist sieben
    # Tage) nicht mit; die Admin-Seite sagt dann, dass die Antraege fehlen.
    antraege_fehler = False
    try:
        antraege = await _loeschantraege()
    except Exception as e:
        logger.error(f"Loeschantraege nicht gelesen: {type(e).__name__}", exc_info=True)
        antraege, antraege_fehler = [], True
    eintraege = [
        OffenerAuftragResponse(
            **vars(a),
            **await _stand_felder(
                a.id,
                await _pruefstand(
                    a.user_id,
                    "widerruf",
                    seit=a.widerrufen_am,
                    vor=a.neu_eingewilligt_am,
                ),
            ),
        )
        for a in auftraege
    ]
    return OffeneAuftraegeResponse(
        frist_tage=dienst.frist_tage,
        auftraege=eintraege,
        loeschantraege=antraege,
        antraege_fehler=antraege_fehler,
    )


class DurchsichtRequest(BaseModel):
    # Der Admin hat alle Texte der Person durchgesehen
    durchgesehen: bool = False


def _antrag(antrag_id: uuid.UUID):
    return next((a for a in _antraege().offene() if a.id == antrag_id), None)


@router.post("/antraege/{antrag_id}/erledigt", status_code=204)
async def antrag_erledigt(
    antrag_id: uuid.UUID,
    anfrage: Optional[DurchsichtRequest] = None,
    admin_user: str = Depends(require_admin),
) -> None:
    """
    Nach der Loeschung von Hand (Loeschkonzept): den Antrag erledigen. Es bleibt ein
    Nachweis ohne Kennung mit neuer ID; ein zweiter Klick findet ihn nicht mehr (404).
    Ohne gueltige Bestaetigung der Person nur mit ``durchgesehen`` (409).
    """
    try:
        antrag = await asyncio.to_thread(_antrag, antrag_id)
        if antrag is None:
            raise HTTPException(status_code=404, detail="Löschantrag nicht gefunden")
        pruef = await _antrag_stand(antrag)
        if not pruef.gilt and not (anfrage and anfrage.durchgesehen):
            raise HTTPException(status_code=409, detail=DURCHSICHT_FEHLT)
        entfernt = await asyncio.to_thread(_antraege().erledigen, antrag_id)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(
            f"Loeschantrag {antrag_id} nicht erledigt: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if not entfernt:
        raise HTTPException(status_code=404, detail="Löschantrag nicht gefunden")
    await asyncio.to_thread(_vermerken, antrag_id, antrag.user_id, "konto", pruef)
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
        antrag = _antrag(antrag_id)
        entfernt = _antraege().zurueckziehen(antrag_id)
        if entfernt and antrag is not None:
            _vermerke().bestaetigung_loeschen(antrag.user_id, "konto")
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
async def ausfuehren(
    auftrag_id: uuid.UUID,
    anfrage: Optional[DurchsichtRequest] = None,
    admin_user: str = Depends(require_admin),
) -> AusfuehrungResponse:
    try:
        auftrag = await asyncio.to_thread(_service().offener, auftrag_id)
        pruef = await _pruefstand(
            auftrag.user_id,
            "widerruf",
            seit=auftrag.widerrufen_am or auftrag.angelegt_am,
            vor=auftrag.obergrenze,
        )
        if not pruef.gilt and not (anfrage and anfrage.durchgesehen):
            raise HTTPException(status_code=409, detail=DURCHSICHT_FEHLT)
        ergebnis = await asyncio.to_thread(_service().ausfuehren, auftrag_id)
    except HTTPException:
        raise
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
    await asyncio.to_thread(_vermerken, auftrag_id, auftrag.user_id, "widerruf", pruef)
    logger.info(
        f"Loeschauftrag {auftrag_id} ausgefuehrt von {log_pseudonym(admin_user)}: "
        f"{ergebnis.beitraege} Beitraege anonymisiert, {ergebnis.einwuerfe} Einwuerfe "
        f"geloescht, {ergebnis.saetze} Saetze mit Platzhalter"
    )
    return AusfuehrungResponse(**vars(ergebnis))


async def _auftrag_person(auftrag_id: uuid.UUID):
    """Kennung und Obergrenze eines offenen Auftrags."""
    try:
        auftrag = await asyncio.to_thread(_service().offener, auftrag_id)
    except (AuftragUnbekannt, AuftragErledigt):
        raise HTTPException(status_code=404, detail="Löschauftrag nicht gefunden")
    return auftrag.user_id, auftrag.obergrenze


async def _antrag_person(antrag_id: uuid.UUID):
    antrag = await asyncio.to_thread(_antrag, antrag_id)
    if antrag is None:
        raise HTTPException(status_code=404, detail="Löschantrag nicht gefunden")
    return antrag.user_id, None


async def _inhalte(person, auftrag_id: uuid.UUID) -> EigeneInhalteResponse:
    try:
        user_id, obergrenze = await person(auftrag_id)
        return als_antwort(await _eigene().liste(user_id), obergrenze)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(
            f"Content of order {auftrag_id} not read: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


async def _inhalt_loeschen(
    person, auftrag_id: uuid.UUID, anfrage: SchluesselDto, admin_user: str
) -> None:
    try:
        user_id, obergrenze = await person(auftrag_id)
        schluessel = (anfrage.art, anfrage.id)
        eintraege = None
        if obergrenze:
            eintraege = await _eigene().liste(user_id)
            if any(
                e.schluessel == schluessel and bleibt_an_der_person(e, obergrenze)
                for e in eintraege
            ):
                raise HTTPException(status_code=409, detail=BLEIBT_AN_DER_PERSON)
        ergebnis = await _eigene().loeschen(user_id, [schluessel], eintraege)
        if ergebnis.fehlgeschlagen:
            raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
        if ergebnis.geloescht:
            await asyncio.to_thread(_vermerke().admin_zaehlen, auftrag_id)
    except HTTPException:
        raise
    except FremderInhalt:
        raise HTTPException(status_code=403, detail="Kein Text dieser Person")
    except Exception as e:
        logger.error(
            f"Content of order {auftrag_id} not deleted: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(
        f"{ergebnis.geloescht} texts of order {auftrag_id} deleted by "
        f"{log_pseudonym(admin_user)}"
    )


@router.get("/{auftrag_id}/inhalte", response_model=EigeneInhalteResponse)
async def auftrag_inhalte(
    auftrag_id: uuid.UUID, admin_user: str = Depends(require_admin)
) -> EigeneInhalteResponse:
    return await _inhalte(_auftrag_person, auftrag_id)


@router.post("/{auftrag_id}/inhalte/loeschen", status_code=204)
async def auftrag_inhalt_loeschen(
    auftrag_id: uuid.UUID,
    anfrage: SchluesselDto,
    admin_user: str = Depends(require_admin),
) -> None:
    await _inhalt_loeschen(_auftrag_person, auftrag_id, anfrage, admin_user)


@router.get("/antraege/{antrag_id}/inhalte", response_model=EigeneInhalteResponse)
async def antrag_inhalte(
    antrag_id: uuid.UUID, admin_user: str = Depends(require_admin)
) -> EigeneInhalteResponse:
    return await _inhalte(_antrag_person, antrag_id)


@router.post("/antraege/{antrag_id}/inhalte/loeschen", status_code=204)
async def antrag_inhalt_loeschen(
    antrag_id: uuid.UUID,
    anfrage: SchluesselDto,
    admin_user: str = Depends(require_admin),
) -> None:
    await _inhalt_loeschen(_antrag_person, antrag_id, anfrage, admin_user)
