"""
Welche Funktionen hinter einem Schalter gerade an sind (#756), auch ohne Anmeldung. Fuer Schalter mit ``oeffentlich`` (services/schalter_service.py) und
die Basisfunktionen mit Not-Aus, die das Frontend ausblendet (NOTAUS_OEFFENTLICH,
feedback_gestoert). Die Basisfunktionen der Schalter-Diaet (14.12.2026, BASIS) meldet er
weiter, immer als an, damit App und Datenschutzerklaerung unveraendert bleiben.
Funktionen, die allein im Browser laufen (Teilen als Bild), haben keinen Endpunkt, der
mit 404 antworten koennte; das Frontend fragt hier und zeigt sie nur, wenn sie an sind.
Die Admin-Seite der Schalter liegt unter /api/v1/moderation/schalter.

Je Person (Anteils-Schalter, #1097): Ohne Anmeldung meldet er, was fuer alle wirkt (Stufe
"an"), wie bisher. Angemeldet (X-User vom BFF, der Pfad ist ohne Anmeldung erreichbar,
das BFF setzt den Kopf trotzdem) wertet er die Stufen fuer diese Person aus: Auf
"intern" und "50/50" sieht sie, was sie auch an den Endpunkten bekommt
(middleware/schalter_person.py). Die Antwort traegt dann ``Cache-Control: private,
no-store``, damit die Vergleichsgruppe nicht im Speicher des Browsers liegt (§ 25 TDDDG, #1098);
die Antwort ohne Anmeldung ebenso, damit kein Cache beide verwechselt. ``laeuft`` sagt
dagegen fuer alle gleich, ob ein Schalter fuer irgendwen wirkt (ab "intern"): Danach
richtet sich die Datenschutzerklaerung (Art. 13 DSGVO, Jura 19.12.2026).

``GET /{name}/seit``: seit welchem Tag (deutsche Zeit) ein Schalter wirkt, fuer Saetze
der Datenschutzerklaerung wie "Seit dem ... fliesst auch ein, ..." (muster_stimmen).
Nur fuer Schalter in ``SEIT_OEFFENTLICH``; der Tag ist der, an dem ein Admin ihn
zuletzt eingeschaltet hat (Tabelle ``schalter``, geaendert_am). Wirkt er nicht, 200
mit ``seit: null`` ohne Datenbankabfrage.
"""

import asyncio
from dataclasses import asdict
from datetime import date, datetime, timezone
from typing import Dict, List, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, Header, HTTPException, Response
from pydantic import BaseModel

from core.config import Settings
from core.logging import get_logger
from dependencies import get_settings, ist_admin_kopf
from services.bdk_hinweis import bdk_hinweis_an
from services.feedback_service import gestoert_knopf_an
from services.schalter_service import (
    NIEMAND,
    Person,
    notaus_wirksam,
    oeffentliche_schalter,
    schalter_laeuft_irgendwo,
    schalter_wirksam,
)
from services.umfrage_service import umfrage_stand

logger = get_logger(__name__)

# Schalter, deren Einschalttag ohne Anmeldung abgefragt werden darf: nur ein Datum, das
# die Datenschutzerklaerung ohnehin nennt.
SEIT_OEFFENTLICH = frozenset({"muster_stimmen"})

router = APIRouter()


class UmfrageResponse(BaseModel):
    link: str
    # Ob heute die schmale Zeile nach einer erledigten Aufgabe stehen darf
    zeile: bool
    runde: Optional[date] = None


class FunktionenResponse(BaseModel):
    funktionen: Dict[str, bool]
    # Oeffentliche Listen zu einem Schalter, nur solange er wirkt: "k_gruss" sind die (Paket k_begruessung)
    # Woerter des Grusses zur Sticker-Aktion. Die App vergleicht das Kampagnenwort im
    # Browser damit; es geht dafuer nicht an den Server.
    listen: Dict[str, List[str]] = {}
    # Je oeffentlichem Schalter, ob er fuer irgendwen wirkt (ab Stufe intern), fuer alle
    # gleich: Danach blendet die Datenschutzerklaerung ihre Absaetze ein (Art. 13 DSGVO,
    # Jura 19.12.2026), auch fuer Abgemeldete und die Gruppe "bisher".
    laeuft: Dict[str, bool] = {}
    # Einladung zur Nutzerumfrage (services/umfrage_service.py); null ohne gueltigen Link
    umfrage: Optional[UmfrageResponse] = None


