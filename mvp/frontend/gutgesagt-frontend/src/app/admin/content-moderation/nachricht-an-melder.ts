/**
 * Eigene Nachricht an die meldende Person beim Abweisen und Sperren (16.12.2026). Sie geht
 * zusätzlich zum festen Text in die Mail (meldung_mitteilen.py) und steht nur da, wo die
 * Meldung eine Adresse trägt. Grenze wie im Suchdienst (NACHRICHT_MAX).
 */
export const NACHRICHT_AN_MELDER_MAX = 2000;

export const NACHRICHT_LABEL = 'Nachricht an die meldende Person';

/** Hinweis am Feld (Jura 16.12.2026, Bedingung 6). */
export const NACHRICHT_HINWEIS = 'Keine Namen oder Angaben über andere, auch nicht über die Autorin oder den Autor.';

/** Freundliche Vorschläge, editierbar. */
export const NACHRICHT_VORSCHLAG = {
  abweisen: 'Danke für deinen Hinweis. Wir haben den Beitrag geprüft: Er verstößt nicht gegen unsere Regeln.',
  sperren: 'Danke für deine Meldung. Wir haben den Beitrag gesperrt.',
} as const;
