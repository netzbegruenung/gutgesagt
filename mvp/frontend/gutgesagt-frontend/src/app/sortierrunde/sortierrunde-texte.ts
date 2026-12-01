/**
 * Alle sichtbaren Texte der Themen-Runde an einer Stelle (GLOSSARY.md „Themen-Runde“;
 * Name in Sachsprache, Entscheidung Maintainer 01.12.2026). Umbenennen bleibt eine Zeile.
 * In der Oberfläche heißt es „Spruch/Sprüche“, nicht „Aussagen“. Seitentitel, Karte in „Dein nächster Schritt“, Knöpfe und Abschluss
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
  karteSatz: `${SORTIERRUNDE_NAME}: Welche Themen passen zu drei Sprüchen? Dauert etwa eine Minute.`,
  karteHinweis: 'So finden alle schneller passende Antworten zum Thema.',
  karteKnopf: '3 Sprüche einordnen',

  einleitung:
    'Welche Themen passen zu diesem Spruch? Wähle bis zu drei. Nach drei Sprüchen ist die Runde geschafft.',
  fortschritt: (nummer: number) => `Spruch ${nummer} von ${SORTIERRUNDE_AUSSAGEN}`,
  themenBeschriftung: 'Themen dieses Spruchs',
  /** Unter den Chips: In der Runde braucht es mindestens eins. */
  themenHinweis: 'Ein bis drei Themen.',
  weiter: 'Weiter',
  speichert: 'Speichert …',
  passtKeins: 'Passt keins',
  passtKeinsHinweis: '„Passt keins“ zeigt den nächsten Spruch und speichert nichts.',
  schneller: (themen: string) => `Jemand war schneller: Der vorige Spruch hatte schon Themen (${themen}).`,
  speicherFehler: 'Das hat nicht geklappt. Versuch es bitte noch einmal.',

  fertigTitel: 'Geschafft!',
  fertigSatz: (anzahl: number) =>
    anzahl === 1
      ? 'Du hast einen Spruch eingeordnet. Danke, so finden alle schneller Antworten zum Thema.'
      : `Du hast ${anzahl} Sprüche eingeordnet. Danke, so finden alle schneller Antworten zum Thema.`,
  /** Die Runde ging zu Ende, weil es nichts mehr ohne Thema gibt. */
  fertigAlles: 'Mehr Sprüche ohne Thema gibt es gerade nicht.',
  nochEineRunde: 'Noch eine Runde?',
  zurStartseite: 'Zur Startseite',

  leer: 'Gerade gibt es nichts einzuordnen: Alle Sprüche haben schon ein Thema. Danke fürs Vorbeischauen!',
  aus: `Die ${SORTIERRUNDE_NAME} ist gerade nicht eingeschaltet.`,
  ladeFehler: 'Die Sprüche konnten gerade nicht geladen werden.',
  erneutVersuchen: 'Erneut versuchen',
} as const;
