from uuid import UUID
from pydantic import BaseModel, field_validator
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
    query_text: str
    limit: int = 10


class PostSearchResponse(BaseModel):
    results: List[PostTreffer]
