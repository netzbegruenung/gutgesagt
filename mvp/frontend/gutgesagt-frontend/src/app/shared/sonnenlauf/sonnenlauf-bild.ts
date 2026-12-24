/*
 * Der Zeitplan des Wechsels hell/dunkel als reine Rechnung: zu jeder Millisekunde, wo Sonne,
 * Mond, Welle und Glut stehen und was leuchtet (Entwurf Fassung 16, 23.12.2026). Der Dienst
 * tastet ihn ab und macht daraus Animationen.
 */

/** Dauer in Millisekunden: Sonnenuntergang (zur Nacht) und Sonnenaufgang. */
export const ABEND_MS = 4900;
export const MORGEN_MS = 3200;

/** Die Welle ist flach wie ein Horizont: waagrecht so viel weiter als senkrecht. */
export const FLACH = 1.7;

export interface Punkt {
  x: number;
  y: number;
}

/** Was der Lauf von der Seite wissen muss, in Fensterkoordinaten. */
export interface Lage {
  breite: number;
  hoehe: number;
  /** Zeichen für Sonne bzw. Mond im Umschalter. */
  sonne: Punkt;
  mond: Punkt;
  /** Hier gehen die Gestirne unter: kurz unter der Oberkante des Bands. */
  horizont: number;
  /** Unterkante der Kopfzeile. */
  oben: number;
}

export interface Bild {
  ring: Punkt & { r: number };
  glut: { x: number; breite: number; hoehe: number; deckung: number; rot: number };
  sonne: Punkt & { groesse: number; deckung: number; rot: number };
  mond: Punkt & { groesse: number; deckung: number };
  strahlen: { tag: number; abendrot: number; mond: number; sterne: number };
  /** Die Zeichen im Umschalter: Solange das Gestirn unterwegs ist, fehlen sie dort. */
  zeichen: { sonne: number; mond: number };
  knaufLeuchtet: boolean;
  /** Röhren des Nachtbilds, 0 = aus, 1 = an. */
  neon: { blase: number; segment: number; oben: number; unten: number; ring: number; anmelden: number };
}

