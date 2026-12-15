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

/** Ein Flug nach einem Level-Aufstieg: von `vorher` (null: noch unbekannt) nach `nachher`. */
export interface Flug {
  id: number;
  dazu: number;
  vorher: Levelstand | null;
  nachher: Levelstand;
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

/**
 * Zugänglicher Name des Setzlings: nur das erreichte Level, kein Abstand zum nächsten (ein Erfolg,
 * keine Aufgabe; Sebastian 13.12.2026). Am Rand ist er ein Link.
 */
export function setzlingLabel(stand: Levelstand, link = true): string {
  const name = `Setzling, Level ${stand.level}.`;
  return link ? `${name} Zum Fortschritt` : name;
}

/** Ansage nach einem Flug (aria-live); geflogen wird nur beim Level-Aufstieg. */
export function flugAnsage(flug: Flug): string {
  return `Level ${flug.nachher.level} erreicht, dein Setzling blüht.`;
}

/**
 * Ein Flug aus der Antwort; null, wenn nichts zu zeigen ist. Geflogen wird nur beim
 * Level-Aufstieg (Erfolg als Moment); Punkte ohne neues Level übernimmt der Stand still.
 */
export function flugAus(antwort: PunkteflugAntwort | null | undefined, vorher: Levelstand | null, id: number): Flug | null {
  if (!antwort) {
    return null;
  }
  const nachher = levelAus(antwort);
  if (!nachher) {
    return null;
  }
  if (antwort.level <= antwort.level_vorher) {
    return null;
  }
  return { id, dazu: Math.max(0, antwort.punkte_dazu), vorher, nachher };
}
