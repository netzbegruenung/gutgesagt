import { ZoomTransform, zoomIdentity } from 'd3-zoom';

/**
 * Zoom im Netz: der Ausschnitt als Massstab und Verschiebung der Weltgruppe (`<g class="welt">`).
 *
 * Reine Rechnung, ohne DOM: Knoepfe und Tasten (+ − 0) rechnen hier; Mausrad (nach einem Klick
 * ins Netz), Ziehen und Zwei-Finger-Zoom laufen ueber d3-zoom mit denselben Grenzen. Beschriftung, Fokusring und Linien
 * behalten ihre Groesse auf dem Bildschirm (Gegenskalierung, `vector-effect`), nur die Abstaende
 * wachsen. Ab RING2_AB ist der aeussere Ring beschriftet und bedienbar.
 */
export interface Sicht {
  /** Massstab, 1 = eingepasst. */
  k: number;
  /** Verschiebung in Bildpunkten des SVG (viewBox), nach dem Massstab. */
  x: number;
  y: number;
}

export const EINGEPASST: Sicht = { k: 1, x: 0, y: 0 };
/**
 * Kleiner als eingepasst: Das Netz rueckt mittig zusammen, und Ring 2, der eingepasst ueber den
 * Rand ragt, kommt ganz ins Bild (Sebastian 16.12.: „noch weiter raus zoombar“).
 */
export const MASSSTAB_MIN = 0.45;
export const MASSSTAB_MAX = 3;
/** Ein Knopfdruck oder eine Taste: ein Schritt um diesen Faktor. */
export const ZOOM_STUFE = 1.5;
/** Ab diesem Massstab ist Ring 2 beschriftet und bedienbar (Entscheidung 09.12.). */
export const RING2_AB = 1.5;

export function begrenzt(k: number): number {
  return Math.min(MASSSTAB_MAX, Math.max(MASSSTAB_MIN, k));
}

/**
 * Auf einen neuen Massstab, so dass der Punkt `um` (Koordinaten der Buehne) an seiner Stelle
 * bleibt; die Welt deckt danach weiter die ganze Buehne (kein leerer Rand beim Herauszoomen).
 */
export function zoomen(sicht: Sicht, k: number, um: { x: number; y: number }, breite: number, hoehe: number): Sicht {
  const neu = begrenzt(k);
  // Der Weltpunkt unter `um` bleibt unter `um`
  const wx = (um.x - sicht.x) / sicht.k;
  const wy = (um.y - sicht.y) / sicht.k;
  return eingefasst({ k: neu, x: um.x - wx * neu, y: um.y - wy * neu }, breite, hoehe);
}

/** Ring 2 ragt ueber die Buehne hinaus: so weit (Anteil der Groesse) darf man ihm nachgehen. */
export const UEBERHANG = 0.15;

/**
 * Verschiebt so, dass die Welt die Buehne ganz deckt. Die Welt ist die Buehne samt Ueberhang;
 * eingepasst (k = 1) steht sie immer genau auf der Buehne. Kleiner steht sie in der Mitte.
 */
export function eingefasst(sicht: Sicht, breite: number, hoehe: number): Sicht {
  if (Math.abs(sicht.k - 1) < 1e-6) {
    return { ...EINGEPASST };
  }
  if (sicht.k < 1) {
    return { k: sicht.k, x: (breite * (1 - sicht.k)) / 2, y: (hoehe * (1 - sicht.k)) / 2 };
  }
  const mx = breite * UEBERHANG;
  const my = hoehe * UEBERHANG;
  const x = Math.min(mx * sicht.k, Math.max(breite - (breite + mx) * sicht.k, sicht.x));
  const y = Math.min(my * sicht.k, Math.max(hoehe - (hoehe + my) * sicht.k, sicht.y));
  return { k: sicht.k, x: x === 0 ? 0 : x, y: y === 0 ? 0 : y };
}

/** Wie `zoomen`, aber so, dass `ziel` (Weltkoordinaten) danach in der Mitte der Buehne steht, soweit es geht. */
export function zoomenAuf(sicht: Sicht, k: number, ziel: { x: number; y: number }, breite: number, hoehe: number): Sicht {
  const neu = begrenzt(k);
  return eingefasst({ k: neu, x: breite / 2 - ziel.x * neu, y: hoehe / 2 - ziel.y * neu }, breite, hoehe);
}

/** Dieselbe Sicht als Transform fuer d3-zoom (Gesten). */
export function alsTransform(sicht: Sicht): ZoomTransform {
  return zoomIdentity.translate(sicht.x, sicht.y).scale(sicht.k);
}

export function gleich(a: Sicht, b: Sicht): boolean {
  return Math.abs(a.k - b.k) < 1e-6 && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
}
