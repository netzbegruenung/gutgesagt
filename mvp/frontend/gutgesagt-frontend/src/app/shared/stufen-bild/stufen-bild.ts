/**
 * Das Stufen-Bild „Form zum Ausfüllen“ (Entwurf V3, Sebastian 17.12.2026, GLOSSARY.md „Stufen-Bild“):
 * Jede Stufe auf dem Weg zur Antwort hat eine Form. Der Fund ist ein Zettel, der Satz eine
 * Sprechblase, die Antwort eine Karte mit Siegel. Gestrichelt heißt „fehlt noch“, wie die leere
 * Antwort-Blase an der Aussagekarte. Hier steht nur die Logik ohne Angular; die Formen zeichnen
 * StufenFormComponent (klein) und StufenZettelComponent (der Zettel um den Fund im Stapel).
 */

export type Stufe = 'fund' | 'satz' | 'antwort';

/** Die feste Reihenfolge der Stufen. */
export const STUFEN_REIHE: readonly Stufe[] = ['fund', 'satz', 'antwort'];

/** Kurze Wörter, überall gleich: „Fund · Satz · Antwort“. */
export const STUFEN_WORT: Readonly<Record<Stufe, string>> = {
  fund: 'Fund',
  satz: 'Satz',
  antwort: 'Antwort',
};

/** Was nach einer Stufe als Nächstes dran ist, als Satzende für den Screenreader. */
const ALS_NAECHSTES: Readonly<Record<Stufe, string | null>> = {
  fund: 'der Punkt in einem Satz',
  satz: 'die Antwort',
  antwort: null,
};

/**
 * Wie eine Form im Bild steht: `fertig` (klein, mit Haken), `jetzt` (groß, Wort fett und
 * unterstrichen), `offen` (gestrichelter Umriss), `da` (nur die Form, ohne Zustand).
 */
export type FormZustand = 'fertig' | 'jetzt' | 'offen' | 'da';

/**
 * Die Art des Fundes, für den Zettel. Heute gibt es nur das Gute („gold“); der Braunbrocken
 * kommt in der Fundstück-Woche als zweite Art dazu, nur als Variante des Zettels.
 */
export type FundArt = 'gold';

/** Nummer einer Stufe, ab 1. */
export function stufenNummer(stufe: Stufe): number {
  return STUFEN_REIHE.indexOf(stufe) + 1;
}

/**
 * Was der Screenreader zu einer Karte im Stapel hört: „Stufe 1 von 3: Fund. Als Nächstes: der
 * Punkt in einem Satz.“ Das Bild selbst ist stumm.
 */
export function stufenAnsage(stufe: Stufe): string {
  const kopf = `Stufe ${stufenNummer(stufe)} von ${STUFEN_REIHE.length}: ${STUFEN_WORT[stufe]}.`;
  const weiter = ALS_NAECHSTES[stufe];
  return weiter ? `${kopf} Als Nächstes: ${weiter}.` : kopf;
}

/** Die Stufe nach dieser; null nach der Antwort. */
export function naechsteStufe(stufe: Stufe): Stufe | null {
  return STUFEN_REIHE[STUFEN_REIHE.indexOf(stufe) + 1] ?? null;
}

/** In der Liste: „Fund, Satz fehlt noch“, „Satz, Antwort fehlt noch“, „Antwort fertig“. */
export function stufenZeile(stufe: Stufe): string {
  const weiter = naechsteStufe(stufe);
  return weiter ? `${STUFEN_WORT[stufe]}, ${STUFEN_WORT[weiter]} fehlt noch` : `${STUFEN_WORT[stufe]} fertig`;
}

/** Der Zustand der Form an Stelle `i` einer Bildzeile, deren aktueller Schritt `hier` ist. */
export function formZustand(i: number, hier: number): Exclude<FormZustand, 'da'> {
  if (i < hier) {
    return 'fertig';
  }
  return i === hier ? 'jetzt' : 'offen';
}

/** Was der Screenreader nach dem Wort eines Schritts der Bildzeile hört. */
export const ZUSTAND_LAUT: Readonly<Record<Exclude<FormZustand, 'da'>, string>> = {
  fertig: ': erledigt',
  jetzt: ': jetzt',
  offen: ': noch offen',
};
