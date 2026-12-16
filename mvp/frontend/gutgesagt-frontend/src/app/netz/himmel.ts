import { BREIT_AB, Punkt } from './netz';

/**
 * Der Sternenhimmel hinter dem Netz: Zierde, ohne Bedeutung. Wenige, verschieden helle Sterne in
 * lockeren Wolken und einige blasse Sternbilder aus drei bis sechs Sternen, nach aussen hin.
 * Reine Rechnung ohne Zufall je Aufruf: gleiche Groesse, gleicher Himmel.
 *
 * Das Sternbild, um das es geht, ist das Netz selbst: Die Zierlinien sind haarduenn, grau und
 * blasser als jede echte Verbindung, und ein Sternbild, dem das Netz zu nahe kommt, blendet aus
 * (freieBilder()).
 */
export interface HimmelStufe {
  /** Flaeche je Stern in Quadratpixeln: groesser = weniger Sterne. */
  flaecheJeStern: number;
  /** Hoechstens ein Sternbild je so viele Pixel Breite. */
  breiteJeBild: number;
  /** Groesse der Sternbilder (halbe Breite in Pixeln), klein bis gross. */
  groesse: [number, number];
  /** Deckkraft der Zierlinien; Verbindungen im aeusseren Ring haben 0,4 in Farbe. */
  linie: number;
  /** Die hellsten Sterne mit vier feinen Strahlen; sonst bleiben es Punkte. */
  strahlen: boolean;
}

export const STUFEN = {
  leise: { flaecheJeStern: 4200, breiteJeBild: 330, groesse: [36, 60], linie: 0.2, strahlen: false },
  deutlich: { flaecheJeStern: 3000, breiteJeBild: 220, groesse: [46, 98], linie: 0.3, strahlen: true },
} satisfies Record<string, HimmelStufe>;

/** Die Stufe der App. Umstellen: nur diese Zeile. */
export const STUFE: HimmelStufe = STUFEN.deutlich;

export interface Sternbild {
  id: number;
  sterne: Punkt[];
  /** Welche Sterne eine Linie verbindet (Stellen in `sterne`). */
  paare: [number, number][];
  /** Alle Linien als ein Pfad; sie enden kurz vor den Sternen. */
  linien: string;
  /** Die Sterne als Punkte, mittlere und kleine (ohne den hellsten, wenn er Strahlen hat). */
  mittlere: string;
  kleine: string;
  /** Der hellste Stern. */
  hell: Punkt;
}

export interface Himmel {
  /** Lose Sterne als Pfad je Helligkeit, blass bis hell. */
  sterne: string[];
  /** Die Sternbilder, dazu die hellsten losen Sterne als Bilder aus einem Stern. */
  bilder: Sternbild[];
}

export interface Rechteck {
  links: number;
  oben: number;
  rechts: number;
  unten: number;
}

/** Was Sternbilder meiden: Verbindungen und Beschriftungen des Netzes. */
export interface Hindernisse {
  strecken: [Punkt, Punkt][];
  flaechen: Rechteck[];
}

/** So viel Luft bleibt zwischen Sternbild und Netz. */
export const LUFT = { strecke: 44, flaeche: 26 };

/** Gezoomt sieht man ueber die Buehne hinaus (netz-zoom.ts UEBERHANG): So weit reicht der Himmel. */
const UEBER = 0.15;

/**
 * Vorlagen, an echten Sternbildern orientiert, in -1..1: Sterne (der erste ist der hellste)
 * und ihre Linien.
 */
const VORLAGEN: { sterne: [number, number][]; paare: [number, number][] }[] = [
  // Kassiopeia: das W
  { sterne: [[-0.42, 0.34], [-1, -0.3], [0.04, -0.12], [0.5, 0.42], [1, -0.36]], paare: [[1, 0], [0, 2], [2, 3], [3, 4]] },
  // Schwan: das Kreuz
  { sterne: [[0.95, -0.42], [0.36, -0.14], [-0.3, 0.14], [-1, 0.46], [0.1, -0.72], [0.66, 0.5]], paare: [[0, 1], [1, 2], [2, 3], [4, 1], [1, 5]] },
  // Delphin: Raute mit Schwanz
  { sterne: [[0.5, -0.5], [0.98, -0.2], [0.56, 0.2], [0.02, -0.12], [-0.9, 0.56]], paare: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4]] },
  // Widder: der flache Haken
  { sterne: [[0.28, -0.3], [-1, 0.12], [0.8, -0.02], [0.96, 0.34]], paare: [[1, 0], [0, 2], [2, 3]] },
  // Krone: der Bogen
  { sterne: [[-0.16, 0.5], [-1, -0.3], [-0.7, 0.2], [0.36, 0.42], [0.76, 0.06], [0.94, -0.42]], paare: [[1, 2], [2, 0], [0, 3], [3, 4], [4, 5]] },
  // Leier: Wega ueber der kleinen Raute
  { sterne: [[-0.5, -0.86], [-0.1, -0.42], [0.5, -0.2], [0.72, 0.62], [0.1, 0.42]], paare: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 1]] },
  // Wagen: Kasten und Deichsel
  { sterne: [[0.96, -0.5], [0.9, 0.06], [0.3, 0.14], [0.2, -0.32], [-0.34, -0.36], [-0.98, 0.02]], paare: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5]] },
  // Dreieck
  { sterne: [[0.9, 0.3], [-0.86, 0.46], [0.42, -0.56]], paare: [[0, 1], [1, 2], [2, 0]] },
];

