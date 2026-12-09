/**
 * Punkteflug (GLOSSARY „Punkteflug“, „Level“, #564; Schalter `punkteflug`): reine Rechnung
 * für den Setzling. Das Level rechnet der Server aus den Gesamtpunkten; hier steht nur, wie
 * die App es anzeigt und ansagt.
 */

/** Antwortteil `punkteflug` von Häppchen, Stimme und Beitrag (null ohne Schalter). */
export interface PunkteflugAntwort {
  punkte_dazu: number;
  level_vorher: number;
  level: number;
  level_punkte: number;
  level_spanne: number;
}

/** Was der Setzling zeigt. */
export interface Levelstand {
  level: number;
  /** Punkte seit Beginn des Levels */
  punkte: number;
  /** Punkte vom Beginn des Levels bis zum nächsten */
  spanne: number;
}

/** Ein Flug nach einer Aktion: von `vorher` (null: noch unbekannt) nach `nachher`. */
export interface Flug {
  id: number;
  dazu: number;
  vorher: Levelstand | null;
  nachher: Levelstand;
  levelUp: boolean;
  /** Der Setzling, der diesen Flug zeigt (Seite oder Rand); nur einer, gesetzt beim Start. */
  ziel?: object;
}

/** So viele Blüten stehen höchstens im Beet; mehr Level sagt die Zahl. */
export const BEET_MAX = 5;

/** Höchstens so viele Sternchen fliegen, auch bei vielen Punkten. */
export const STERNE_MAX = 5;

/** Level aus `GET /users/me/punkte` oder einer Antwort; null, wenn der Server keines meldet. */
export function levelAus(antwort: {
  level?: number | null;
  level_punkte?: number | null;
  level_spanne?: number | null;
}): Levelstand | null {
  const { level, level_punkte: punkte, level_spanne: spanne } = antwort;
  if (typeof level !== 'number' || typeof punkte !== 'number' || typeof spanne !== 'number' || spanne <= 0) {
    return null;
  }
  return { level, punkte, spanne };
}

/** Wie voll der Setzling ist, 0 bis 1. */
export function anteil(stand: Levelstand | null): number {
  if (!stand) {
    return 0;
  }
  return Math.min(1, Math.max(0, stand.punkte / stand.spanne));
}

/** Je fünf Punkte ein Sternchen, mindestens eins, höchstens STERNE_MAX. */
export function sternAnzahl(dazu: number): number {
  return Math.max(1, Math.min(STERNE_MAX, Math.round(dazu / 5)));
}

/** Blüten im Beet: eine je erreichtem Level über 1, höchstens BEET_MAX. */
export function blueten(level: number): number {
  return Math.max(0, Math.min(BEET_MAX, level - 1));
}

/** Zugänglicher Name des Setzlings; die Zahlen stehen nur hier, sichtbar ist nur das Level. Am Rand ist er ein Link. */
export function setzlingLabel(stand: Levelstand, link = true): string {
  const name = `Setzling, Level ${stand.level}: ${stand.punkte} von ${stand.spanne} Punkten bis zum nächsten Level.`;
  return link ? `${name} Zum Fortschritt` : name;
}

/** Ansage nach einem Flug (aria-live). */
export function flugAnsage(flug: Flug): string {
  const dazu = flug.dazu === 1 ? 'Plus 1 Punkt.' : `Plus ${flug.dazu} Punkte.`;
  const stand = flug.levelUp
    ? `Level ${flug.nachher.level} erreicht, dein Setzling blüht.`
    : `Level ${flug.nachher.level}: ${flug.nachher.punkte} von ${flug.nachher.spanne} Punkten.`;
  return flug.dazu > 0 ? `${dazu} ${stand}` : stand;
}

/** Ein Flug aus der Antwort; null, wenn nichts zu zeigen ist. */
export function flugAus(antwort: PunkteflugAntwort | null | undefined, vorher: Levelstand | null, id: number): Flug | null {
  if (!antwort) {
    return null;
  }
  const nachher = levelAus(antwort);
  if (!nachher) {
    return null;
  }
  const levelUp = antwort.level > antwort.level_vorher;
  if (antwort.punkte_dazu <= 0 && !levelUp) {
    return null;
  }
  return { id, dazu: Math.max(0, antwort.punkte_dazu), vorher, nachher, levelUp };
}
