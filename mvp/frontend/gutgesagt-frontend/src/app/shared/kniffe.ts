/**
 * Kniffe einer Anregung (#804, GLOSSARY.md „Kniff“): die feste Liste, dieselbe wie
 * `domain/anregung.py` im Suchdienst. Werte nie umbenennen, gespeicherte Posts tragen sie.
 *
 * Je Kniff ein Material-Symbol als Motiv (immer mit dem Namen daneben) und ein Satz, was
 * ihn ausmacht. Die Farbe der Kachel kommt aus vorhandenen Flächen-Token des Themes, die
 * hell und dunkel mit `--text` AA erreichen (`anregung-kachel.component.scss`).
 */
export type KniffWert = 'humor' | 'vorleben' | 'zahl_im_alltag' | 'vorher_nachher' | 'von_vor_ort' | 'mitmachen';

export interface Kniff {
  wert: KniffWert;
  name: string;
  /** Material-Symbol, nur Zierde: der Name steht immer daneben. */
  motiv: string;
  /** Ein Satz, was den Kniff ausmacht. */
  satz: string;
}

export const KNIFFE: readonly Kniff[] = [
  { wert: 'humor', name: 'Humor', motiv: 'sentiment_very_satisfied', satz: 'Ein Lacher, der die Sache trotzdem ernst nimmt.' },
  { wert: 'vorleben', name: 'Vorleben', motiv: 'directions_walk', satz: 'Zeigen, wie man es selbst macht, statt zu predigen.' },
  { wert: 'zahl_im_alltag', name: 'Zahl im Alltag', motiv: 'calculate', satz: 'Eine Zahl, übersetzt in etwas, das man kennt.' },
  { wert: 'vorher_nachher', name: 'Vorher – nachher', motiv: 'compare', satz: 'Zwei Zustände nebeneinander, der Unterschied spricht.' },
  { wert: 'von_vor_ort', name: 'Von vor Ort', motiv: 'place', satz: 'Ein Ort, den man kennt, statt einer Statistik.' },
  { wert: 'mitmachen', name: 'Mitmachen', motiv: 'group_add', satz: 'Eine Einladung, die man heute annehmen kann.' },
];

/** Höchstens so viele Kniffe je Post, wie im Suchdienst. */
export const KNIFFE_HOECHSTENS = 2;
export const LERNPUNKTE_HOECHSTENS = 3;
export const LERNPUNKT_MAX = 280;
export const KOPIERVORLAGE_MAX = 2000;

/** Ein Kniff zum Wert; unbekannte Werte (neuer Server, alte App) fallen weg. */
export function kniff(wert: string): Kniff | null {
  return KNIFFE.find((k) => k.wert === wert) ?? null;
}

/** Die bekannten Kniffe eines Posts in Listenreihenfolge. */
export function kniffeVon(werte: readonly string[] | null | undefined): Kniff[] {
  return (werte ?? []).map(kniff).filter((k): k is Kniff => k !== null);
}
