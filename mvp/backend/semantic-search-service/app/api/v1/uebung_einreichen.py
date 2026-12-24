"""
Uebungen einreichen und freigeben (services/uebung_einreichung_service.py, Schalter
``uebung_einreichen``).

- ``GET  /api/v1/uebung-einreichen/stand``: ohne Anmeldung, immer 200 (die
  Datenschutzerklaerung fragt ihn von selbst).
- ``GET/POST /api/v1/uebung-einreichen``, ``DELETE .../{id}``: die eigenen. Einreichen
  braucht Nutzungsbedingungen und Art.-9-Einwilligung; ohne Schalter 404. Zuruecknehmen
  geht auch bei ausgeschaltetem Schalter.
- ``redaktion_router`` unter ``/api/v1/redaktion/uebungen``: nur Redaktion und Admins.
  Wer eingereicht hat, steht in keiner Antwort, nur ``eigene``.
"""

from datetime import date, datetime
from typing import Any, Callable, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import (
    get_settings,
    require_art9_einwilligung,
    require_redaktion,
    require_user,
)
from domain.cc0_hinweis import Cc0Wortlaut
from repositories.uebung_einreichung_repository import Einreichung
from services.haeppchen_service import HaeppchenUngueltig
from services.schalter_service import schalter_wirksam
from services.uebung_einreichung_service import (
    GRUENDE,
    SCHALTER,
    EigeneUebung,
    EinreichungFehlt,
    EinreichungKonflikt,
    UebungEinreichungService,
    get_uebung_einreichung_service,
)

logger = get_logger(__name__)

router = APIRouter()
redaktion_router = APIRouter()


class Stand(BaseModel):
    aktiv: bool
    # Ob irgendeine Einreichung gespeichert ist (Absatz der Datenschutzerklaerung)
    gespeichert: bool


class Eintrag(BaseModel):
    id: str
    art: str
    inhalt: Dict[str, Any]
    status: str
    # Text des Ablehngrunds
    grund: Optional[str] = None
    eingereicht_am: datetime
    vorgezogen: bool = False
    woche: Optional[date] = None
    eigene: bool = False


class Eigene(BaseModel):
    aktiv: bool
    einreichungen: List[Eintrag] = []


class Listen(BaseModel):
    offen: List[Eintrag]
    schlange: List[Eintrag]
    erschienen: List[Eintrag]
    # Je Liste, wie viele es gibt; gezeigt werden hoechstens 100, den Rest laedt /weitere
    gesamt: Dict[str, int]
    gruende: Dict[str, str]


class Neu(BaseModel):
    art: str
    inhalt: Dict[str, Any]
    cc0_wortlaut: Cc0Wortlaut = None


class Grund(BaseModel):
    grund: str


def _service() -> UebungEinreichungService:
    return get_uebung_einreichung_service()


def _eintrag(e: Einreichung, person: str) -> Eintrag:
    return Eintrag(
        id=e.id,
        art=e.art,
        inhalt=e.inhalt,
        status=e.status,
        grund=GRUENDE.get(e.grund or ""),
        eingereicht_am=e.eingereicht_am,
        vorgezogen=e.vorgezogen,
        woche=e.woche,
        eigene=e.user_id == person,
    )


