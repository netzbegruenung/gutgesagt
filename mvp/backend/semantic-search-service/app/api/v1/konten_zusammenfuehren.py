"""
Konten zusammenfuehren, nur fuer Admins (GLOSSARY.md "Konten zusammenfuehren"):
erst ein Probelauf, der zaehlt und Kollisionen nennt, dann das Ausfuehren mit
ausdruecklicher Bestaetigung. Ablauf und Regeln: services/wartung/konten_zusammenfuehren.py,
Bedienung: docs/KEYCLOAK_REALM.md, "Konten zusammenfuehren".

Mail-Adressen kommen nur im JSON-Koerper (nie im Pfad, also nicht im Zugriffslog) und
gehen nie ins Log; das Protokoll nennt Pseudonyme der Kennungen wie bei anderen
Admin-Aktionen.

Schutz gegen Anfragen fremder Seiten (CSRF; die BFF haengt das Anmelde-Cookie an jede
Anfrage): FastAPI liest einen Koerper ohne Content-Type als JSON, und
``fetch(..., {mode: 'no-cors', credentials: 'include', body: new Blob([...])})`` schickt
ihn ohne Preflight. Ein JSON-Koerper allein schuetzt also nicht, ``Sec-Fetch-Site`` auch
nicht (Subdomains derselben Site, aeltere Browser). Beide Endpunkte verlangen deshalb
``Content-Type: application/json`` (sonst 415; ein Browser schickt ihn fremd nur nach
einem Preflight, den niemand erlaubt) und einen ``Origin``-Kopf, der der Herkunft von
``SEMANTIC_SEARCH_APP_URL`` gleicht (sonst 403). Browser setzen ``Origin`` bei jedem
POST, auch auf derselben Seite; ohne ``SEMANTIC_SEARCH_APP_URL`` geht nichts durch.
"""

from typing import Dict, List, Literal, Optional
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from starlette.concurrency import run_in_threadpool

from core.fehler import INTERNER_FEHLER, ZU_VIELE_ANFRAGEN
from core.logging import get_logger, log_pseudonym
from core.config import Settings
from dependencies import (
    get_konten_zusammenfuehren_service,
    get_settings,
    require_admin,
)
from services.wartung.konten_zusammenfuehren import (
    QuelleNichtGefunden,
    ZielNichtGefunden,
    Zusammenfuehrung,
)
from utils.rate_limiter import konten_zusammenfuehren_rate_limiter

logger = get_logger(__name__)

router = APIRouter()

# Kennzeichen fuer das Frontend
NICHT_EINGERICHTET = "konten_zusammenfuehren_nicht_eingerichtet"
NICHT_GEFUNDEN = "konto_nicht_gefunden"
ABGELEHNT = "zusammenfuehren_abgelehnt"
FREMDE_HERKUNFT = "fremde_herkunft"
NUR_JSON = "nur_json"
# PostgreSQL oder Qdrant scheiterten, nachdem die Quelle schon deaktiviert war (502)
NACH_STILLLEGEN_GESCHEITERT = "nach_stilllegen_gescheitert"

EINGABE_MAX = 320


class Eingabe(BaseModel):
    # Mail-Adresse oder Kennung des Kontos, das bleibt
    ziel: str = Field(..., min_length=1, max_length=EINGABE_MAX)
    # Mail-Adresse oder Kennung des Kontos, das aufgeht
    quelle: str = Field(..., min_length=1, max_length=EINGABE_MAX)

    @field_validator("ziel", "quelle")
    @classmethod
    def _ohne_raender(cls, wert: str) -> str:
        wert = wert.strip()
        if not wert:
            raise ValueError("leer")
        return wert


class Ausfuehren(Eingabe):
    # Die Admin-Seite schickt die Kennungen aus dem Probelauf und bestaetigt
    # ausdruecklich, dass die Person den Wunsch von beiden Adressen bestaetigt hat.
    bestaetigt: Literal[True]


class KontoResponse(BaseModel):
    kennung: str
    email: Optional[str]
    aktiv: bool
    identity_provider: List[str]
    anzeigename: Optional[str]


class ZusammenfuehrungResponse(BaseModel):
    ausgefuehrt: bool
    ziel: KontoResponse
    quelle: KontoResponse
    zeilen: Dict[str, int]
    kollisionen: Dict[str, int]
    saetze_bleiben: int
    beitraege: int
    hindernisse: List[str]
    hinweise: List[str]
    verknuepfungen_umziehen: List[str]
    quelle_stillgelegt: bool


def _antwort(ergebnis: Zusammenfuehrung) -> ZusammenfuehrungResponse:
    return ZusammenfuehrungResponse(
        ausgefuehrt=ergebnis.ausgefuehrt,
        ziel=KontoResponse(**vars(ergebnis.ziel)),
        quelle=KontoResponse(**vars(ergebnis.quelle)),
        zeilen=ergebnis.zeilen,
        kollisionen=ergebnis.kollisionen,
        saetze_bleiben=ergebnis.saetze_bleiben,
        beitraege=ergebnis.beitraege,
        hindernisse=ergebnis.hindernisse,
        hinweise=ergebnis.hinweise,
        verknuepfungen_umziehen=ergebnis.verknuepfungen_umziehen,
        quelle_stillgelegt=ergebnis.quelle_stillgelegt,
    )


