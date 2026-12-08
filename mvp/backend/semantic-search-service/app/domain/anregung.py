"""
Anregungen Stufe 1 (#804, GLOSSARY.md "Anregung"): Ein Post erscheint zusaetzlich als
Anregung zum Selbstposten, mit Kniff, Lernpunkten und optional einer Kopiervorlage.

Alle drei schreibt die Person in eigenen Worten; nichts davon stammt vom Original
(Jura-Ampel 09.12.2026, Bedingung 5). Ohne den Schalter ``anregungen`` speichert der
Server sie nicht (``ohne_anregung``).

Verwandt sind zwei Posts mit demselben Link oder demselben "Gepostet von": Eine Meldung
oder ein Widerspruch des Originalkontos erfasst sie alle (Bedingung 2, Art. 21 DSGVO).
"""

import re
from typing import TYPE_CHECKING, Any, Literal, Mapping, Optional, Set, Tuple, Union

from domain.link_vergleich import gleicher_link

if TYPE_CHECKING:  # pragma: no cover
    from domain.models.post import Post

# Die feste Liste (Wert, Name) in Anzeigereihenfolge; Werte nie umbenennen, gespeicherte
# Posts tragen sie. Das Frontend fuehrt dieselbe Liste in shared/kniffe.ts.
KNIFFE: Tuple[Tuple[str, str], ...] = (
    ("humor", "Humor"),
    ("vorleben", "Vorleben"),
    ("zahl_im_alltag", "Zahl im Alltag"),
    ("vorher_nachher", "Vorher – nachher"),
    ("von_vor_ort", "Von vor Ort"),
    ("mitmachen", "Mitmachen"),
)
Kniff = Literal[
    "humor", "vorleben", "zahl_im_alltag", "vorher_nachher", "von_vor_ort", "mitmachen"
]

KNIFFE_HOECHSTENS = 2
LERNPUNKTE_HOECHSTENS = 3
LERNPUNKT_MAX = 280
KOPIERVORLAGE_MAX = 2000

# Warum zwei Posts verwandt sind
VERWANDT_LINK = "link"
VERWANDT_GEPOSTET_VON = "gepostet_von"


def ohne_anregung(post: "Post") -> "Post":
    """Derselbe Post ohne Kniff, Lernpunkte und Kopiervorlage (Schalter aus)."""
    return post.model_copy(
        update={"kniffe": [], "lernpunkte": [], "kopiervorlage": None}
    )


def gepostet_von_vergleichsform(author: Optional[str]) -> Optional[str]:
    """Ein Konto ohne "@", Leerraum und Gross/klein; leer: None."""
    if not author:
        return None
    form = re.sub(r"\s+", "", author).lstrip("@").casefold()
    return form or None


def _angaben(post: Union["Post", Mapping[str, Any]]) -> Tuple[Any, Any, Any]:
    """Link, "Gepostet von" und Plattform eines Posts oder seiner Payload (Moderation)."""
    if isinstance(post, Mapping):
        return post.get("url"), post.get("author"), post.get("platform")
    return post.url, post.author, post.platform


def _plattform_form(plattform: Any) -> Optional[str]:
    form = str(plattform or "").strip().casefold()
    return form or None


def verwandt(
    post: Union["Post", Mapping[str, Any]], anderer: Union["Post", Mapping[str, Any]]
) -> Set[str]:
    """Warum zwei Posts verwandt sind: derselbe Link, dasselbe "Gepostet von", beides.

    Dasselbe "Gepostet von" zählt nur auf derselben Plattform: @solar auf Instagram
    ist nicht Solar auf X (Review #959).
    """
    url, autor, plattform = _angaben(post)
    andere_url, anderer_autor, andere_plattform = _angaben(anderer)
    gruende: Set[str] = set()
    if gleicher_link(url, andere_url):
        gruende.add(VERWANDT_LINK)
    konto = gepostet_von_vergleichsform(autor)
    if (
        konto is not None
        and konto == gepostet_von_vergleichsform(anderer_autor)
        and _plattform_form(plattform) is not None
        and _plattform_form(plattform) == _plattform_form(andere_plattform)
    ):
        gruende.add(VERWANDT_GEPOSTET_VON)
    return gruende
