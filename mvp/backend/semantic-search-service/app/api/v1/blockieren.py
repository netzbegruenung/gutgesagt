"""
Blockieren (GLOSSARY.md "Blockieren", App-Stores: Apple 1.2, Google Play UGC; Schalter
``blockieren``).

- ``GET  /api/v1/blockieren``: wen ich blockiere, mit Anzeigename, ohne Kennung.
- ``POST /api/v1/blockieren`` mit ``inhalt_id``: die Person hinter einem Beitrag
  blockieren. Die Kennung loest der Dienst selbst auf; sie geht nie an die App.
- ``DELETE /api/v1/blockieren/{id}``: aufheben, nur eigene.

Ohne Schalter 404. Ohne Art.-9-Einwilligung erreichbar: Blockieren schuetzt die Person,
es setzt keine Mitwirkung voraus. Die blockierte Person erfaehrt nichts.
"""

import uuid
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import get_beitrag_laden, get_settings, require_user
from repositories import blockierung_repository
from services.anzeigename_service import (
    EHEMALIGE_PERSON_KENNUNG,
    angemeldet,
    get_anzeigename_service,
)
from services.beitrag_laden import BeitragLader, BeitragUnlesbar
from services.blockieren_service import ausblendbar
from services.schalter_service import schalter_wirksam

logger = get_logger(__name__)

router = APIRouter()


class BlockiertResponse(BaseModel):
    id: uuid.UUID
    # Anzeigename wie an Beitraegen; ohne gespeicherten Namen None ("Mitglied")
    name: Optional[str] = None
    angelegt_am: datetime


class BlockiertListe(BaseModel):
    blockiert: List[BlockiertResponse]


class BlockierenAnfrage(BaseModel):
    # Der Beitrag, an dem die Person blockiert wird; die Kennung kennt nur der Dienst.
    inhalt_id: uuid.UUID


def _repository(
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
) -> blockierung_repository.BlockierungRepository:
    """Ohne Schalter 404, ohne die Datenbank zu fragen."""
    if not schalter_wirksam("blockieren", settings):
        raise HTTPException(status_code=404, detail="Not found")
    return blockierung_repository.get_blockierung_repository()


def _namen(kennungen) -> dict:
    try:
        return get_anzeigename_service().namen(kennungen)
    except Exception as e:
        logger.warning(f"Namen fuer Blockierte fehlen: {type(e).__name__}")
        return {}


@router.get("", response_model=BlockiertListe)
def liste(
    current_user: str = Depends(require_user),
    repo=Depends(_repository),
) -> BlockiertListe:
    try:
        eintraege = repo.liste(current_user)
    except Exception as e:
        logger.error(
            f"Blockierte von {log_pseudonym(current_user)} nicht gelesen: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    namen = _namen(e.blockiert for e in eintraege)
    return BlockiertListe(
        blockiert=[
            BlockiertResponse(
                id=e.id, name=namen.get(e.blockiert), angelegt_am=e.angelegt_am
            )
            for e in eintraege
        ]
    )


@router.post("", response_model=BlockiertResponse, status_code=201)
async def blockieren(
    anfrage: BlockierenAnfrage,
    current_user: str = Depends(require_user),
    repo=Depends(_repository),
    laden: BeitragLader = Depends(get_beitrag_laden),
) -> BlockiertResponse:
    try:
        beitrag = await laden(anfrage.inhalt_id)
    except BeitragUnlesbar:
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    typ = getattr(getattr(beitrag, "content_type", None), "value", None)
    if beitrag is None or not ausblendbar(typ):
        # Posts und Bilder sind anonym: Blockieren wuerde den Namen dahinter nennen
        raise HTTPException(status_code=404, detail="Beitrag nicht gefunden.")
    person = getattr(beitrag, "original_author", None)
    if not angemeldet(person):
        raise HTTPException(status_code=404, detail="Beitrag nicht gefunden.")
    if person == current_user:
        raise HTTPException(
            status_code=422, detail="Sich selbst blockieren geht nicht."
        )
    if person.startswith(EHEMALIGE_PERSON_KENNUNG):
        # Platzhalter geloeschter Personen: niemand mehr, den man blockieren koennte
        raise HTTPException(status_code=422, detail="Diese Person gibt es nicht mehr.")
    try:
        eintrag = repo.blockieren(current_user, person)
    except Exception as e:
        logger.error(
            f"Blockieren fuer {log_pseudonym(current_user)} gescheitert: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return BlockiertResponse(
        id=eintrag.id,
        name=_namen([person]).get(person),
        angelegt_am=eintrag.angelegt_am,
    )


@router.delete("/{blockierung_id}", status_code=204)
def aufheben(
    blockierung_id: uuid.UUID,
    current_user: str = Depends(require_user),
    repo=Depends(_repository),
) -> Response:
    try:
        weg = repo.aufheben(current_user, blockierung_id)
    except Exception as e:
        logger.error(
            f"Aufheben fuer {log_pseudonym(current_user)} gescheitert: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if not weg:
        raise HTTPException(status_code=404, detail="Nicht gefunden.")
    return Response(status_code=204)
