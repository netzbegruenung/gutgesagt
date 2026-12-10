"""
Rangliste je Saison (#793, services/rangliste_service.py), unter /api/v1/rangliste,
nur fuer die angemeldete Person selbst (``X-User``). Solange der Schalter ``rangliste``
nicht wirkt (er wirkt nur zusammen mit den Punkten, services/schalter_service.py),
antwortet ``GET`` mit 200 und ``aktiv: false`` (die Seite laedt selbst nach, ein 404 je
Abruf sperrte am Gateway ein Saal-WLAN, docs/ARCHITECTURE.md). ``PUT`` nimmt ein Nein
immer an (Widerruf so einfach wie die Einwilligung, Art. 7 Abs. 3 DSGVO), ein Ja dann
nicht (409).

- ``GET ""``: Antwort der Person, ihr Ranglistenname und, wenn sie selbst
  teilnimmt, die Rangliste der laufenden Saison (Top 10 und eigener Platz, erst ab
  zehn Teilnehmenden) und vergangene Saisons als Summe. Mit Schalter
  ``rangliste_fortschritt`` unter zehn fuer alle Angemeldeten ``fortschritt``: wie viele
  schon mitspielen, erst ab sechs (``FORTSCHRITT_AB``), ohne Namen.
- ``PUT /einwilligung``: Ja oder Nein und die Wahl des Anzeigenamens, jederzeit; ein
  Ja nur mit wirksamem Schalter und nicht im Spielgefuehl-Modell.
- ``GET /einladung`` und ``POST /einladung/gesehen`` (Schalter
  ``rangliste_einladung_karte``): ob die Einladungskarte jetzt einmal kommt, und der
  Vermerk, dass sie gezeigt wurde (je Person und Saison, ``rangliste_einladung``).

Kein teilbarer Link, keine Linkvorschau, kein Export: Es gibt nur diesen Abruf fuer
die angemeldete Person.
"""

import asyncio
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel

from core.config import Settings
from core.fehler import INTERNER_FEHLER
from core.logging import get_logger, log_pseudonym
from dependencies import get_settings, require_user
from domain.rangliste import (
    AKTUELLER_WORTLAUT,
    FORTSCHRITT_AB,
    MIN_TEILNEHMENDE,
    WORTLAUTE,
    Platz,
    UnbekannterWortlaut,
)
from domain.spielgefuehl import Stufe
from repositories.rangliste_einladung_repository import (
    get_rangliste_einladung_repository,
)
from services import rangliste_service
from services.rangliste_service import RanglisteService, get_rangliste_service
from services.schalter_service import schalter_wirksam
from services.spielgefuehl_service import buehne_aktiv, get_spielgefuehl_service

logger = get_logger(__name__)

router = APIRouter()


class WortlautResponse(BaseModel):
    kennung: str
    text: str


class PlatzResponse(BaseModel):
    platz: int
    name: str
    punkte: int
    ich: bool
    # Nur im Spielgefuehl-Modell: alle erreichten Meilensteine des Servers (seit 28.11.2026)
    abzeichen: Optional[int] = None


class RanglisteResponse(BaseModel):
    oben: List[PlatzResponse]
    # Der eigene Platz, wenn er nicht unter den ersten zehn steht
    eigener: Optional[PlatzResponse]
    teilnehmende: int


class SaisonResponse(BaseModel):
    name: str
    # Letzter Tag (UTC)
    ende: date


class VergangeneResponse(BaseModel):
    name: str
    punkte: int


class FortschrittResponse(BaseModel):
    # Wie viele schon mitspielen; null unter ``ab``
    teilnehmende: Optional[int]
    ab: int = FORTSCHRITT_AB


class StandResponse(BaseModel):
    # false: Schalter rangliste aus; dann ist nichts gefragt und nichts zu zeigen
    aktiv: bool = True
    gefragt: bool
    teilnehmen: Optional[bool]
    mit_anzeigename: bool
    # Art.-9-Einwilligung und "Punkte und Meilensteine" gelten
    voraussetzungen: bool
    # Erst mit dem ersten Ja vergeben; null davor
    ranglistenname: Optional[str]
    # Der Anzeigename, wie er gespeichert ist; null ohne
    anzeigename: Optional[str]
    saison: Optional[SaisonResponse]
    # Nur fuer Teilnehmende mit laufender Saison
    eigene_punkte: Optional[int]
    # null: nicht teilnehmend, keine laufende Saison oder unter min_teilnehmende
    rangliste: Optional[RanglisteResponse]
    vergangene: List[VergangeneResponse]
    min_teilnehmende: int = MIN_TEILNEHMENDE
    aktueller_wortlaut: WortlautResponse
    # Spielgefuehl-Modell (Schalter spielgefuehl_buehne): Teilnahme und Name waehlt
    # die Person dort (/api/v1/usage/users/me/spielgefuehl), nicht hier
    buehne: bool = False
    # Schalter rangliste_fortschritt: unter min_teilnehmende fuer alle Angemeldeten
    fortschritt: Optional[FortschrittResponse] = None


