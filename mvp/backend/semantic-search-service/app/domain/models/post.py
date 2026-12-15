from typing import List, Optional
from pydantic import Field, field_validator

from domain.anregung import (
    KNIFFE_HOECHSTENS,
    KOPIERVORLAGE_MAX,
    LERNPUNKT_MAX,
    LERNPUNKTE_HOECHSTENS,
    Kniff,
)

from domain.models.content_type import ContentType
from domain.models.base_content import (
    BaseContent,
    BaseContentDbEntry,
    BaseContentSearchResult,
)


class Post(BaseContent):
    """
    A social-media post captured as searchable political content.

    The 'text' field inherited from BaseContent holds the post body used for
    semantic search. The fields below carry the post-specific provenance and
    engagement metadata that make a Post distinct from generic text.

    Attributes:
    -----------
    title: str
        Short title/headline for the post.
    platform: str
        Source platform of the post (e.g. "mastodon", "bluesky", "x").
    author: Optional[str]
        Handle/name of the post's original author on the source platform
        (distinct from the Gut gesagt user who imported it).
    url: Optional[str]
        Permalink to the original post.
    engagement: int
        Aggregate engagement count (likes/boosts/replies) at import time.
    """

    content_type: ContentType = ContentType.POST

    title: str = Field(
        ...,
        min_length=3,
        max_length=500,
        description=(
            "Title/headline of the post. Generous upper bound because the title may "
            "be derived from the post body when no explicit title is supplied "
            "(common short-form platform bodies run up to ~500 chars)."
        ),
    )
    platform: str = Field(..., description="Source platform of the post")
    # Optional (#618): leer, wenn kein Konto genannt werden soll.
    author: Optional[str] = Field(
        default=None, description="Original author handle on the platform, if public"
    )
    url: Optional[str] = None
    engagement: int = 0

    # Anregungen Stufe 1 (#804, domain/anregung.py): nur mit dem Schalter anregungen
    # gespeichert, alles in eigenen Worten. Altbestand hat sie nicht.
    kniffe: List[Kniff] = Field(default_factory=list)
    lernpunkte: List[str] = Field(default_factory=list)
    kopiervorlage: Optional[str] = Field(default=None, max_length=KOPIERVORLAGE_MAX)

    @field_validator("kniffe")
    @classmethod
    def kniffe_ohne_doppelte(cls, kniffe):
        eindeutig = list(dict.fromkeys(kniffe))
        if len(eindeutig) > KNIFFE_HOECHSTENS:
            raise ValueError(f"Höchstens {KNIFFE_HOECHSTENS} Kniffe")
        return eindeutig

    @field_validator("lernpunkte", mode="before")
    @classmethod
    def lernpunkte_ohne_leere(cls, punkte):
        if punkte is None:
            return []
        if isinstance(punkte, list):
            # Nicht-Text bleibt stehen und scheitert danach an der Typpruefung.
            return [
                p.strip() if isinstance(p, str) else p
                for p in punkte
                if not isinstance(p, str) or p.strip()
            ]
        return punkte

    @field_validator("lernpunkte")
    @classmethod
    def lernpunkte_begrenzt(cls, punkte):
        if len(punkte) > LERNPUNKTE_HOECHSTENS:
            raise ValueError(f"Höchstens {LERNPUNKTE_HOECHSTENS} Lernpunkte")
        if any(len(p) > LERNPUNKT_MAX for p in punkte):
            raise ValueError(f"Ein Lernpunkt hat höchstens {LERNPUNKT_MAX} Zeichen")
        return punkte

    @field_validator("kopiervorlage", mode="before")
    @classmethod
    def leere_vorlage_ist_keine(cls, vorlage):
        if isinstance(vorlage, str):
            return vorlage.strip() or None
        return vorlage


class PostDbEntry(Post, BaseContentDbEntry):
    """
    Representing a post with additional metadata for indexing.
    """

    # Wie bei Kommentar und Hintergrundinfo: die Suche traegt die Nutzung in jedes
    # Ergebnis ein (SearchOrchestrator.enrich_with_usage).
    usage_count: Optional[int] = None


class PostSearchResult(PostDbEntry, BaseContentSearchResult):
    """
    Representing a post entry with score and additional result metadata.
    """
