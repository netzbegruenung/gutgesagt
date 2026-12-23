"""
Konto loeschen in der App (GLOSSARY.md "Loeschantrag", App-Stores: Apple 5.1.1(v),
Play "Kontoloeschung"): Die Person beantragt die Loeschung, ein Admin fuehrt den
Ablauf des Loeschkonzepts binnen eines Monats aus (docs/LOESCHKONZEPT.md, "Konto
loeschen in der App"). Die Liste der Admins steht unter
/api/v1/moderation/loeschauftraege (api/v1/loeschauftraege.py).

Ohne Art.-9-Einwilligung und ohne Schalter erreichbar: Loeschen geht immer.
"""

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import require_user
from repositories import eigene_inhalte_repository, loeschantrag_repository

logger = get_logger(__name__)

router = APIRouter()


class LoeschantragStand(BaseModel):
    beantragt: bool
    beantragt_am: Optional[datetime] = None
    frist: Optional[datetime] = None


class LoeschantragAnfrage(BaseModel):
    # Die Rueckfrage in der App ist bestaetigt; ohne lehnt der Dienst ab (422), damit
    # kein versehentlicher Aufruf ein Konto zur Loeschung anmeldet.
    bestaetigt: bool
    # Schritt "Was soll ganz weg?" uebersprungen: Eine fruehere Bestaetigung gilt
    # nicht, ein Admin sieht die Texte von Hand durch
    ohne_auswahl: bool = False


def _bestaetigungen():
    return eigene_inhalte_repository.get_eigene_inhalte_repository()


def _repository():
    return loeschantrag_repository.get_loeschantrag_repository()


@router.get("/loeschantrag", response_model=LoeschantragStand)
def stand(user_id: str = Depends(require_user)) -> LoeschantragStand:
    try:
        antrag = _repository().stand(user_id)
    except Exception as e:
        logger.error(f"Loeschantrag nicht gelesen: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if antrag is None:
        return LoeschantragStand(beantragt=False)
    return LoeschantragStand(
        beantragt=True, beantragt_am=antrag.beantragt_am, frist=antrag.frist
    )


@router.post("/loeschantrag", response_model=LoeschantragStand, status_code=201)
def beantragen(
    anfrage: LoeschantragAnfrage, user_id: str = Depends(require_user)
) -> LoeschantragStand:
    if not anfrage.bestaetigt:
        raise HTTPException(status_code=422, detail="Löschung nicht bestätigt")
    try:
        if anfrage.ohne_auswahl:
            _bestaetigungen().bestaetigung_loeschen(user_id, "konto")
        antrag = _repository().beantragen(user_id)
    except Exception as e:
        logger.error(f"Loeschantrag nicht angelegt: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    # Ohne Antrags-ID und Frist: sonst liesse sich der Nachweis ueber die Tage dem
    # Pseudonym zuordnen (Jura 10.12.2026)
    logger.info(f"Loeschantrag angelegt von {log_pseudonym(user_id)}")
    return LoeschantragStand(
        beantragt=True, beantragt_am=antrag.beantragt_am, frist=antrag.frist
    )