const klemm = (v: number): number => Math.min(1, Math.max(0, v));
/** Weiche Stufe von 0 bis 1 zwischen a und b. */
export const stufe = (a: number, b: number, x: number): number => {
  const u = klemm((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const misch = (a: number, b: number, u: number): number => a + (b - a) * u;

/** Gerade Stücke zwischen Stützstellen [ms, Wert]. */
function stuecke(x: number, p: readonly (readonly [number, number])[]): number {
  if (x <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) {
    if (x <= p[i][0]) return misch(p[i - 1][1], p[i][1], (x - p[i - 1][0]) / (p[i][0] - p[i - 1][0]));
  }
  return p[p.length - 1][1];
}

/** Ab 900 px geht das Gestirn neben dem Umschalter unter, darunter am rechten Rand. */
const rand = (l: Lage, von: Punkt): number => (l.breite >= 900 ? von.x + 40 : l.breite - 8);

/** Bogen zwischen Umschalter (u = 0) und dem Punkt hinter dem Band am rechten Rand (u = 1). */
function bogen(l: Lage, von: Punkt, u: number): Punkt {
  const x = rand(l, von);
  const knick = von.y + (l.horizont - von.y) * 0.25;
  return {
    x: (1 - u) ** 2 * von.x + 2 * (1 - u) * u * x + u * u * x,
    y: (1 - u) ** 2 * von.y + 2 * (1 - u) * u * knick + u * u * l.horizont,
  };
}

/** Radius (waagrecht), bei dem die Welle um c das ganze Fenster füllt. */
const weite = (l: Lage, c: Punkt): number =>
  Math.hypot(Math.max(c.x, l.breite - c.x), FLACH * Math.max(c.y, l.hoehe - c.y));

function glut(l: Lage, breite: number, deckung: number, rot: number): Bild['glut'] {
  const hoch = l.horizont - 40 - l.oben;
  return {
    x: l.breite >= 900 ? l.sonne.x + 40 : l.breite - 8,
    breite: breite * l.breite,
    hoehe: (0.54 + 0.48 * Math.min(1, breite)) * hoch,
    deckung,
    rot,
  };
}

export function abend(l: Lage, ms: number): Bild {
  const p = bogen(l, l.sonne, stufe(0, 2000, ms));
  const rot = stufe(250, 1300, ms);
  const weg = 1 - stufe(1750, 2200, ms);
  const q = bogen(l, l.mond, 1 - stufe(1400, 2700, ms));
  return {
    ring: { ...p, r: misch(weite(l, l.sonne) + 0.3 * l.hoehe, -0.3 * l.hoehe, klemm(ms / 2150) ** 0.9) },
    glut: glut(l, misch(0.35, 1.7, stufe(300, 2200, ms)), stufe(150, 900, ms) * (1 - stufe(2000, 2800, ms)), stufe(900, 1900, ms)),
    sonne: { ...p, groesse: misch(0.42, 1, stufe(0, 800, ms)), deckung: stufe(0, 120, ms) * (1 - stufe(1950, 2150, ms)), rot },
    mond: { ...q, groesse: misch(1, 0.58, stufe(2200, 2700, ms)), deckung: stufe(1420, 1560, ms) * (1 - stufe(2680, 2800, ms)) },
    strahlen: { tag: weg, abendrot: rot * weg, mond: stufe(1500, 2300, ms), sterne: stufe(1900, 3200, ms) },
    zeichen: { sonne: stufe(3000, 3400, ms), mond: stufe(2680, 2800, ms) },
    knaufLeuchtet: ms < 120 || ms > 2720,
    neon: {
      blase: ms < 2750 ? 0 : 1,
      // Ein Segment zündet verspätet wie eine Neonröhre: zwei kurze Zünder (3820 bis 3920, 4040 bis
      // 4130), beim dritten (4350) bleibt es an. Drei Einschalter in 0,53 s auf sehr kleiner Fläche
      segment: stuecke(ms, [
        [3800, 0], [3820, 1], [3900, 1], [3920, 0], [4020, 0], [4040, 1], [4110, 1], [4130, 0], [4330, 0], [4350, 1],
      ]),
      oben: stufe(2950, 3100, ms),
      unten: stufe(3200, 3350, ms),
      ring: stufe(3450, 3600, ms),
      anmelden: ms < 3500 ? 0 : 1,
    },
  };
}

export function morgen(l: Lage, ms: number): Bild {
  const q = bogen(l, l.mond, stufe(80, 1100, ms));
  const p = bogen(l, l.sonne, 1 - stufe(700, 2800, ms));
  const rot = 1 - stufe(1400, 2500, ms);
  const da = stufe(700, 1200, ms);
  const zu = -0.3 * l.hoehe;
  return {
    ring: { ...p, r: ms < 600 ? zu : misch(zu, weite(l, l.sonne) + 0.3 * l.hoehe, stufe(600, 3000, ms)) },
    glut: glut(l, misch(0.3, 1.7, stufe(600, 2600, ms)), stufe(550, 1100, ms) * (1 - stufe(2500, 3180, ms)), 1 - stufe(1100, 2100, ms)),
    sonne: { ...p, groesse: misch(0.42, 1, 1 - stufe(2200, 2800, ms)), deckung: da * (1 - stufe(2780, 2950, ms)), rot },
    mond: { ...q, groesse: misch(0.58, 1, stufe(80, 450, ms)), deckung: stufe(60, 150, ms) * (1 - stufe(1000, 1150, ms)) },
    strahlen: { tag: da, abendrot: rot * da, mond: 1 - stufe(400, 1100, ms), sterne: 1 - stufe(0, 800, ms) },
    zeichen: { sonne: stufe(2780, 2950, ms), mond: ms < 80 ? 1 : stufe(2300, 2800, ms) },
    knaufLeuchtet: ms < 120 || ms > 2800,
    neon: { blase: 0, segment: 0, oben: 0, unten: 0, ring: 0, anmelden: 0 },
  };
}