def _herkunft(adresse: Optional[str]) -> Optional[str]:
    """``scheme://host[:port]`` einer Adresse in Kleinbuchstaben, sonst None."""
    if not adresse:
        return None
    teile = urlsplit(adresse.strip())
    if not teile.scheme or not teile.netloc:
        return None
    return f"{teile.scheme}://{teile.netloc}".lower()


def herkunft_pruefen(
    request: Request, settings: Settings = Depends(get_settings)
) -> None:
    """Nur JSON und nur von der App selbst (Modul-Docstring)."""
    art = request.headers.get("content-type", "").split(";")[0].strip().lower()
    erlaubt = _herkunft(settings.app_url)
    origin = request.headers.get("origin")
    if erlaubt is None or origin is None or _herkunft(origin) != erlaubt:
        raise HTTPException(status_code=403, detail=FREMDE_HERKUNFT)
    if art != "application/json":
        raise HTTPException(status_code=415, detail=NUR_JSON)
    # Zusaetzlich: was der Browser selbst als fremd kennzeichnet
    if request.headers.get("sec-fetch-site", "").lower() == "cross-site":
        raise HTTPException(status_code=403, detail=FREMDE_HERKUNFT)


async def _vorpruefen(admin_user: str):
    if await konten_zusammenfuehren_rate_limiter.is_rate_limited(f"user:{admin_user}"):
        raise HTTPException(status_code=429, detail=ZU_VIELE_ANFRAGEN)
    dienst = get_konten_zusammenfuehren_service()
    if dienst is None:
        raise HTTPException(status_code=503, detail=NICHT_EINGERICHTET)
    return dienst


async def _ausfuehren(dienst, eingabe: Eingabe, ausfuehren: bool) -> Zusammenfuehrung:
    # Datenbank, Qdrant und Keycloak antworten synchron: nicht in der Ereignisschleife.
    try:
        return await run_in_threadpool(
            dienst.zusammenfuehren, eingabe.ziel, eingabe.quelle, ausfuehren
        )
    except ZielNichtGefunden:
        raise HTTPException(
            status_code=404, detail={"code": NICHT_GEFUNDEN, "welches": "ziel"}
        )
    except QuelleNichtGefunden:
        raise HTTPException(
            status_code=404, detail={"code": NICHT_GEFUNDEN, "welches": "quelle"}
        )
    except Exception as e:
        # Ohne Text der Ausnahme: Er koennte eine Adresse nennen.
        logger.error(
            f"Konten zusammenfuehren gescheitert ({'Lauf' if ausfuehren else 'Probelauf'}):"
            f" {type(e).__name__}"
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


@router.post("/probelauf", response_model=ZusammenfuehrungResponse)
async def probelauf(
    eingabe: Eingabe,
    admin_user: str = Depends(require_admin),
    _herkunft_ok: None = Depends(herkunft_pruefen),
) -> ZusammenfuehrungResponse:
    """Zaehlt, was umzoege, und nennt Kollisionen und Hindernisse; aendert nichts."""
    dienst = await _vorpruefen(admin_user)
    ergebnis = await _ausfuehren(dienst, eingabe, ausfuehren=False)
    return _antwort(ergebnis)


@router.post("", response_model=ZusammenfuehrungResponse)
async def zusammenfuehren(
    eingabe: Ausfuehren,
    admin_user: str = Depends(require_admin),
    _herkunft_ok: None = Depends(herkunft_pruefen),
) -> ZusammenfuehrungResponse:
    dienst = await _vorpruefen(admin_user)
    ergebnis = await _ausfuehren(dienst, eingabe, ausfuehren=True)
    if ergebnis.hindernisse:
        # Nichts geschrieben; die Seite zeigt die Gruende wie im Probelauf.
        raise HTTPException(
            status_code=409,
            detail={"code": ABGELEHNT, "gruende": ergebnis.hindernisse},
        )
    if ergebnis.nach_stilllegen_gescheitert:
        # Die Quelle ist deaktiviert, ihre Daten stehen (zum Teil) noch unter ihr (der
        # Dienst hat es protokolliert). Die Seite nennt die Kennung fuer die Loeschliste
        # und bittet um einen zweiten Lauf.
        raise HTTPException(
            status_code=502,
            detail={
                "code": NACH_STILLLEGEN_GESCHEITERT,
                "quelle_stillgelegt": True,
                "quelle": ergebnis.quelle.kennung,
            },
        )
    zeilen = sum(ergebnis.zeilen.values())
    logger.info(
        f"Konten zusammengefuehrt von {log_pseudonym(admin_user)}: Quelle"
        f" {log_pseudonym(ergebnis.quelle.kennung)} in Ziel"
        f" {log_pseudonym(ergebnis.ziel.kennung)}, {zeilen} Zeilen,"
        f" {ergebnis.beitraege} Beitraege, {sum(ergebnis.kollisionen.values())}"
        f" Kollisionen, {ergebnis.saetze_bleiben} Saetze bleiben,"
        f" Verknuepfungen umgezogen: {len(ergebnis.verknuepfungen_umziehen)},"
        f" Quelle stillgelegt"
    )
    return _antwort(ergebnis)
