"""
"Das will ich" (GLOSSARY.md "Das will ich"): Wunsch, selbst Uebungen vorzuschlagen, auf
der leeren Uebungs-Seite.

- ``GET    /api/v1/uebung-wunsch/stand``: ohne Anmeldung (die App fragt ihn von selbst),
  200; 500 nur, wenn die Datenbank nicht zu lesen ist. Die Zahl erst ab ``ZAHL_AB``, darunter null; ``meine`` nur mit Anmeldung.
- ``PUT    /api/v1/uebung-wunsch``: die eigene Stimme setzen. 404, solange das
  Einreichen (Schalter ``uebung_einreichen``) fuer die Person wirkt: Dann ist das
  Vorschlagen gebaut und es werden keine Stimmen mehr gesammelt.
- ``DELETE /api/v1/uebung-wunsch``: zuruecknehmen.
- ``DELETE /api/v1/moderation/uebung-wuensche``: alle Stimmen loeschen, nur Admins.

Ohne Art.-9-Einwilligung: Die Stimme ist kein Beitrag und aeussert keine Haltung
(Fachfrage im PR).
"""

from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import get_settings, require_admin, require_user
from repositories import uebung_wunsch_repository
from services.anzeigename_service import angemeldet
from services.schalter_service import schalter_wirksam
from services.uebung_einreichung_service import SCHALTER as EINREICHEN_SCHALTER

logger = get_logger(__name__)

router = APIRouter()
admin_router = APIRouter()

# So viele Stimmen braucht es, bis die Zahl gezeigt wird (Maintainer 22.12.2026)
ZAHL_AB = 5


class Stand(BaseModel):
    angemeldet: bool = False
    meine: bool = False
    # Erst ab ZAHL_AB, darunter null
    anzahl: Optional[int] = None


def _stand(person: Optional[str]) -> Stand:
    repo = uebung_wunsch_repository.get_uebung_wunsch_repository()
    da = angemeldet(person)
    anzahl = repo.anzahl()
    return Stand(
        angemeldet=da,
        meine=da and repo.hat(person),
        anzahl=anzahl if anzahl >= ZAHL_AB else None,
    )


@router.get("/stand", response_model=Stand)
def stand(x_user: Optional[str] = Header(None, alias="X-User")) -> Stand:
    try:
        return _stand(x_user)
    except Exception as e:
        # Ohne Datenbank kein Knopf (die App zeigt dann nur "Mitschreiben")
        logger.warning(f"Uebung wish state not read: {type(e).__name__}")
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


def _aendern(person: str, setzen: bool) -> Stand:
    try:
        repo = uebung_wunsch_repository.get_uebung_wunsch_repository()
        if setzen:
            repo.setzen(person)
        else:
            repo.zuruecknehmen(person)
        return _stand(person)
    except Exception as e:
        logger.error(
            f"Uebung wish of {log_pseudonym(person)} not saved: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@router.put("", response_model=Stand)
def setzen(
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
) -> Stand:
    if schalter_wirksam(EINREICHEN_SCHALTER, settings):
        raise HTTPException(status_code=404, detail="Not found")
    return _aendern(current_user, True)


@router.delete("", response_model=Stand)
def zuruecknehmen(current_user: str = Depends(require_user)) -> Stand:
    return _aendern(current_user, False)


class Geloescht(BaseModel):
    geloescht: int


@admin_router.delete("", response_model=Geloescht)
def alle_loeschen(admin_user: str = Depends(require_admin)) -> Geloescht:
    try:
        repo = uebung_wunsch_repository.get_uebung_wunsch_repository()
        geloescht = repo.alle_loeschen()
    except Exception as e:
        logger.error(f"Uebung wishes not deleted: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    logger.info(f"{geloescht} uebung wishes deleted by {log_pseudonym(admin_user)}")
    return Geloescht(geloescht=geloescht)