function zufallsfolge(): () => number {
  let z = 1234567;
  return () => {
    z = (z * 16807) % 2147483647;
    return z / 2147483647;
  };
}

/** Ein Punkt als Strich ohne Laenge: Mit runden Enden malt ihn der Browser als Kreis in Strichstaerke. */
function punktPfad(punkte: Punkt[]): string {
  return punkte.map((p) => `M${p.x.toFixed(1)},${p.y.toFixed(1)}h.01`).join('');
}

/** Vier nadelfeine Strahlen der Laenge `r` um den Nullpunkt, am Fuss `w` breit: die Form darin bleibt erkennbar. */
export function strahlen(r: number, w = 1.1): string {
  return `M0,${-r}L${w},0L0,${r}L${-w},0ZM${-r},0L0,${w}L${r},0L0,${-w}Z`;
}

function abstandZurStrecke(p: Punkt, [a, b]: [Punkt, Punkt]): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Wo die Zoomknoepfe stehen (wie --ecke-* in netz.component.css): dort kein Stern, den die Maske anschneidet. */
function zoomEcke(breite: number, hoehe: number): Rechteck {
  const spalte = breite >= 1200;
  const rechts = breite - (spalte ? Math.max(16, breite / 2 - 624) : 8);
  return { links: rechts - (spalte ? 48 : 148), rechts, oben: hoehe - (spalte ? 136 : 44), unten: hoehe };
}

function inFlaeche(p: Punkt, f: Rechteck, luft: number): boolean {
  return p.x > f.links - luft && p.x < f.rechts + luft && p.y > f.oben - luft && p.y < f.unten + luft;
}

/** Sterne und Punkte entlang der Linien eines Sternbilds, dicht genug fuer LUFT. */
function proben(bild: Pick<Sternbild, 'sterne' | 'paare'>): Punkt[] {
  const linien = bild.paare.flatMap(([a, b]) => {
    const [p, q] = [bild.sterne[a], bild.sterne[b]];
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 12));
    return Array.from({ length: n + 1 }, (_, i) => ({ x: p.x + ((q.x - p.x) * i) / n, y: p.y + ((q.y - p.y) * i) / n }));
  });
  return [...bild.sterne, ...linien];
}

/** Die Sternbilder (ihre IDs), denen das Netz nirgends nahe kommt. */
export function freieBilder(bilder: Sternbild[], netz: Hindernisse): Set<number> {
  return new Set(
    bilder
      .filter((b) =>
        proben(b).every(
          (p) =>
            netz.flaechen.every((f) => !inFlaeche(p, f, LUFT.flaeche)) &&
            netz.strecken.every((s) => abstandZurStrecke(p, s) >= LUFT.strecke),
        ),
      )
      .map((b) => b.id),
  );
}

function bildAus(id: number, sterne: Punkt[], paare: [number, number][], stufe: HimmelStufe): Sternbild {
  const linien = paare
    .map(([a, b]) => {
      const [p, q] = [sterne[a], sterne[b]];
      const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const luecke = Math.min(7, l / 4) / l;
      const [dx, dy] = [(q.x - p.x) * luecke, (q.y - p.y) * luecke];
      return `M${(p.x + dx).toFixed(1)},${(p.y + dy).toFixed(1)}L${(q.x - dx).toFixed(1)},${(q.y - dy).toFixed(1)}`;
    })
    .join('');
  const punkte = stufe.strahlen ? sterne.slice(1) : sterne;
  const mittlere = punktPfad(punkte.filter((_, i) => i % 2 === 0));
  return { id, sterne, paare, linien, mittlere, kleine: punktPfad(punkte.filter((_, i) => i % 2)), hell: sterne[0] };
}

