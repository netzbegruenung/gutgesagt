"""
Seitenaufrufe je Seite und Tag, ohne Cookie, ohne Besuchermerkmal und ohne die
IP-Adresse zu speichern (#761, GLOSSARY.md "Aufruf"; Umbau nach Jura 09.12.2026).

Gezaehlt wird am Server, aus Abrufen, die die App ohnehin macht
(middleware/aufrufe_zaehlen.py): die neuesten Beitraege der Startseite, eine Suche, die
Aussagen eines Themas und ein Beitrag. Der Browser schickt dafuer keine eigene Anfrage
und legt nichts ab (§ 25 TDDDG greift nicht).

- Gespeichert wird je Seite und UTC-Tag nur eine Zahl (``aufrufe_seiten``): die Seite
  ist "start", "suche", "thema|<Schluessel>" oder "beitrag|<ID>", ohne Suchtext. Die
  Zeilen loescht die Loeschfrist nach ``AUFRUFE_TAGE`` (services/loeschfristen_service.py).
- Besucher zaehlen wir nicht mehr: kein Tagespseudonym, keine Wiederholsperre. Die
  Kennzahl "Besucher" gibt es deshalb nicht; Nachladen zaehlt als weiterer Aufruf.
- Gegen Schreiblast bleibt nur die Drosselung je Anschluss im Arbeitsspeicher
  (utils/rate_limiter.py); sie kennt die Seite nicht.
- Nur mit dem Schalter ``aufrufe_zaehlen`` (Obergrenze ``SEMANTIC_SEARCH_AUFRUFE_ZAEHLEN_AKTIV``,
  Standard aus). Ist er aus, zaehlt nichts und nichts wird gespeichert.
"""

import re
import uuid
from datetime import date, datetime, timezone
from typing import Optional, Tuple

from repositories.aufrufe_repository import AufrufeRepository

SCHALTER = "aufrufe_zaehlen"
# Loeschfrist der Zeilen je Seite und Tag (wie die Ankuenfte, docs/LOESCHKONZEPT.md)
AUFRUFE_TAGE = 365
# Laengere Seitenschluessel zaehlen nicht (die Spalte ist so lang)
SEITE_HOECHSTENS = 200

# Abrufe, die einen Aufruf ausmachen: Methode, Pfad -> Seite. Bei Beitrag und Thema
# traegt die Seite die ID, damit je Beitrag gezaehlt wird.
_SEITEN: Tuple[Tuple[str, "re.Pattern[str]", str], ...] = (
    ("GET", re.compile(r"^/api/v1/content/recent$"), "start"),
    ("GET", re.compile(r"^/api/v1/content/beitrag/([^/]+)$"), "beitrag"),
    ("POST", re.compile(r"^/api/v1/search/searchByText$"), "suche"),
    ("GET", re.compile(r"^/api/v1/search/thema/([^/]+)$"), "thema"),
)


def heute_utc() -> date:
    return datetime.now(timezone.utc).date()


def seite_von(methode: str, pfad: str) -> Optional[str]:
    """Die Seite, die dieser Abruf anzeigt, oder None, wenn er kein Aufruf ist."""
    for erwartet, muster, name in _SEITEN:
        if methode != erwartet:
            continue
        treffer = muster.match(pfad)
        if treffer:
            schluessel = treffer.group(1) if treffer.groups() else None
            if name == "beitrag":
                # Eine ID in jeder Schreibweise zaehlt unter demselben Schluessel
                try:
                    schluessel = str(uuid.UUID(schluessel))
                except ValueError:
                    return None
            seite = f"{name}|{schluessel}" if schluessel else name
            return seite if len(seite) <= SEITE_HOECHSTENS else None
    return None


def zaehlen(repository: AufrufeRepository, seite: str, tag: date) -> None:
    """Einen Aufruf dieser Seite an diesem Tag zaehlen; nichts zur Person."""
    repository.zaehlen(tag, seite)
