import { Hof, Punkt } from './netz';

/**
 * Die Gruppen im Netz als Nebel oder kleine Galaxie: Zierde hinter Nachbarn mit gemeinsamem Thema
 * (hoefe() in netz.ts), der Name des Themas steht darunter. Die Form folgt den Mitgliedern:
 * weiche Wolken um jedes Mitglied und auf dem Weg zum naechsten, ueberlagert, so dass es dort am
 * dichtesten wird, wo die Mitglieder am engsten stehen. Kein SVG-Filter: nur Kreise mit einem
 * radialen Verlauf je Ton, einmal definiert. Fest je Thema, ohne Zufall je Aufruf.
 */
export type NebelStufe = 'nebel' | 'galaxie';

/** Die Stufe der App. Umstellen: nur diese Zeile. */
export const NEBEL_STUFE: NebelStufe = 'nebel';

export interface Wolke {
  x: number;
  y: number;
  r: number;
  /** Deckkraft der Schicht (fill-opacity auf den Verlauf des Tons). */
  o: number;
}

export interface Nebel {
  /** Weite, blasse Schicht aussen. */
  aussen: Wolke[];
  /** Die eigentliche Wolke um Mitglieder und Wege. */
  mitte: Wolke[];
  /** Der hellere Kern, wo die Mitglieder am dichtesten stehen. */
  kern: Wolke;
  /** Sternstaub darin, als ein Pfad aus Punkten. */
  staub: string;
  /** Nur Galaxie: die geneigte Scheibe um den Kern und zwei angedeutete Spiralarme. */
  scheibe: { x: number; y: number; rx: number; ry: number; winkel: number } | null;
  arme: string;
}

function folge(thema: string): () => number {
  let z = 7;
  for (const c of thema) {
    z = (z * 31 + c.charCodeAt(0)) % 2147483647;
  }
  z = z || 1;
  return () => {
    z = (z * 16807) % 2147483647;
    return z / 2147483647;
  };
}

const zahl = (v: number) => v.toFixed(1);

/** Der Nebel eines Hofs; `gross` ist der Grundradius einer Wolke (breit mehr als schmal). */
export function nebel(hof: Hof, stufe: NebelStufe = NEBEL_STUFE, gross = 56): Nebel {
  const zufall = folge(hof.thema);
  const punkte = hof.punkte;
  const mitte: Wolke[] = [];
  const aussen: Wolke[] = [];
  const wolke = (p: Punkt, r: number) => {
    // Jede Wolke etwas versetzt und verschieden gross: unregelmaessig, aber fest je Thema
    const x = p.x + (zufall() - 0.5) * r * 0.5;
    const y = p.y + (zufall() - 0.5) * r * 0.4;
    const g = r * (0.85 + zufall() * 0.35);
    mitte.push({ x, y, r: g, o: 0.55 });
    aussen.push({ x: x + (zufall() - 0.5) * r * 0.6, y: y + (zufall() - 0.5) * r * 0.5, r: g * 1.6, o: 0.3 });
  };
  punkte.forEach((p, i) => {
    wolke(p, gross);
    const q = punkte[i + 1];
    if (!q) {
      return;
    }
    // Auf dem Weg zum naechsten Mitglied, quer leicht gewellt; nahe Mitglieder: wenige Wolken, dichter
    const l = Math.hypot(q.x - p.x, q.y - p.y);
    const n = Math.max(0, Math.ceil(l / (gross * 0.9)) - 1);
    for (let j = 1; j <= n; j++) {
      const t = j / (n + 1);
      const quer = (zufall() - 0.5) * gross * 0.5;
      wolke({ x: p.x + (q.x - p.x) * t - ((q.y - p.y) / (l || 1)) * quer, y: p.y + (q.y - p.y) * t + ((q.x - p.x) / (l || 1)) * quer }, gross * 0.8);
    }
  });
  // Der Kern: das Mitglied mit den meisten Nachbarn der Gruppe in der Naehe, dazu deren Schwerpunkt
  const nah = (p: Punkt) => punkte.filter((q) => Math.hypot(q.x - p.x, q.y - p.y) < gross * 2.4);
  const dichteste = punkte.reduce((a, b) => (nah(b).length > nah(a).length ? b : a), punkte[0]);
  const kreis = nah(dichteste);
  const kx = kreis.reduce((s, p) => s + p.x, 0) / kreis.length;
  const ky = kreis.reduce((s, p) => s + p.y, 0) / kreis.length;
  const kern: Wolke = { x: kx, y: ky, r: gross * (stufe === 'galaxie' ? 0.55 : 0.85), o: stufe === 'galaxie' ? 1 : 0.6 };

  const staub: Punkt[] = [];
  for (const w of mitte) {
    for (let i = 0; i < 3; i++) {
      const a = zufall() * 2 * Math.PI;
      const d = Math.sqrt(zufall()) * w.r * 0.75;
      staub.push({ x: w.x + Math.cos(a) * d, y: w.y + Math.sin(a) * d });
    }
  }

  let scheibe: Nebel['scheibe'] = null;
  let arme = '';
  if (stufe === 'galaxie') {
    // Geneigt entlang der Gruppe (erstes zum letzten Mitglied), so weit wie die Gruppe
    const a = punkte[0];
    const b = punkte[punkte.length - 1];
    const winkel = Math.atan2(b.y - a.y, b.x - a.x);
    const weite = Math.max(...punkte.map((p) => Math.hypot(p.x - kx, p.y - ky)));
    const rx = Math.max(gross * 1.2, weite * 0.75 + gross * 0.5);
    const ry = rx * 0.36;
    scheibe = { x: kx, y: ky, rx, ry, winkel: (winkel * 180) / Math.PI };
    // Zwei logarithmische Spiralarme in der Ebene der Scheibe, gestaucht wie sie
    const [cos, sin] = [Math.cos(winkel), Math.sin(winkel)];
    const dreh = zufall() < 0.5 ? 1 : -1;
    for (const start of [0, Math.PI]) {
      const pfad: string[] = [];
      for (let t = 0; t <= 0.8001; t += 0.05) {
        const w = start + dreh * t * 3;
        const r = rx * (0.15 + 0.8 * t);
        const [ex, ey] = [r * Math.cos(w), r * 0.36 * Math.sin(w)];
        pfad.push(`${pfad.length ? 'L' : 'M'}${zahl(kx + ex * cos - ey * sin)},${zahl(ky + ex * sin + ey * cos)}`);
        if (t > 0.15 && zufall() < 0.5) {
          staub.push({ x: kx + ex * cos - ey * sin + (zufall() - 0.5) * 8, y: ky + ex * sin + ey * cos + (zufall() - 0.5) * 8 });
        }
      }
      arme += pfad.join('');
    }
  }
  return {
    aussen,
    mitte,
    kern,
    staub: staub.map((p) => `M${zahl(p.x)},${zahl(p.y)}h.01`).join(''),
    scheibe,
    arme,
  };
}
