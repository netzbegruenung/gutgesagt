"""
Rangliste miteinander (services/miteinander_service.py, Schalter
``rangliste_miteinander``), unter /api/v1/rangliste, nur fuer die angemeldete Person
selbst (``X-User``):

- ``GET  /miteinander``: kleine Rangliste, Rangliste je eigenem Team, Herausforderungen
  und die Fragen dazu. Immer 200; ohne Schalter ``aktiv: false`` und keine Abfrage.
- ``PUT  /miteinander/{art}``: Ja oder Nein (``klein``, ``team``, ``herausforderung``).
  Ein Ja nur mit wirksamem Schalter (sonst 409), ein Nein immer (Art. 7 Abs. 3 DSGVO).
- ``POST /herausforderungen``: eine vorgeschlagene Person ueber ihre Adresse einladen.
- ``POST /herausforderungen/{id}/annehmen`` und ``/ablehnen``: Das Ablehnen erfaehrt die
  einladende Person nicht.

Keine Antwort enthaelt eine Kennung.
"""

import asyncio
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import get_settings, require_user
from domain.miteinander import AKTUELL, WORTLAUTE, ZIEL, Freigabe
from domain.rangliste import MIN_TEILNEHMENDE, Platz, Rangliste, UnbekannterWortlaut
from domain.themen import NACH_SCHLUESSEL
from repositories.miteinander_repository import NichtMoeglich
from services.miteinander_service import (
    SCHALTER_NAME,
    MiteinanderService,
    NichtGefunden,
    get_miteinander_service,
)
from services.schalter_service import schalter_wirksam

logger = get_logger(__name__)

router = APIRouter()


class Frage(BaseModel):
    ja: bool
    wortlaut: str
    text: str


class PlatzZeile(BaseModel):
    platz: int
    name: str
    # Kleine Rangliste: Punkte der Saison; Team: Antworten der laufenden Woche
    zahl: int
    ich: bool


class Klein(BaseModel):
    frage: Frage
    # Ob es gerade eine kleine Rangliste gibt (Saison laeuft, weniger als zehn)
    moeglich: bool
    plaetze: List[PlatzZeile] = []
    eigene_punkte: Optional[int] = None
    # Punkte bis zum naechsthoeheren Platz; null ganz vorn
    abstand: Optional[int] = None
    naechster_platz: Optional[int] = None
    # null, wenn die Zahl mehr verriete als die Liste
    mitspielende: Optional[int] = None
    ab: int = MIN_TEILNEHMENDE


class Team(BaseModel):
    mitgliedschaft_id: uuid.UUID
    team_name: str
    frage: Frage
    plaetze: List[PlatzZeile] = []
    gemeinsam: Optional[int] = None
    ziel: Optional[int] = None


class ThemaKurz(BaseModel):
    schluessel: str
    name: str


class EinladungAnMich(BaseModel):
    id: uuid.UUID
    name: str
    thema: ThemaKurz


class LaufendeHerausforderung(BaseModel):
    name: str
    thema: ThemaKurz
    ich: int
    gegenueber: int


class Einladbar(BaseModel):
    adresse: str
    name: str


class Herausforderung(BaseModel):
    frage: Frage
    ziel: int = ZIEL
    einladungen: List[EinladungAnMich] = []
    laufend: List[LaufendeHerausforderung] = []
    eingeladen: List[str] = []
    einladbar: List[Einladbar] = []


class MiteinanderResponse(BaseModel):
    # false: Schalter aus; dann ist alles andere leer
    aktiv: bool
    # false: Die Person spielt nicht in der Rangliste mit
    spielt_mit: bool = False
    klein: Optional[Klein] = None
    teams: List[Team] = []
    herausforderung: Optional[Herausforderung] = None


class AntwortRequest(BaseModel):
    ja: bool
    wortlaut: str
    # Nur bei ``team``
    mitgliedschaft_id: Optional[uuid.UUID] = None


class EinladenRequest(BaseModel):
    adresse: str


def _aktiv(settings: Settings) -> bool:
    return schalter_wirksam(SCHALTER_NAME, settings)


def _nur_aktiv(settings: Settings = Depends(get_settings)) -> None:
    if not _aktiv(settings):
        raise HTTPException(status_code=409, detail="Not active")


def _frage(art: Freigabe, ja: bool) -> Frage:
    kennung = AKTUELL[art]
    return Frage(ja=ja, wortlaut=kennung, text=WORTLAUTE[art][kennung])


def _platz(p: Platz) -> PlatzZeile:
    return PlatzZeile(platz=p.platz, name=p.name, zahl=p.punkte, ich=p.ich)


def _plaetze(rangliste: Rangliste) -> List[PlatzZeile]:
    eigener = [rangliste.eigener] if rangliste.eigener else []
    return [_platz(p) for p in [*rangliste.oben, *eigener]]


