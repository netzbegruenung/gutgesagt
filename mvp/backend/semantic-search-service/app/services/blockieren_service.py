"""
Blockieren (GLOSSARY.md "Blockieren", Schalter ``blockieren``): welche Kennungen eine
angemeldete Person nicht mehr sieht.

``blockierte_kennungen`` fragen die Stellen, die Mitwirkung anderer ausliefern (Suche,
Neueste, Fangkorb), bevor ``personen_fuer_aufrufer`` die Kennungen leert. Ohne Schalter,
ohne Anmeldung oder wenn die Datenbank nicht antwortet, ist die Menge leer: Dann sieht
die Person alles wie ohne die Funktion, und die Antwort scheitert nicht daran.
"""

from typing import FrozenSet, Iterable, List, Optional, TypeVar

from core.logging import get_logger
from services.anzeigename_service import angemeldet
from services.schalter_service import schalter_wirksam

logger = get_logger(__name__)

T = TypeVar("T")

KEINE: FrozenSet[str] = frozenset()


def blockierte_kennungen(kennung: Optional[str]) -> FrozenSet[str]:
    if not angemeldet(kennung) or not schalter_wirksam("blockieren"):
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
