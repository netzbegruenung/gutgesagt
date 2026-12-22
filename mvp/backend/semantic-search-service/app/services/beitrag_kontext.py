"""
Was die Beitragsseite unter der Karte zeigt (#603): die Aussage, auf die der
Beitrag antwortet, und weitere Antworten zu ihr.

Die Verknuepfung steht an der Aussage (replysuggestions); gefunden wird sie ueber
das abgeleitete Payload-Feld antwort_ids (utils/antwort_ids.py). Antwortet ein
Beitrag auf mehrere Aussagen, gilt die, zu der er am besten passt (Relevanz des
Antwortvorschlags), bei Gleichstand die aeltere.

Gezeigt wird nur Sichtbares: Die Aussage muss sichtbar sein, gesperrte und
geloeschte Antworten fallen weg. Eine Aussage mit dieser Antwort ist beantwortet
und damit keine unbeantwortete Suchanfrage einer einzelnen Person (#436).
"""

import uuid
from dataclasses import dataclass, field
from typing import Dict, FrozenSet, List, Optional

from domain.models.statement import AntwortKurz, StatementDbEntry, angelegt_am
from domain.themen import NACH_SCHLUESSEL
from core.logging import get_logger
from services.blockieren_service import ausblendbar

logger = get_logger(__name__)

# Wie viele weitere Antworten die Seite zeigt; der Rest steht in der Suche, auf die
# "Antwort auf" verlinkt.
WEITERE_ANTWORTEN_HOECHSTENS = 5
# Wie viele Antwortvorschlaege einer Aussage hoechstens nachgeschlagen werden.
VORSCHLAEGE_HOECHSTENS = 50


@dataclass
class AussageKurz:
    id: uuid.UUID
    text: str
    # Schluessel der Themen in der Reihenfolge der Liste; die Seite zeigt sie und
    # bietet Angemeldeten das Zuordnen an (themen_ergaenzen). None: nicht
    # nachschlagbar, dann kein Zuordnen (es ersetzte die vorhandenen Themen).
    themen: Optional[List[str]] = field(default_factory=list)


@dataclass
class BeitragKontext:
    aussage: Optional[AussageKurz] = None
    weitere_antworten: List[AntwortKurz] = field(default_factory=list)

    def als_json(self) -> dict:
        return {
            "aussage": (
                {
                    "id": str(self.aussage.id),
                    "text": self.aussage.text,
                    "themen": (
                        None
                        if self.aussage.themen is None
                        else [
                            {
                                "schluessel": t.schluessel,
                                "name": t.name,
                                "motiv": t.motiv,
                            }
                            for t in (
                                NACH_SCHLUESSEL.get(s) for s in self.aussage.themen
                            )
                            if t is not None
                        ]
                    ),
                }
                if self.aussage
                else None
            ),
            "weitere_antworten": [
                antwort.model_dump(mode="json") for antwort in self.weitere_antworten
            ],
        }


def _relevanz(aussage: StatementDbEntry, beitrag_id: uuid.UUID) -> float:
    return max(
        (v.relevance for v in aussage.replysuggestions if v.id == beitrag_id),
        default=0.0,
    )


def aussage_waehlen(
    aussagen: List[StatementDbEntry], beitrag_id: uuid.UUID
) -> Optional[StatementDbEntry]:
    """Die Aussage, zu der der Beitrag am besten passt; bei Gleichstand die aeltere."""
    if not aussagen:
        return None
    return min(
        aussagen,
        key=lambda a: (-_relevanz(a, beitrag_id), angelegt_am(a), str(a.id)),
    )


def themen_ergaenzen(kontext: BeitragKontext, themen_service) -> None:
    """Die Themen der Aussage nachtragen (AussageThemenService.themen_von)."""
    if kontext.aussage is not None:
        kontext.aussage.themen = themen_service.themen_von([kontext.aussage.id]).get(
            kontext.aussage.id, []
        )


async def antworten_ohne_blockierte(
    antworten: List[AntwortKurz], blockiert: FrozenSet[str], statement_service
) -> List[AntwortKurz]:
    """
    Die Antworten ohne die blockierter Personen (GLOSSARY.md "Blockieren"). Posts und
    Bilder bleiben, sie sind anonym. Die Autorin verlaesst den Dienst nicht.
    """
    pruefen = [a.id for a in antworten if ausblendbar(a.content_type)]
    if not blockiert or not pruefen:
        return antworten
    try:
        autoren = await statement_service.antworten_mit_autor(pruefen)
    except Exception as e:
        # Ohne Autorinnen keine Kommentare und Texte: lieber zu wenig als Blockierte.
        # Aussage, Posts und Bilder bleiben.
        logger.warning(f"Autorinnen weiterer Antworten fehlen: {type(e).__name__}")
        return [a for a in antworten if not ausblendbar(a.content_type)]
    return [
        a for a in antworten if not (a.id in autoren and autoren[a.id][1] in blockiert)
    ]


async def kontext_laden(
    beitrag_id: uuid.UUID,
    statement_service,
    blockiert: FrozenSet[str] = frozenset(),
) -> BeitragKontext:
    aussage = aussage_waehlen(
        await statement_service.zu_antwort(beitrag_id), beitrag_id
    )
    if aussage is None:
        return BeitragKontext()

    andere = sorted(
        (v for v in aussage.replysuggestions if v.id != beitrag_id),
        key=lambda v: -v.relevance,
    )
    ids = list(dict.fromkeys(v.id for v in andere))[:VORSCHLAEGE_HOECHSTENS]
    weitere = await antworten_ohne_blockierte(
        await statement_service.sichtbare_antworten(ids), blockiert, statement_service
    )
    return BeitragKontext(
        aussage=AussageKurz(id=aussage.id, text=aussage.text),
        weitere_antworten=weitere[:WEITERE_ANTWORTEN_HOECHSTENS],
    )


async def aussagen_fuers_album(
    beitrag_ids: List[uuid.UUID], statement_service, themen_service
) -> Dict[uuid.UUID, dict]:
    """
    Fuer das Album in "Meine Beitraege": je Beitrag die Aussage, auf die er antwortet
    (dieselbe Wahl wie auf der Beitragsseite, aussage_waehlen), mit ihren Themen.
    Zwei Abfragen fuer alle Beitraege, keine je Beitrag. Beitraege ohne sichtbare
    Aussage fehlen im Ergebnis; das Album fuehrt sie unter "Ohne Thema".
    """
    je_beitrag = await statement_service.zu_antworten(beitrag_ids)
    gewaehlt = {
        beitrag_id: aussage
        for beitrag_id, aussagen in je_beitrag.items()
        if (aussage := aussage_waehlen(aussagen, beitrag_id)) is not None
    }
    themen = themen_service.themen_von({a.id for a in gewaehlt.values()})
    return {
        beitrag_id: {
            "id": aussage.id,
            "text": aussage.text,
            "themen": [
                {"schluessel": t.schluessel, "name": t.name, "motiv": t.motiv}
                for t in (NACH_SCHLUESSEL.get(s) for s in themen.get(aussage.id, []))
                if t is not None
            ],
        }
        for beitrag_id, aussage in gewaehlt.items()
    }