def _thema(schluessel: str) -> ThemaKurz:
    thema = NACH_SCHLUESSEL.get(schluessel)
    return ThemaKurz(schluessel=schluessel, name=thema.name if thema else schluessel)


@router.get("/miteinander", response_model=MiteinanderResponse)
async def stand(
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
) -> MiteinanderResponse:
    if not _aktiv(settings):
        return MiteinanderResponse(aktiv=False)
    try:
        s = await get_miteinander_service().stand(current_user)
    except Exception as e:
        logger.error(
            f"Rangliste miteinander fuer {log_pseudonym(current_user)} nicht berechnet: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    if not s.spielt_mit:
        return MiteinanderResponse(aktiv=True)
    h = s.herausforderung
    return MiteinanderResponse(
        aktiv=True,
        spielt_mit=True,
        klein=Klein(
            frage=_frage(Freigabe.KLEIN, s.klein_ja),
            moeglich=s.klein_moeglich,
            plaetze=_plaetze(s.klein.rangliste) if s.klein else [],
            eigene_punkte=s.klein.eigene_punkte if s.klein else None,
            abstand=s.klein.abstand if s.klein else None,
            naechster_platz=s.klein.naechster_platz if s.klein else None,
            mitspielende=s.klein.mitspielende if s.klein else None,
        ),
        teams=[
            Team(
                mitgliedschaft_id=t.mitgliedschaft_id,
                team_name=t.team_name,
                frage=_frage(Freigabe.TEAM, t.ja),
                plaetze=_plaetze(t.liste.rangliste) if t.liste else [],
                gemeinsam=t.liste.gemeinsam if t.liste else None,
                ziel=t.liste.ziel if t.liste else None,
            )
            for t in s.teams
        ],
        herausforderung=Herausforderung(
            frage=_frage(Freigabe.HERAUSFORDERUNG, s.herausforderung_ja),
            einladungen=[
                EinladungAnMich(id=e.id, name=e.name, thema=_thema(e.thema))
                for e in h.einladungen
            ],
            laufend=[
                LaufendeHerausforderung(
                    name=x.name,
                    thema=_thema(x.thema),
                    ich=x.ich,
                    gegenueber=x.gegenueber,
                )
                for x in h.laufend
            ],
            eingeladen=h.eingeladen,
            einladbar=[Einladbar(adresse=a, name=n) for a, n in h.kandidaten],
        ),
    )


@router.put("/miteinander/{art}", status_code=204)
async def antworten(
    art: Freigabe,
    request: AntwortRequest,
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
) -> Response:
    if request.ja and not _aktiv(settings):
        raise HTTPException(status_code=409, detail="Not active")
    try:
        await asyncio.to_thread(
            get_miteinander_service().antworten,
            current_user,
            art,
            request.ja,
            request.wortlaut,
            request.mitgliedschaft_id,
        )
    except UnbekannterWortlaut:
        raise HTTPException(status_code=422, detail="Unknown wording")
    except NichtGefunden:
        raise HTTPException(status_code=404, detail="Not found")
    except Exception as e:
        logger.error(
            f"Einwilligung {art.value} fuer {log_pseudonym(current_user)} nicht gespeichert: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return Response(status_code=204)


async def _handeln(aktion, current_user: str) -> Response:
    try:
        await aktion
    except NichtGefunden:
        raise HTTPException(status_code=404, detail="Not found")
    except NichtMoeglich:
        raise HTTPException(status_code=409, detail="Not possible right now")
    except Exception as e:
        logger.error(
            f"Herausforderung von {log_pseudonym(current_user)} nicht gespeichert: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return Response(status_code=204)


def _dienst(_: None = Depends(_nur_aktiv)) -> MiteinanderService:
    return get_miteinander_service()


@router.post("/herausforderungen", status_code=204)
async def einladen(
    request: EinladenRequest,
    current_user: str = Depends(require_user),
    dienst: MiteinanderService = Depends(_dienst),
) -> Response:
    return await _handeln(dienst.einladen(current_user, request.adresse), current_user)


@router.post("/herausforderungen/{herausforderung_id}/annehmen", status_code=204)
async def annehmen(
    herausforderung_id: uuid.UUID,
    current_user: str = Depends(require_user),
    dienst: MiteinanderService = Depends(_dienst),
) -> Response:
    return await _handeln(
        dienst.beantworten(current_user, herausforderung_id, True), current_user
    )


@router.post("/herausforderungen/{herausforderung_id}/ablehnen", status_code=204)
async def ablehnen(
    herausforderung_id: uuid.UUID,
    current_user: str = Depends(require_user),
    dienst: MiteinanderService = Depends(_dienst),
) -> Response:
    return await _handeln(
        dienst.beantworten(current_user, herausforderung_id, False), current_user
    )
