/**
 * Der weiche Rand des Netzes als Oval (Sebastian 16.12.: „harmonisch oval ausgeblendet“): eine
 * Ellipse um die Mitte der Buehne, innen deckend, nach aussen in einem ruhigen Verlauf leer.
 *
 * Reine Rechnung, ohne DOM. Die Ellipse hat eingepasst die Halbachsen der Buehne (x, y = 1); was
 * beschriftet ist (Mitte, Ring 1, Namen der Hoefe), muss im deckenden Kern liegen (Kontrast). Reicht
 * der Kern dafuer nicht, waechst die Ellipse in der Richtung, in der es eng wird, so wenig wie
 * moeglich; sie laeuft dann knapp hinter dem Rand aus.
 */
export interface Oval {
  /** Halbachsen als Vielfaches der halben Breite bzw. Hoehe der Buehne. */
  x: number;
  y: number;
}

/** Bis hierhin (Anteil der Halbachse) ist das Oval ganz deckend; netz.component.css nutzt denselben Wert. */
export const OVAL_KERN = 0.74;
/** So weit waechst das Oval hoechstens; mehr hiesse fast kein Verlauf mehr an dieser Seite. */
export const OVAL_HOECHSTENS = 1.8;
/** Gezoomt kann Beschriftetes ueberall stehen: ein weites Oval, nur die Ecken laufen deutlich aus. */
export const OVAL_GEZOOMT: Oval = { x: 1.22, y: 1.22 };
export const OVAL_RUND: Oval = { x: 1, y: 1 };

/**
 * Das kleinste Oval, in dessen Kern alle Punkte liegen (Bildpunkte der Buehne). Gesucht wird in
 * kleinen Schritten, rund vor schmal: erst die Hoehe so lassen, wie sie ist, dann wachsen lassen.
 */
export function ovalFuer(punkte: { x: number; y: number }[], breite: number, hoehe: number): Oval {
  if (!punkte.length || breite <= 0 || hoehe <= 0) {
    return { ...OVAL_RUND };
  }
  const halbB = breite / 2;
  const halbH = hoehe / 2;
  const norm = punkte.map((p) => ({ x: Math.abs(p.x - halbB) / halbB, y: Math.abs(p.y - halbH) / halbH }));
  let bestes: Oval | null = null;
  for (let y = 1; y <= OVAL_HOECHSTENS + 1e-9; y += 0.02) {
    let x = 1;
    let geht = true;
    for (const p of norm) {
      const rest = OVAL_KERN * OVAL_KERN - (p.y / y) * (p.y / y);
      if (rest <= 0) {
        geht = false;
        break;
      }
      x = Math.max(x, p.x / Math.sqrt(rest));
    }
    if (geht && x <= OVAL_HOECHSTENS && (!bestes || x * y < bestes.x * bestes.y - 1e-6)) {
      bestes = { x, y };
    }
  }
  // Aufrunden: Der Kern bleibt eher etwas groesser als knapp zu klein
  const runden = (wert: number) => Math.ceil(wert * 100 - 1e-6) / 100;
  return bestes ? { x: runden(bestes.x), y: runden(bestes.y) } : { x: OVAL_HOECHSTENS, y: OVAL_HOECHSTENS };
}