# Basisfunktionen mit Not-Aus, die das Frontend ausblendet, wenn der Not-Aus greift
# (services/schalter_service.py NOTAUS; herkunft_pruefen ist nur fuer Admins).
NOTAUS_OEFFENTLICH = (
    "gepostet_ohne_konto",
    "null_treffer_anzahl",
    "suche_rueckmeldung",
    "k_erster_weg",
)


def _person(
    x_user: Optional[str] = Header(None, alias="X-User"),
    x_is_admin: Optional[str] = Header(None, alias="X-Is-Admin"),
) -> Person:
    """Die angemeldete Person aus den Koepfen des BFF; sonst niemand (nur "an")."""
    person = Person(kennung=x_user, admin=ist_admin_kopf(x_is_admin))
    return person if person.angemeldet else NIEMAND


@router.get("", response_model=FunktionenResponse)
def funktionen(
    response: Response,
    settings: Settings = Depends(get_settings),
    person: Person = Depends(_person),
) -> FunktionenResponse:
    response.headers["Cache-Control"] = "private, no-store"
    gemeldet = {
        name: schalter_wirksam(name, settings, fuer=person)
        for name in oeffentliche_schalter()
    }
    gemeldet.update(
        {name: notaus_wirksam(name, settings) for name in NOTAUS_OEFFENTLICH}
    )
    # Not-Aus und Ende der Startphase am 31.12.2026
    gemeldet["feedback_gestoert"] = gestoert_knopf_an(settings)
    # Hinweis zum Einladungslink in der Hilfe: Paket k_begruessung und Zeitfenster der BDK
    gemeldet["bdk_hinweis"] = bdk_hinweis_an(settings)
    listen = {}
    if gemeldet.get("k_begruessung"):
        listen["k_gruss"] = sorted(settings.k_gruss_woerter_liste())
    laeuft = {
        name: schalter_laeuft_irgendwo(name, settings)
        for name in oeffentliche_schalter()
    }
    stand = umfrage_stand(settings)
    return FunktionenResponse(
        funktionen=gemeldet,
        listen=listen,
        laeuft=laeuft,
        umfrage=UmfrageResponse(**asdict(stand)) if stand else None,
    )


class SeitResponse(BaseModel):
    # null: Der Schalter wirkt nicht (oder der Tag ist nicht zu lesen)
    seit: Optional[date] = None


def _tag(zeitpunkt: datetime) -> date:
    """Tagesdatum in deutscher Zeit."""
    if zeitpunkt.tzinfo is None:
        zeitpunkt = zeitpunkt.replace(tzinfo=timezone.utc)
    try:
        return zeitpunkt.astimezone(ZoneInfo("Europe/Berlin")).date()
    except ZoneInfoNotFoundError:
        return zeitpunkt.astimezone(timezone.utc).date()


@router.get("/{name}/seit", response_model=SeitResponse)
async def seit(name: str, settings: Settings = Depends(get_settings)) -> SeitResponse:
    if name not in SEIT_OEFFENTLICH:
        raise HTTPException(status_code=404, detail="Not found")
    # Ein Datum fuer die Datenschutzerklaerung: fuer alle, nicht je Person
    if not schalter_wirksam(name, settings, fuer=NIEMAND):
        return SeitResponse()
    from repositories.schalter_repository import get_schalter_repository

    try:
        zeitpunkt = await asyncio.to_thread(
            get_schalter_repository().eingeschaltet_am, name
        )
    except Exception as e:
        # Ohne Tag schreibt die Datenschutzerklaerung "Seit dem Einschalten"
        logger.error(
            f"Einschalttag von {name} nicht gelesen: {type(e).__name__}", exc_info=True
        )
        return SeitResponse()
    return SeitResponse(seit=_tag(zeitpunkt) if zeitpunkt is not None else None)