class EinwilligungRequest(BaseModel):
    teilnehmen: bool
    mit_anzeigename: bool = False
    wortlaut: str


def _frage_angeboten(settings: Settings) -> bool:
    # Im Spielgefuehl-Modell gibt es die eigene Frage zur Rangliste nicht mehr. Seit
    # dem Schalter-Umbau (27.11.) ist die Rangliste Teil des Pakets Spielgefuehl: Die
    # Frage wird nie mehr angeboten (totes altes Modell, bleibt bis zum Entfernen).
    return schalter_wirksam("spielgefuehl_buehne", settings) and not buehne_aktiv(
        settings
    )


def _dienst_oder_aus(
    settings: Settings = Depends(get_settings),
) -> Optional[RanglisteService]:
    """Fuer den Abruf: ohne Paket Spielgefuehl None statt 404."""
    if not schalter_wirksam("spielgefuehl_buehne", settings):
        return None
    return get_rangliste_service()


def _wortlaut() -> WortlautResponse:
    return WortlautResponse(
        kennung=AKTUELLER_WORTLAUT, text=WORTLAUTE[AKTUELLER_WORTLAUT]
    )


def _aus() -> StandResponse:
    """Schalter aus: nichts gefragt, nichts zu zeigen, ohne Datenbankabfrage."""
    return StandResponse(
        aktiv=False,
        gefragt=False,
        teilnehmen=None,
        mit_anzeigename=False,
        voraussetzungen=False,
        ranglistenname=None,
        anzeigename=None,
        saison=None,
        eigene_punkte=None,
        rangliste=None,
        vergangene=[],
        aktueller_wortlaut=_wortlaut(),
    )


def _platz(platz: Platz) -> PlatzResponse:
    return PlatzResponse(
        platz=platz.platz,
        name=platz.name,
        punkte=platz.punkte,
        ich=platz.ich,
        abzeichen=platz.abzeichen,
    )


