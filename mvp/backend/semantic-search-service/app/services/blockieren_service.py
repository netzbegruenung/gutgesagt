"""
Blockieren (GLOSSARY.md "Blockieren", Schalter ``blockieren``): welche Kennungen eine
angemeldete Person nicht mehr sieht.

``blockierte_kennungen`` fragen die Stellen, die Mitwirkung anderer ausliefern (Suche,
Neueste, Fangkorb, Satz-Feed, weitere Antworten der Beitragsseite, Netz, Oft genutzt, Konter-Probe,
beste Antworten der Themenseite), bevor
``personen_fuer_aufrufer`` die Kennungen leert. Ohne Schalter, ohne Anmeldung, fuer
Admins (sie moderieren und sehen alles) oder wenn die Datenbank nicht antwortet, ist die
Menge leer: Dann sieht die Person alles wie ohne die Funktion, und die Antwort scheitert
nicht daran.
"""

from typing import TYPE_CHECKING, FrozenSet, Iterable, List, TypeVar

from core.logging import get_logger
from services.anzeigename_service import angemeldet
from services.schalter_service import schalter_wirksam

if TYPE_CHECKING:
    from services.beitrag_fuer_aufrufer import Aufrufer

logger = get_logger(__name__)

T = TypeVar("T")

KEINE: FrozenSet[str] = frozenset()

# Posts und Bilder bleiben beim Blockieren sichtbar (Entscheidung Maintainer 10.12.2026, so
# steht es in der Datenschutzerklaerung). Die fruehere Begruendung hier, sie seien "auch fuer
# Angemeldete anonym", stimmt nur fuer /content/recent (api/v1/content.py NUR_ANONYM): In der
# Suche, auf der Beitragsseite und unter /post und /image sehen Angemeldete den Anzeigenamen.
# Bevor der Schalter "blockieren" an geht, ist deshalb zu entscheiden, ob sie dort mit
# ausgeblendet werden (Gegenpruefung 26.12.2026).
NIE_AUSBLENDEN: FrozenSet[str] = frozenset({"post", "image"})


def ausblendbar(content_type) -> bool:
    """Ob Beitraege dieses Typs mit einer blockierten Person wegfallen duerfen."""
    return getattr(content_type, "value", content_type) not in NIE_AUSBLENDEN


def blockierte_kennungen(aufrufer: "Aufrufer") -> FrozenSet[str]:
    """Wen der Aufrufer blockiert; fuer Admins nie jemanden (an jeder Stelle gleich)."""
    kennung = aufrufer.kennung
    if (
        not angemeldet(kennung)
        or aufrufer.ist_admin
        or not schalter_wirksam("blockieren")
    ):
        return KEINE
    try:
        from repositories.blockierung_repository import get_blockierung_repository

        return get_blockierung_repository().kennungen(kennung)
    except Exception as e:
        logger.error(
            f"Blockierte Kennungen nicht gelesen: {type(e).__name__}", exc_info=True
        )
        return KEINE


def ohne_blockierte(
    objekte: Iterable[T], blockiert: FrozenSet[str], kennung_feld: str
) -> List[T]:
    """Die Objekte ohne die, deren ``kennung_feld`` blockiert ist."""
    objekte = list(objekte)
    if not blockiert:
        return objekte
    return [o for o in objekte if getattr(o, kennung_feld, None) not in blockiert]
