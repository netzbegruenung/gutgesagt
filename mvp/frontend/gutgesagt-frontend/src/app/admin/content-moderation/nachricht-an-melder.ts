/**
 * Eigene Nachricht an die meldende Person beim Abweisen und Sperren (16.12.2026). Sie geht
 * zusätzlich zum festen Text in die Mail (meldung_mitteilen.py) und steht nur da, wo die
 * Meldung eine Adresse trägt. Grenze wie im Suchdienst (NACHRICHT_MAX).
 */
export const NACHRICHT_AN_MELDER_MAX = 2000;

export const NACHRICHT_LABEL = 'Nachricht an die meldende Person';

/**
 * Sperren schreibt allen offenen Meldungen zum Inhalt mit Adresse dieselbe Nachricht (Review zu
 * #1081): Bei mehr als einer Meldung sagt das Feld das.
 */
export const NACHRICHT_LABEL_MEHRZAHL = 'Nachricht an die meldenden Personen';
export const NACHRICHT_AN_ALLE = 'Geht an alle, die diesen Inhalt gemeldet haben.';

/** Hinweis am Feld (Jura 16.12.2026, Bedingung 6). */
export const NACHRICHT_HINWEIS = 'Keine Namen oder Angaben über andere, auch nicht über die Autorin oder den Autor.';

/**
 * Kurzer Vorschlag, editierbar (Review zu #1081): Die Entscheidung selbst sagt schon der feste Teil
 * der Mail, deshalb nur der Dank.
 */
export const NACHRICHT_VORSCHLAG = {
  abweisen: 'Danke für deine Meldung!',
  sperren: 'Danke für deine Meldung!',
} as const;
