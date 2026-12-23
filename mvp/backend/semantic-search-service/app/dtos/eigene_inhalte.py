"""DTOs der eigenen Texte beim Loeschablauf (services/eigene_inhalte_service.py)."""

from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from services.eigene_inhalte_service import Eintrag, stand_von

Art = Literal["beitrag", "aussage", "herkunft", "satz", "uebung"]


class FeldDto(BaseModel):
    name: str
    text: str


class EintragDto(BaseModel):
    art: str
    id: str
    typ: str
    titel: str
    felder: List[FeldDto]
    angelegt_am: Optional[datetime] = None
    zustand: str
    hinweis: Optional[str] = None
    bild_url: Optional[str] = None
    waehlbar: bool
    # Admin: ab der neuen Einwilligung angelegt, bleibt an der Person
    bleibt_ohnehin: bool = False


class EigeneInhalteResponse(BaseModel):
    stand: str
    eintraege: List[EintragDto]


class SchluesselDto(BaseModel):
    art: Art
    id: str = Field(..., max_length=64)


class LoeschenRequest(BaseModel):
    anlass: Literal["widerruf", "konto"]
    stand: str = Field(..., max_length=64)
    fassung: str = Field(..., max_length=32)
    auswahl: List[SchluesselDto] = Field(default_factory=list, max_length=20000)
    # Das eigene Pflichthaekchen: Der Rest darf ohne Namen stehen bleiben
    rest_bestaetigt: bool = False


class LoeschenResponse(BaseModel):
    geloescht: int
    fehlgeschlagen: List[SchluesselDto]
    bestaetigt: bool


def als_antwort(
    eintraege: List[Eintrag], obergrenze: Optional[datetime] = None
) -> EigeneInhalteResponse:
    return EigeneInhalteResponse(
        stand=stand_von(eintraege),
        eintraege=[
            EintragDto(
                art=e.art,
                id=e.id,
                typ=e.typ,
                titel=e.titel,
                felder=[FeldDto(name=f.name, text=f.text) for f in e.felder],
                angelegt_am=e.angelegt_am,
                zustand=e.zustand,
                hinweis=e.hinweis,
                bild_url=e.bild_url,
                waehlbar=e.waehlbar,
                bleibt_ohnehin=bool(
                    obergrenze and e.angelegt_am and e.angelegt_am >= obergrenze
                ),
            )
            for e in eintraege
        ],
    )
