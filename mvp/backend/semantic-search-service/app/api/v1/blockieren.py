"""
Blockieren (GLOSSARY.md "Blockieren", App-Stores: Apple 1.2, Google Play UGC; Schalter
``blockieren``).

- ``GET  /api/v1/blockieren``: wen ich blockiere, mit Anzeigename, ohne Kennung.
- ``POST /api/v1/blockieren`` mit ``inhalt_id``: die Person hinter einem Beitrag
  blockieren. Die Kennung loest der Dienst selbst auf; sie geht nie an die App. Mit
  ``sichtbar`` (die Beitraege, die die Seite gerade zeigt) nennt die Antwort unter
  ``ausblenden``, welche davon auch von ihr sind: Die App blendet sie sofort aus, statt
  erst beim naechsten Laden. Der Dienst prueft jede genannte ID, nicht nur gezeigte: Er
  sagt damit fuer Kommentare und Texte, ob sie von der eben blockierten Person sind. Das
  steht dort ohnehin als Name; Posts und Bilder (anonym) nennt er nie.
- ``DELETE /api/v1/blockieren/{id}``: aufheben, nur eigene.
- ``GET  /api/v1/blockieren/datenschutz``: ohne Anmeldung, ob der Absatz der DSE steht
  (Schalter an oder Eintraege gespeichert), wie bei der Merkliste.

Ohne Schalter 404. Ohne Art.-9-Einwilligung erreichbar: Blockieren schuetzt die Person,
es setzt keine Mitwirkung voraus. Die blockierte Person erfaehrt nichts.
"""

import asyncio
import uuid
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import (
    get_beitrag_laden,
    get_settings,
    get_statement_service,
    require_user,
)
from repositories import blockierung_repository
from services.anzeigename_service import (
    EHEMALIGE_PERSON_KENNUNG,
    angemeldet,
    get_anzeigename_service,
)
from services.beitrag_laden import BeitragLader, BeitragUnlesbar
from services.blockieren_service import ausblendbar
from services.content.statement_service import StatementService
from services.schalter_service import schalter_wirksam

logger = get_logger(__name__)

router = APIRouter()


class BlockiertResponse(BaseModel):
    id: uuid.UUID
    # Anzeigename wie an Beitraegen; ohne gespeicherten Namen None ("Mitglied")
    name: Optional[str] = None
    angelegt_am: datetime


class BlockiertNeuResponse(BlockiertResponse):
    # Von den Beitraegen aus ``sichtbar`` die der blockierten Person, mit ``inhalt_id``
    ausblenden: List[uuid.UUID] = []


# So viele Beitraege prueft ein Aufruf hoechstens; weitere fallen beim naechsten Laden weg.
SICHTBAR_HOECHSTENS = 200


class BlockiertListe(BaseModel):
    blockiert: List[BlockiertResponse]


class BlockierenAnfrage(BaseModel):
    # Der Beitrag, an dem die Person blockiert wird; die Kennung kennt nur der Dienst.
    inhalt_id: uuid.UUID
    # Die Beitraege, die die Seite gerade zeigt (nur IDs); leer: nur ``inhalt_id``
    sichtbar: List[uuid.UUID] = Field(default=[], max_length=SICHTBAR_HOECHSTENS)


class DatenschutzResponse(BaseModel):
    aktiv: bool
    # Ob irgendeine Blockierung gespeichert ist
    gespeichert: bool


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


@router.get("/datenschutz", response_model=DatenschutzResponse)
async def datenschutz(settings: Settings = Depends(get_settings)):
    """
    Fuer die Datenschutzerklaerung, ohne Anmeldung: Der Absatz zum Blockieren steht,
    solange der Schalter an ist oder Eintraege gespeichert sind (wie bei der Merkliste):
    Nach dem Ausschalten bleiben sie bis zum Leeren (blockierungen_leeren.py). Kein
    Personenbezug, nur zwei Wahrheitswerte. Kann die Datenbank nicht antworten, gilt
    "gespeichert": lieber ein Absatz zu viel als einer zu wenig.
    """
    if schalter_wirksam("blockieren", settings):
        return DatenschutzResponse(aktiv=True, gespeichert=True)
    try:
        gespeichert = await asyncio.to_thread(
            blockierung_repository.get_blockierung_repository().gibt_eintraege
        )
    except Exception as e:
        logger.warning(f"Blockieren privacy state not read: {type(e).__name__}")
        gespeichert = True
    return DatenschutzResponse(aktiv=False, gespeichert=gespeichert)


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


async def _auch_von(
    person: str, ids: List[uuid.UUID], statement_service: StatementService
) -> List[uuid.UUID]:
    """Welche der Beitraege auch von der Person sind (ohne Posts und Bilder)."""
    if not ids:
        return []
    try:
        autoren = await statement_service.antworten_mit_autor(ids)
    except Exception as e:
        # Dann verschwinden sie erst beim naechsten Laden.
        logger.warning(f"Weitere Beitraege nicht geprueft: {type(e).__name__}")
        return []
    return [
        i
        for i in ids
        if i in autoren
        and autoren[i][1] == person
        and ausblendbar(autoren[i][0].content_type)
    ]


@router.post("", response_model=BlockiertNeuResponse, status_code=201)
async def blockieren(
    anfrage: BlockierenAnfrage,
    current_user: str = Depends(require_user),
    repo=Depends(_repository),
    laden: BeitragLader = Depends(get_beitrag_laden),
    statement_service: StatementService = Depends(get_statement_service),
) -> BlockiertNeuResponse:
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
    andere = [i for i in dict.fromkeys(anfrage.sichtbar) if i != anfrage.inhalt_id]
    return BlockiertNeuResponse(
        id=eintrag.id,
        name=_namen([person]).get(person),
        angelegt_am=eintrag.angelegt_am,
        ausblenden=[
            anfrage.inhalt_id,
            *await _auch_von(person, andere, statement_service),
        ],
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
