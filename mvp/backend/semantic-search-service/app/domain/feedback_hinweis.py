"""
Feedback mit der Kategorie "hinweis": "Hinweis geben" an einer Karte, Auswahl "Fehler
oder Idee zur Verbesserung" (16.12.2026, GLOSSARY.md "Hinweis geben").

Anlass: Jemand wollte helfen (Titel passte nicht mehr zum Text) und landete mangels
anderem Weg mit einer Meldung "Unangemessener Inhalt" in der Moderation. Ein Hinweis
ist keine Meldung nach Art. 16 DSA, sondern Feedback zu einem Inhalt:

- nur der Freitext, der Tag und der Inhalt (Kennung und Typ), damit Admins ihn in der
  Feedback-Liste verlinkt sehen; kein Kontakt, keine Kennung der Person;
- Frist wie jedes Feedback (services/feedback_service.py, AUFBEWAHRUNG_TAGE).
"""

from domain.content_registry import BEITRAGSTYPEN_WERTE
from domain.models.content_type import ContentType

KATEGORIE_HINWEIS = "hinweis"

# Worauf sich ein Hinweis beziehen kann: jeder Beitragstyp und Aussagen (Aussagekarte).
HINWEIS_INHALTSTYPEN = frozenset(BEITRAGSTYPEN_WERTE) | {ContentType.STATEMENT.value}
