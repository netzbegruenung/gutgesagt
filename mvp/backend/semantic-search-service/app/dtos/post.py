from uuid import UUID
from pydantic import BaseModel, Field, field_validator
from typing import List, Optional

from domain.cc0_hinweis import Cc0Wortlaut
from domain.models.punkteflug import PunkteflugResponse
from domain.models.post import Post
from dtos.antwort_auf import AntwortAufAnfrage, AntwortAufErgebnis
from dtos.beitrag import PostResponse, PostTreffer
from utils.aufzaehlung import beitrag_mit_punkten


### AddPost ###


class AddPostRequest(AntwortAufAnfrage):
    # Worauf der Post antwortet (statement_id, statement_text, themen): optional,
    # wie beim Kommentar (#619, dtos/antwort_auf.py).
    post: Post
    # Kennung des CC0-Hinweises, den die Person beim Speichern gesehen hat (#431,
    # domain/cc0_hinweis.py).
    cc0_wortlaut: Cc0Wortlaut = None

    # Aufzaehlung: "* " und "- " am Zeilenanfang werden zu "• " (utils/aufzaehlung.py).
    @field_validator("post")
    @classmethod
    def aufzaehlung_mit_punkten(cls, beitrag):
        return beitrag_mit_punkten(beitrag)


class AddPostResponse(AntwortAufErgebnis):
    id: UUID
    # Flug und Level (Schalter punkteflug); null ohne Schalter oder ohne Punkte
    punkteflug: Optional[PunkteflugResponse] = None


### GetAll ###


class PostGetAllResponse(BaseModel):
    results_count: int
    results: List[PostResponse]
    total_records_count: int


### SearchPost ###


class SearchPostByTextRequest(BaseModel):
    """
    Grenzen wie bei der Hauptsuche (dtos/search.py, SearchByTextRequest): Ohne sie
    liess ein angemeldetes Konto beliebig lange Texte einbetten und beliebig viele
    Treffer holen.
    """

    query_text: str = Field(..., min_length=1, max_length=1000)
    limit: int = Field(default=10, ge=1, le=100)


class PostSearchResponse(BaseModel):
    results: List[PostTreffer]