function bilderSetzen(breite: number, hoehe: number, stufe: HimmelStufe, zufall: () => number): Sternbild[] {
  const schmal = breite < BREIT_AB;
  const ecke = zoomEcke(breite, hoehe);
  // Keine Vorlage doppelt
  const anzahl = Math.min(VORLAGEN.length, Math.max(3, Math.round(breite / stufe.breiteJeBild)));
  const bilder: (Sternbild & { mitte: Punkt; r: number })[] = [];
  for (let versuch = 0; versuch < 1500 && bilder.length < anzahl; versuch++) {
    // Abwechselnd links und rechts, sonst ballen sie sich auf einer Seite
    const mitte = { x: ((bilder.length % 2) + zufall()) * (breite / 2), y: zufall() * hoehe };
    const r = (stufe.groesse[0] + zufall() * (stufe.groesse[1] - stufe.groesse[0])) * (schmal ? 0.7 : 1);
    const dreh = (zufall() - 0.5) * 2.4;
    const spiegel = zufall() < 0.5 ? -1 : 1;
    // Um die Mitte bleibt es leer: Dort steht immer das Netz. Die erste Haelfte ganz aussen, dort
    // bleibt sie auch neben einem grossen Netz stehen
    const ganzAussen = bilder.length < anzahl / 2 && versuch < 500 ? breite * 0.33 : 0;
    const frei = schmal
      ? Math.hypot((mitte.x - breite / 2) / 100, (mitte.y - hoehe / 2) / 120) > 1
      : Math.abs(mitte.x - breite / 2) > Math.max(ganzAussen, 200 + r);
    if (!frei || bilder.some((b) => Math.hypot(b.mitte.x - mitte.x, b.mitte.y - mitte.y) < (b.r + r) * 1.2 + 24)) {
      continue;
    }
    const vorlage = VORLAGEN[bilder.length % VORLAGEN.length];
    const sterne = vorlage.sterne.map(([vx, vy]) => ({
      x: mitte.x + r * (spiegel * vx * Math.cos(dreh) - vy * Math.sin(dreh)),
      y: mitte.y + r * (spiegel * vx * Math.sin(dreh) + vy * Math.cos(dreh)),
    }));
    // Ganz im sichtbaren Teil: nicht im Verlauf oben und unten, nicht am Fensterrand, nicht unter dem Zoom
    const rand = { x: breite * 0.08, y: hoehe * 0.12 };
    if (
      sterne.some(
        (s) => s.x < rand.x || s.x > breite - rand.x || s.y < rand.y || s.y > hoehe - rand.y || inFlaeche(s, ecke, 20),
      )
    ) {
      continue;
    }
    bilder.push({ ...bildAus(bilder.length, sterne, vorlage.paare, stufe), mitte, r });
  }
  return bilder;
}

/** Der Himmel: fest je Groesse (gleiche Sterne bei jedem Bild). */
export function himmel(breite: number, hoehe: number, stufe: HimmelStufe = STUFE): Himmel {
  const zufall = zufallsfolge();
  const bilder = bilderSetzen(breite, hoehe, stufe, zufall);
  const ecke = zoomEcke(breite, hoehe);
  const strecken = bilder.flatMap((b) => b.paare.map(([a, c]): [Punkt, Punkt] => [b.sterne[a], b.sterne[c]]));
  const gruppen: Punkt[][] = [[], [], []];
  const helle: Punkt[] = [];
  const schmal = breite < BREIT_AB;
  const kandidaten = Math.round((breite * hoehe * (1 + 2 * UEBER) ** 2) / (schmal ? stufe.flaecheJeStern / 2 : stufe.flaecheJeStern)) * 3;
  for (let i = 0; i < kandidaten; i++) {
    const p = {
      x: (zufall() * (1 + 2 * UEBER) - UEBER) * breite,
      y: (zufall() * (1 + 2 * UEBER) - UEBER) * hoehe,
    };
    const [wuerfel, helligkeit] = [zufall(), zufall()];
    // Lockere Wolken statt gleichmaessiger Streuung, um die Mitte duenner
    const wolke = (Math.sin(p.x / 97 + p.y / 71) + Math.sin(p.x / 173 - p.y / 59 + 2) + Math.sin(p.y / 83 - p.x / 241 + 4)) / 6 + 0.5;
    const aussen = Math.min(1, Math.hypot((p.x - breite / 2) / (breite / 2), (p.y - hoehe / 2) / (hoehe / 2)));
    if (wuerfel > wolke * wolke * (0.35 + 0.65 * aussen) * 1.25) {
      continue;
    }
    // Neben einem Sternbild bleibt es dunkel, sonst liest man es nicht
    if (strecken.some((s) => abstandZurStrecke(p, s) < 16)) {
      continue;
    }
    if (helligkeit > 0.96 && aussen > 0.45 && !inFlaeche(p, ecke, 14) && [...helle, ...bilder.flatMap((b) => b.sterne)].every((h) => Math.hypot(h.x - p.x, h.y - p.y) > (schmal ? 60 : 110))) {
      helle.push(p);
    } else {
      gruppen[helligkeit > 0.88 ? 2 : helligkeit > 0.6 ? 1 : 0].push(p);
    }
  }
  // Ein heller loser Stern ist ein Bild aus einem Stern: So weicht auch er dem Netz aus
  const einzelne = helle.map((h, i) => bildAus(bilder.length + i, [h], [], stufe));
  return { sterne: gruppen.map(punktPfad), bilder: [...bilder, ...einzelne] };
}
