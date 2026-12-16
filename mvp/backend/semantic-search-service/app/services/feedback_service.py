"""
Feedback an das Team (#343): ein Freitext und optional eine Kontaktangabe, die
Admins im Admin-Dashboard lesen. Keine Mail, kein externer Dienst.

Gespeichert wird nur, was die Person selbst eingibt, und der Tag:

- keine Kennung und keine Sitzung, auch nicht bei angemeldeten Personen. Wer eine
  Antwort will, schreibt einen Kontakt dazu; sonst bleibt das Feedback anonym;
- kein Zeitpunkt, nur der UTC-Tag. Ein genauer Zeitpunkt liesse sich mit
  Anwendungsprotokollen oder Suchereignissen derselben Minute verbinden.

Nach AUFBEWAHRUNG_TAGE loescht loeschen_im_takt, ein eigener Hintergrund-Task aus
main.py, die ganze Zeile, Kontakt eingeschlossen, taeglich und zusaetzlich um
Mitternacht (UTC). Wie bei den Suchen ohne Treffer haengt er nicht am abschaltbaren
Bereinigungsjob: Die Frist steht im Loeschkonzept ohne Bedingung.

Admins markieren Feedback als erledigt und nehmen das zurueck; das aendert die
Frist nicht. Vorher loeschen koennen sie es einzeln (#425).

Feedback der Kategorie "gestoert" (Knopf "Was hat dich gestört?", Schalter
feedback_gestoert) traegt nie einen Kontakt und hat eine eigene Frist: Ab
GESTOERT_GELOESCHT_AB loescht derselbe Lauf alle Eintraege der Kategorie
(domain/feedback_gestoert.py).

Feedback der Kategorie "hinweis" ("Hinweis geben" an einer Karte) traegt nie einen
Kontakt, dafuer Kennung und Typ des Inhalts, um den es geht; Frist wie alles Feedback
(domain/feedback_hinweis.py).
"""

import asyncio
import uuid
from dataclasses import dataclass
from datetime import date, timedelta
from typing import List, Optional

from core.logging import get_logger
from domain.feedback_gestoert import KATEGORIE_GESTOERT, gestoert_offen
from domain.feedback_hinweis import KATEGORIE_HINWEIS
from infrastructure.database.models import FeedbackZeile
from repositories.feedback_repository import FeedbackRepository
from utils.utc_tag import heute_utc, sekunden_bis_mitternacht

logger = get_logger(__name__)

AUFBEWAHRUNG_TAGE = 180


def gestoert_knopf_an(einstellungen=None, heute: Optional[date] = None) -> bool:
    """
    Ob der Knopf "Was hat dich gestört?" Eintraege annimmt: Basisfunktion seit dem
    Schalter-Umbau (27.11.), abschaltbar nur ueber den Not-Aus
    SEMANTIC_SEARCH_FEEDBACK_GESTOERT_AKTIV=false, und ab dem 31.12.2026 nie mehr
    (Datumspruefung, domain/feedback_gestoert.py). Der Loeschlauf haengt an keinem
    von beiden.
    """
    from services.schalter_service import notaus_wirksam

    tag = heute if heute is not None else heute_utc()
    return notaus_wirksam("feedback_gestoert", einstellungen) and gestoert_offen(tag)


TEXT_MAX = 2000
KONTAKT_MAX = 200
LIMIT_STANDARD = 100
LOESCH_TAKT_SEKUNDEN = 24 * 60 * 60


@dataclass(frozen=True)
class FeedbackEintrag:
    id: uuid.UUID
    text: str
    kontakt: Optional[str]
    eingegangen_am: date
    erledigt: bool
    # None: Knopf "Feedback"; "gestoert": Knopf "Was hat dich gestört?";
    # "hinweis": "Hinweis geben" an einer Karte, dann mit Inhalt
    kategorie: Optional[str] = None
    inhalt_id: Optional[uuid.UUID] = None
    inhalt_typ: Optional[str] = None


