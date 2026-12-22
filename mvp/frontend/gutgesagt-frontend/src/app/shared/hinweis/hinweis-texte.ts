/**
 * Texte von „Hinweis geben“ an Beitrags- und Aussagekarte (16.12.2026, GLOSSARY.md
 * „Hinweis geben“). An einer Stelle, damit Karte, Dialog und Tests dieselben Wörter nutzen.
 * Die dritte Wahl und der Satz unter dem Feld folgen der Jura-Prüfung vom 16.12.2026
 * (Art. 16 DSA: der Meldeweg bleibt leicht zu finden).
 */
export const HINWEIS_TEXTE = {
  // Seit 22.12.2026 „Melden“ im ⋮-Menü der Karte (Maintainer), vorher „Hinweis geben“ mit Fähnchen
  eintrag: 'Melden',
  frage: 'Was ist los?',
  fehlerOderIdee: 'Fehler oder Idee zur Verbesserung',
  passtNicht: 'Passt nicht zu meiner Suche',
  verstoss: 'Verstößt gegen Regeln oder Recht (melden)',
  feldLabel: 'Was sollten wir wissen?',
  feldPlatzhalter: 'Etwa: Der Titel passt nicht zum Text.',
  zumMeldeweg: 'Geht es um einen Verstoß gegen Regeln oder Recht?',
  zumMeldewegLink: 'Dann hier melden.',
  // 17.12.2026 (Maintainer: „lieber Datenschutz-Link als individueller Erklärsatz“): statt des
  // Satzes ein Link auf den Abschnitt „Feedback“ der DSE, der Text, Inhalt, Tag, „weder Kennung
  // noch Sitzungskennung“ und „nur Administratorinnen und Administratoren“ nennt.
  datenHinweis: 'Was mit deinem Hinweis passiert:',
  datenHinweisLink: 'Datenschutz',
  datenHinweisZiel: '/datenschutz#feedback',
  danke: 'Danke! Die Redaktion schaut sich das an.',
  fehler: 'Das wurde nicht gesendet. Bitte versuch es noch einmal.',
  zuViele: 'Gerade kam sehr viel an. Bitte versuch es in ein paar Minuten noch einmal.',
} as const;

/** Vorgelesener Name des Eintrags an der Karte, je nach Inhalt. */
export function hinweisBeschriftung(art: 'beitrag' | 'aussage'): string {
  // Das sichtbare Wort steht vorn (WCAG 2.5.3, Label in Name).
  return art === 'aussage' ? 'Melden: diese Aussage' : 'Melden: diesen Beitrag';
}
