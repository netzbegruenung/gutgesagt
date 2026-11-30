"""
Suchrueckmeldung (GLOSSARY.md): Auf der Ergebnisseite sagt eine Person "Passt nicht
zu meiner Suche" an einem Treffer oder "Nichts Passendes dabei" unter allen. Admins
lesen das in der Liste "Unpassende Treffer" und verbessern damit die Suche. Keine
Mail, kein externer Dienst.

Gespeichert wird, was die Seite gezeigt hat, und was die Person selbst eingibt:

- Suchtext, erkannte Aussage (ID und Wortlaut), Themenfilter, die gezeigten Treffer
  (Beitrags-IDs in Reihenfolge, je Gruppe "beste"/"weniger" und Rohscore), der
  markierte Treffer oder keiner ("nichts passend"), optional ein kurzer Freitext;
- keine Kennung, keine Sitzung, kein Pseudonym und keine Adresse, auch nicht bei
  angemeldeten Personen;
- kein Zeitpunkt, nur der UTC-Tag (wie beim Feedback: ein genauer Zeitpunkt liesse
  sich mit Protokollen oder Suchereignissen derselben Minute verbinden).

Nach AUFBEWAHRUNG_TAGE loescht loeschen_im_takt, ein eigener Hintergrund-Task aus
main.py, die ganze Zeile, taeglich und zusaetzlich um Mitternacht (UTC), erledigt
oder nicht. Er haengt nicht am Not-Aus: Auch abgeschaltet laeuft die Frist ab.
Admins markieren als erledigt (umkehrbar) und loeschen einzeln.

Basisfunktion mit Not-Aus suche_rueckmeldung (services/schalter_service.py NOTAUS):
SEMANTIC_SEARCH_SUCHE_RUECKMELDUNG_AKTIV=false schaltet das Senden ab.
"""

import asyncio
import uuid
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Dict, List, Optional

from core.logging import get_logger
from dtos.statement import AUSSAGE_MAX_ZEICHEN
from infrastructure.database.models import SucheRueckmeldungZeile
from repositories.suche_rueckmeldung_repository import SucheRueckmeldungRepository
from utils.utc_tag import heute_utc, sekunden_bis_mitternacht

logger = get_logger(__name__)

NOTAUS_NAME = "suche_rueckmeldung"
AUFBEWAHRUNG_TAGE = 90
# Jura 30.11.: Suchtext ungekuerzt bis 500 Zeichen (das Suchfeld nimmt 1000, das
# Frontend schickt hoechstens die ersten 500)
SUCHTEXT_MAX = 500
# Wie die Aussage selbst (dtos/statement.py)
AUSSAGE_TEXT_MAX = AUSSAGE_MAX_ZEICHEN
ID_MAX = 100
THEMA_MAX = 100
FREITEXT_MAX = 300
# Mehr Karten zeigt die Ergebnisseite nicht auf einmal; mehr nimmt der Endpunkt nicht an
TREFFER_MAX = 100
LIMIT_STANDARD = 100
LOESCH_TAKT_SEKUNDEN = 24 * 60 * 60


def rueckmeldung_an(einstellungen=None) -> bool:
    """Ob das Senden laeuft: Basisfunktion, abschaltbar nur ueber den Not-Aus."""
    from services.schalter_service import notaus_wirksam

    return notaus_wirksam(NOTAUS_NAME, einstellungen)


@dataclass(frozen=True)
class GezeigterTreffer:
    beitrag_id: str
    # "beste": offen auf der Seite; "weniger": unter "Weitere, weniger passende Treffer"
    gruppe: str
    score: Optional[float] = None

    def als_dict(self) -> Dict[str, Any]:
        return {
            "beitrag_id": self.beitrag_id,
            "gruppe": self.gruppe,
            "score": self.score,
        }


@dataclass(frozen=True)
class SucheRueckmeldung:
    """Was die Person sendet; der Tag kommt im Dienst dazu."""

    suchtext: str
    gezeigte_treffer: List[GezeigterTreffer]
    # None: "Nichts Passendes dabei"
    markierter_treffer: Optional[str] = None
    aussage_id: Optional[str] = None
    aussage_text: Optional[str] = None
    themenfilter: Optional[str] = None
    freitext: Optional[str] = None


