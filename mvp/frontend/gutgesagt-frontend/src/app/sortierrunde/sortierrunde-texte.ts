/**
 * Alle sichtbaren Texte der Themen-Runde an einer Stelle (GLOSSARY.md „Themen-Runde“;
 * Name in Sachsprache, Entscheidung Maintainer 01.12.2026). Umbenennen bleibt eine Zeile.
 * Die Texte sagen „Aussage“ wie das Glossar (Entscheidung Maintainer 01.12.: das andere
 * Wort nicht weiter ausbauen, App-weite Umbenennung nach der BDK). Seitentitel, Karte in „Dein nächster Schritt“, Knöpfe und Abschluss
 * lesen von hier. Im Code heißt die Funktion `sortierrunde`, unabhängig vom Namen.
 *
 * Die Runde bringt keine Punkte (Entscheidung Maintainer 01.12.): Kein Text verspricht
 * welche.
 */

/** Der Name der Runde, auch Seitentitel und Kopf der Seite. */
export const SORTIERRUNDE_NAME = 'Themen-Runde';

/** So viele Aussagen hat eine Runde. */
export const SORTIERRUNDE_AUSSAGEN = 3;

export const SORTIERRUNDE_TEXTE = {
  /** Karte „Dein nächster Schritt“ auf der Startseite. */
  karteSatz: `${SORTIERRUNDE_NAME}: Welche Themen passen zu drei Aussagen? Dauert etwa eine Minute.`,
  karteHinweis: 'So finden alle schneller passende Antworten zum Thema.',
  karteKnopf: '3 Aussagen einordnen',
  /** Zeile auf der Fund-Seite von Mitschreiben, unter `karteKnopf`. */
  einstiegSatz: 'Hilft, die Themen zu füllen.',

  einleitung:
    'Welche Themen passen zu dieser Aussage? Wähle bis zu drei. Nach drei Aussagen ist die Runde geschafft.',
  fortschritt: (nummer: number) => `Aussage ${nummer} von ${SORTIERRUNDE_AUSSAGEN}`,
  themenBeschriftung: 'Themen dieser Aussage',
  /** Unter den Chips: In der Runde braucht es mindestens eins. */
  themenHinweis: 'Ein bis drei Themen.',
  weiter: 'Weiter',
  speichert: 'Speichert …',
  passtKeins: 'Passt keins',
  passtKeinsHinweis: '„Passt keins“ zeigt die nächste Aussage und speichert nichts.',
  schneller: (themen: string) => `Jemand war schneller: Die vorige Aussage hatte schon Themen (${themen}).`,
  speicherFehler: 'Das hat nicht geklappt. Versuch es bitte noch einmal.',

  fertigTitel: 'Geschafft!',
  fertigSatz: (anzahl: number) =>
    anzahl === 1
      ? 'Du hast eine Aussage eingeordnet. Danke, so finden alle schneller Antworten zum Thema.'
      : `Du hast ${anzahl} Aussagen eingeordnet. Danke, so finden alle schneller Antworten zum Thema.`,
  /** Die Runde ging zu Ende, weil es nichts mehr ohne Thema gibt. */
  fertigAlles: 'Mehr Aussagen ohne Thema gibt es gerade nicht.',
  nochEineRunde: 'Noch eine Runde?',
  /** Weg hinaus: Die Runde gehört zu Mitschreiben (Entscheidung Maintainer 22.12.2026). */
  zuMitschreiben: 'Zurück zu Mitschreiben',

  leer: 'Gerade gibt es nichts einzuordnen: Alle Aussagen haben schon ein Thema. Danke fürs Vorbeischauen!',
  aus: `Die ${SORTIERRUNDE_NAME} ist gerade nicht eingeschaltet.`,
  ladeFehler: 'Die Aussagen konnten gerade nicht geladen werden.',
  erneutVersuchen: 'Erneut versuchen',
} as const;