def _ausfuehren(person: str, was: Callable[[], Any]) -> Any:
    try:
        return was()
    except EinreichungFehlt as e:
        raise HTTPException(status_code=404, detail=e.antworttext)
    except EigeneUebung as e:
        raise HTTPException(status_code=403, detail=e.antworttext)
    except EinreichungKonflikt as e:
        raise HTTPException(status_code=409, detail=e.antworttext)
    except HaeppchenUngueltig as e:
        raise HTTPException(status_code=422, detail=e.antworttext)
    except Exception as e:
        logger.error(
            f"Uebung submission of {log_pseudonym(person)} failed: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@router.get("/stand", response_model=Stand)
def stand(
    settings: Settings = Depends(get_settings),
    service: UebungEinreichungService = Depends(_service),
) -> Stand:
    aktiv = schalter_wirksam(SCHALTER, settings)
    try:
        return Stand(aktiv=aktiv, gespeichert=service.repository.gibt_es())
    except Exception as e:
        logger.warning(f"Uebung submission state not read: {type(e).__name__}")
        return Stand(aktiv=False, gespeichert=True)


def _eigene(person: str, aktiv: bool, service: UebungEinreichungService) -> Eigene:
    return Eigene(
        aktiv=aktiv,
        einreichungen=[_eintrag(e, person) for e in service.repository.von(person)],
    )


@router.get("", response_model=Eigene)
def eigene(
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
    service: UebungEinreichungService = Depends(_service),
) -> Eigene:
    aktiv = schalter_wirksam(SCHALTER, settings)
    return _ausfuehren(current_user, lambda: _eigene(current_user, aktiv, service))


@router.post(
    "",
    response_model=Eigene,
    dependencies=[Depends(require_art9_einwilligung)],
)
def einreichen(
    neu: Neu,
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
    service: UebungEinreichungService = Depends(_service),
) -> Eigene:
    if not schalter_wirksam(SCHALTER, settings):
        raise HTTPException(status_code=404, detail="Not found")

    def tun() -> Eigene:
        service.einreichen(current_user, neu.art, neu.inhalt, neu.cc0_wortlaut)
        return _eigene(current_user, True, service)

    return _ausfuehren(current_user, tun)


@router.delete("/{kennung}", response_model=Eigene)
def zuruecknehmen(
    kennung: str,
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
    service: UebungEinreichungService = Depends(_service),
) -> Eigene:
    aktiv = schalter_wirksam(SCHALTER, settings)

    def tun() -> Eigene:
        service.zuruecknehmen(current_user, kennung)
        return _eigene(current_user, aktiv, service)

    return _ausfuehren(current_user, tun)


# Liste der Redaktion -> Status
LISTEN = {"offen": "offen", "schlange": "freigegeben", "erschienen": "erschienen"}


def _liste(
    person: str, service: UebungEinreichungService, name: str, ab: int = 0
) -> List[Eintrag]:
    return [
        _eintrag(e, person) for e in service.repository.mit_status(LISTEN[name], ab=ab)
    ]


def _listen(person: str, service: UebungEinreichungService) -> Listen:
    anzahl = service.repository.anzahl_je_status()
    return Listen(
        **{name: _liste(person, service, name) for name in LISTEN},
        gesamt={name: anzahl.get(status, 0) for name, status in LISTEN.items()},
        gruende=GRUENDE,
    )


def _entscheiden(
    person: str, service: UebungEinreichungService, was: Callable[[], None]
) -> Listen:
    def tun() -> Listen:
        was()
        return _listen(person, service)

    return _ausfuehren(person, tun)


@redaktion_router.get("", response_model=Listen)
def listen(
    person: str = Depends(require_redaktion),
    service: UebungEinreichungService = Depends(_service),
) -> Listen:
    return _ausfuehren(person, lambda: _listen(person, service))


@redaktion_router.get("/weitere/{liste}", response_model=List[Eintrag])
def weitere(
    liste: Literal["offen", "schlange", "erschienen"],
    ab: int = Query(ge=0),
    person: str = Depends(require_redaktion),
    service: UebungEinreichungService = Depends(_service),
) -> List[Eintrag]:
    """Die naechsten einer Liste, die ersten ``ab`` uebersprungen."""
    return _ausfuehren(person, lambda: _liste(person, service, liste, ab))


@redaktion_router.post("/{kennung}/freigabe", response_model=Listen)
def freigeben(
    kennung: str,
    person: str = Depends(require_redaktion),
    service: UebungEinreichungService = Depends(_service),
) -> Listen:
    return _entscheiden(person, service, lambda: service.freigeben(person, kennung))


@redaktion_router.post("/{kennung}/ablehnung", response_model=Listen)
def ablehnen(
    kennung: str,
    body: Grund,
    person: str = Depends(require_redaktion),
    service: UebungEinreichungService = Depends(_service),
) -> Listen:
    return _entscheiden(
        person, service, lambda: service.ablehnen(person, kennung, body.grund)
    )


@redaktion_router.post("/{kennung}/vorziehen", response_model=Listen)
def vorziehen(
    kennung: str,
    person: str = Depends(require_redaktion),
    service: UebungEinreichungService = Depends(_service),
) -> Listen:
    return _entscheiden(person, service, lambda: service.vorziehen(person, kennung))


@redaktion_router.post("/{kennung}/zurueckziehen", response_model=Listen)
def zurueckziehen(
    kennung: str,
    body: Grund,
    person: str = Depends(require_redaktion),
    service: UebungEinreichungService = Depends(_service),
) -> Listen:
    return _entscheiden(
        person, service, lambda: service.zurueckziehen(person, kennung, body.grund)
    )