def _eintrag(zeile: FeedbackZeile) -> FeedbackEintrag:
    return FeedbackEintrag(
        zeile.id,
        zeile.text,
        zeile.kontakt,
        zeile.eingegangen_am,
        zeile.erledigt,
        zeile.kategorie,
        zeile.inhalt_id,
        zeile.inhalt_typ,
    )


def aufbewahrungsgrenze(heute: Optional[date] = None) -> date:
    """Der aelteste Tag, der bleibt; alles davor wird geloescht."""
    return (heute or heute_utc()) - timedelta(days=AUFBEWAHRUNG_TAGE)


class FeedbackService:
    def __init__(self, repository: FeedbackRepository):
        self._repository = repository

    def senden(
        self,
        text: str,
        kontakt: Optional[str],
        heute: Optional[date] = None,
        kategorie: Optional[str] = None,
    ) -> None:
        if kategorie == KATEGORIE_GESTOERT:
            # Freitext ohne Kennung (Jura 26.11., Punkt g): nie ein Kontakt
            kontakt = None
        self._repository.anlegen(text, kontakt, heute or heute_utc(), kategorie)

    def hinweis_senden(
        self,
        text: str,
        inhalt_id: uuid.UUID,
        inhalt_typ: str,
        heute: Optional[date] = None,
    ) -> None:
        """ "Hinweis geben": Freitext zu einem Inhalt, nie mit Kontakt."""
        self._repository.anlegen(
            text,
            None,
            heute or heute_utc(),
            KATEGORIE_HINWEIS,
            inhalt_id=inhalt_id,
            inhalt_typ=inhalt_typ,
        )

    def neueste(
        self, limit: int = LIMIT_STANDARD, erledigt: Optional[bool] = None
    ) -> List[FeedbackEintrag]:
        """Das Neueste zuerst; mit erledigt nur offenes (False) oder erledigtes (True)."""
        return [_eintrag(z) for z in self._repository.neueste(limit, erledigt)]

    def erledigt_setzen(
        self, feedback_id: uuid.UUID, erledigt: bool
    ) -> Optional[FeedbackEintrag]:
        """None, wenn es das Feedback nicht (mehr) gibt."""
        zeile = self._repository.erledigt_setzen(feedback_id, erledigt)
        return None if zeile is None else _eintrag(zeile)

    def loeschen(self, feedback_id: uuid.UUID) -> bool:
        """Ein Feedback samt Kontakt loeschen; False, wenn es das nicht (mehr) gibt."""
        return self._repository.loeschen(feedback_id)

    def alte_loeschen(self, heute: Optional[date] = None) -> int:
        """
        Feedback vor der Aufbewahrungsgrenze loeschen, nach dem Ende der Startphase
        dazu alles der Kategorie "gestoert"; liefert die Zahl der Zeilen.
        """
        heute = heute or heute_utc()
        geloescht = self._repository.loeschen_vor(aufbewahrungsgrenze(heute))
        if not gestoert_offen(heute):
            geloescht += self._repository.loeschen_kategorie(KATEGORIE_GESTOERT)
        return geloescht


async def loeschen_im_takt(
    service: FeedbackService, takt_sekunden: float = LOESCH_TAKT_SEKUNDEN
) -> None:
    """
    Hintergrund-Task: loescht altes Feedback sofort und dann taeglich, spaetestens
    aber um Mitternacht (UTC), bis er abgebrochen wird.
    """
    while True:
        try:
            geloescht = await asyncio.to_thread(service.alte_loeschen)
            logger.info(f"Deleted {geloescht} old feedback entries")
        except Exception as e:
            logger.error(
                f"Error during feedback cleanup: {type(e).__name__}", exc_info=True
            )
        await asyncio.sleep(min(takt_sekunden, sekunden_bis_mitternacht() + 1))