@dataclass(frozen=True)
class SucheRueckmeldungEintrag:
    id: uuid.UUID
    suchtext: str
    aussage_id: Optional[str]
    aussage_text: Optional[str]
    themenfilter: Optional[str]
    gezeigte_treffer: List[Dict[str, Any]]
    markierter_treffer: Optional[str]
    freitext: Optional[str]
    eingegangen_am: date
    erledigt: bool


def _eintrag(zeile: SucheRueckmeldungZeile) -> SucheRueckmeldungEintrag:
    return SucheRueckmeldungEintrag(
        id=zeile.id,
        suchtext=zeile.suchtext,
        aussage_id=zeile.aussage_id,
        aussage_text=zeile.aussage_text,
        themenfilter=zeile.themenfilter,
        gezeigte_treffer=list(zeile.gezeigte_treffer or []),
        markierter_treffer=zeile.markierter_treffer,
        freitext=zeile.freitext,
        eingegangen_am=zeile.eingegangen_am,
        erledigt=bool(zeile.erledigt),
    )


def aufbewahrungsgrenze(heute: Optional[date] = None) -> date:
    """Der aelteste Tag, der bleibt; alles davor wird geloescht."""
    return (heute or heute_utc()) - timedelta(days=AUFBEWAHRUNG_TAGE)


class SucheRueckmeldungService:
    def __init__(self, repository: SucheRueckmeldungRepository):
        self._repository = repository

    def senden(
        self, rueckmeldung: SucheRueckmeldung, heute: Optional[date] = None
    ) -> None:
        self._repository.anlegen(
            suchtext=rueckmeldung.suchtext,
            aussage_id=rueckmeldung.aussage_id,
            aussage_text=rueckmeldung.aussage_text,
            themenfilter=rueckmeldung.themenfilter,
            gezeigte_treffer=[
                t.als_dict() for t in rueckmeldung.gezeigte_treffer[:TREFFER_MAX]
            ],
            markierter_treffer=rueckmeldung.markierter_treffer,
            freitext=rueckmeldung.freitext,
            eingegangen_am=heute or heute_utc(),
        )

    def neueste(
        self, limit: int = LIMIT_STANDARD, erledigt: Optional[bool] = None
    ) -> List[SucheRueckmeldungEintrag]:
        """Das Neueste zuerst; mit erledigt nur offene (False) oder erledigte (True)."""
        return [_eintrag(z) for z in self._repository.neueste(limit, erledigt)]

    def erledigt_setzen(
        self, rueckmeldung_id: uuid.UUID, erledigt: bool
    ) -> Optional[SucheRueckmeldungEintrag]:
        """None, wenn es die Rueckmeldung nicht (mehr) gibt."""
        zeile = self._repository.erledigt_setzen(rueckmeldung_id, erledigt)
        return None if zeile is None else _eintrag(zeile)

    def loeschen(self, rueckmeldung_id: uuid.UUID) -> bool:
        """False, wenn es die Rueckmeldung nicht (mehr) gibt."""
        return self._repository.loeschen(rueckmeldung_id)

    def alte_loeschen(self, heute: Optional[date] = None) -> int:
        """Rueckmeldungen vor der Aufbewahrungsgrenze loeschen; liefert die Zahl."""
        return self._repository.loeschen_vor(aufbewahrungsgrenze(heute))


async def loeschen_im_takt(
    service: SucheRueckmeldungService, takt_sekunden: float = LOESCH_TAKT_SEKUNDEN
) -> None:
    """
    Hintergrund-Task: loescht alte Suchrueckmeldungen sofort und dann taeglich,
    spaetestens aber um Mitternacht (UTC), bis er abgebrochen wird.
    """
    while True:
        try:
            geloescht = await asyncio.to_thread(service.alte_loeschen)
            logger.info(f"Deleted {geloescht} old Suchrueckmeldungen")
        except Exception as e:
            logger.error(
                f"Error during Suchrueckmeldung cleanup: {type(e).__name__}",
                exc_info=True,
            )
        await asyncio.sleep(min(takt_sekunden, sekunden_bis_mitternacht() + 1))