@router.get("", response_model=StandResponse)
async def stand(
    current_user: str = Depends(require_user),
    dienst: Optional[RanglisteService] = Depends(_dienst_oder_aus),
    settings: Settings = Depends(get_settings),
) -> StandResponse:
    if dienst is None:
        return _aus()
    try:
        stand = await dienst.stand(
            current_user,
            mit_fortschritt=schalter_wirksam("rangliste_fortschritt", settings),
        )
    except Exception as e:
        logger.error(
            f"Rangliste fuer {log_pseudonym(current_user)} nicht berechnet: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    antwort = stand.antwort
    return StandResponse(
        gefragt=antwort is not None,
        teilnehmen=antwort.teilnehmen if antwort else None,
        mit_anzeigename=bool(antwort and antwort.mit_anzeigename),
        voraussetzungen=stand.voraussetzungen,
        ranglistenname=stand.ranglistenname,
        anzeigename=stand.anzeigename,
        saison=(
            SaisonResponse(name=stand.saison.name, ende=stand.saison.ende)
            if stand.saison
            else None
        ),
        eigene_punkte=stand.eigene_punkte,
        rangliste=(
            RanglisteResponse(
                oben=[_platz(p) for p in stand.rangliste.oben],
                eigener=(
                    _platz(stand.rangliste.eigener) if stand.rangliste.eigener else None
                ),
                teilnehmende=stand.rangliste.teilnehmende,
            )
            if stand.rangliste
            else None
        ),
        vergangene=[
            VergangeneResponse(name=v.name, punkte=v.punkte) for v in stand.vergangene
        ],
        aktueller_wortlaut=_wortlaut(),
        buehne=buehne_aktiv(settings),
        fortschritt=(
            FortschrittResponse(teilnehmende=stand.fortschritt.teilnehmende)
            if stand.fortschritt
            else None
        ),
    )


@router.put("/einwilligung", status_code=204)
async def einwilligung(
    request: EinwilligungRequest,
    current_user: str = Depends(require_user),
    settings: Settings = Depends(get_settings),
) -> Response:
    """
    Ja oder Nein zur Rangliste, jederzeit aenderbar; ein Nein wirkt beim naechsten
    Abruf jeder Rangliste. Ein Ja nur zum aktuellen Wortlaut und nur, solange die
    Frage angeboten wird (sonst 409); ein Nein immer, auch bei ausgeschaltetem
    Schalter und im Spielgefuehl-Modell (dort stuft es ``rangliste`` auf ``fuer_mich``).
    """
    if request.teilnehmen and not _frage_angeboten(settings):
        raise HTTPException(status_code=409, detail="Not active")
    try:
        if request.teilnehmen:
            await asyncio.to_thread(
                get_rangliste_service().antworten,
                current_user,
                True,
                request.mit_anzeigename,
                request.wortlaut,
            )
        else:
            await asyncio.to_thread(
                rangliste_service.nein, current_user, request.wortlaut
            )
    except UnbekannterWortlaut:
        raise HTTPException(status_code=422, detail="Unbekannter Wortlaut")
    except Exception as e:
        logger.error(
            f"Einwilligung Rangliste fuer {log_pseudonym(current_user)} nicht gespeichert: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return Response(status_code=204)


# --- Einladungskarte (Schalter rangliste_einladung_karte, 10.12.2026) ----------------


class EinladungResponse(BaseModel):
    # true: die App zeigt die Karte jetzt, einmal
    zeigen: bool
    # Gewaehlte Stufe des Spielgefuehls (aus, fuer_mich) oder null ohne Wahl: Die App
    # fuehrt danach zur Wahl auf "Fortschritt" oder, bei "Nur fuer mich", in die
    # Datenschutz-Einstellungen, wo die Wahl dann steht
    stufe: Optional[str] = None
    # Wie beim Fortschritt: die Zahl erst ab ``ab``; null ab zehn oder wenn die
    # Zaehlung scheitert (dann zeigt die Karte keine Zahl)
    fortschritt: Optional[FortschrittResponse] = None
    min_teilnehmende: int = MIN_TEILNEHMENDE


def _einladung_aus() -> EinladungResponse:
    return EinladungResponse(zeigen=False)


@router.get("/einladung", response_model=EinladungResponse)
async def einladung(
    current_user: str = Depends(require_user),
    dienst: Optional[RanglisteService] = Depends(_dienst_oder_aus),
    settings: Settings = Depends(get_settings),
) -> EinladungResponse:
    """
    Ob die Einladungskarte jetzt kommt: einmal, nach der ersten Aktion mit Punkten (die
    App fragt erst dann), fuer alle Angemeldeten, die nicht in der Rangliste mitspielen,
    auch ohne Wahl und bei "Aus". Nie, solange keine Saison laeuft. Fragt nichts und
    speichert nichts; gezeigt vermerkt erst ``POST /einladung/gesehen``. Faellt etwas aus,
    kommt die Karte nicht (200 mit ``zeigen: false``), sie ist nur ein Wegweiser.
    """
    if dienst is None or not schalter_wirksam("rangliste_einladung_karte", settings):
        return _einladung_aus()
    try:
        stand_spiel, gezeigt = await asyncio.gather(
            asyncio.to_thread(get_spielgefuehl_service().stand, current_user),
            asyncio.to_thread(
                get_rangliste_einladung_repository().schon_gezeigt, current_user
            ),
        )
        if gezeigt or stand_spiel.stufe == Stufe.RANGLISTE:
            return _einladung_aus()
        stand = await dienst.stand(current_user, mit_fortschritt=True)
    except Exception as e:
        logger.error(
            f"Einladungskarte fuer {log_pseudonym(current_user)} nicht geprueft: {type(e).__name__}",
            exc_info=True,
        )
        return _einladung_aus()
    if stand.saison is None or stand.rangliste is not None:
        return _einladung_aus()
    return EinladungResponse(
        zeigen=True,
        stufe=stand_spiel.stufe.value if stand_spiel.stufe is not None else None,
        fortschritt=(
            FortschrittResponse(teilnehmende=stand.fortschritt.teilnehmende)
            if stand.fortschritt
            else None
        ),
    )


@router.post("/einladung/gesehen", status_code=204)
async def einladung_gesehen(
    current_user: str = Depends(require_user),
    dienst: Optional[RanglisteService] = Depends(_dienst_oder_aus),
    settings: Settings = Depends(get_settings),
) -> Response:
    """
    Die Karte stand auf dem Bildschirm: vermerkt mit der laufenden Saison, damit sie auf
    keinem Geraet wiederkommt. Ohne Schalter oder Saison passiert nichts (204).
    """
    if dienst is None or not schalter_wirksam("rangliste_einladung_karte", settings):
        return Response(status_code=204)
    try:
        saison = await asyncio.to_thread(dienst.laufende_saison)
        if saison is not None:
            await asyncio.to_thread(
                get_rangliste_einladung_repository().merken,
                current_user,
                str(saison.id),
            )
    except Exception as e:
        logger.error(
            f"Einladungskarte fuer {log_pseudonym(current_user)} nicht vermerkt: {type(e).__name__}",
            exc_info=True,
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    return Response(status_code=204)
