import { NetzLage, NetzMitte, NetzNachbar, NetzPaar, LageKante, netzLage, umbrechen } from './netz';

/**
 * Die ruhige Fassung des Netzes (Abschluss der Startseite, start-einfach/start-netz.component.ts):
 * ein Bild zum Anschauen, ohne Bedienung. Wenige Nachbarn, ueber die Breite gezogen; jede
 * Beschriftung sucht sich den Platz, an dem sie am wenigsten verdeckt. Alles ohne Zufall.
 */

/** Ab hier breit: alle Nachbarn beschriftet; darunter nur die Mitte (wie der Umbruch der Startseite). */
export const RUHIG_BREIT_AB = 900;
export const RUHIG_HOEHE = { schmal: 360, breit: 560 };
/** So hoch ist netz.ts fuer seine Lage ausgelegt; danach richtet sich, wie weit sie gestaucht wird. */
const LAGE_HOEHE = { schmal: 480, breit: 500 };
/** So viele Antworten stehen vorn, damit auch Aehnliches noch Platz hat. */
const ANTWORTEN_VORN = 3;
/** Links und rechts laeuft das Bild so weit aus (netz.component.css): keine Schrift dort. */
export const RUHIG_RAND = 0.08;

export function ruhigeHoehe(breite: number): number {
  return breite >= RUHIG_BREIT_AB ? RUHIG_HOEHE.breit : RUHIG_HOEHE.schmal;
}

/** Die Schrift waechst mit der Schriftgroesse des Browsers, so weit das Bild fester Hoehe sie fasst. */
export function ruhigeSchrift(breite: number): number {
  const wurzel = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return Math.min(Math.max(1, wurzel / 16), breite >= RUHIG_BREIT_AB ? 1.5 : 1.25);
}

/** Die Lage aus netz.ts, mit weniger Nachbarn und auf das breite, flache Bild gezogen. */
export function ruhigeLage(mitte: NetzMitte, nachbarn: NetzNachbar[], breite: number, paare: NetzPaar[] = []): NetzLage {
  const breit = breite >= RUHIG_BREIT_AB;
  const hoehe = ruhigeHoehe(breite);
  const antworten = nachbarn.filter((n) => n.kante === 'antwort');
  const gezeigt = [
    ...antworten.slice(0, ANTWORTEN_VORN),
    ...nachbarn.filter((n) => n.kante !== 'antwort'),
    ...antworten.slice(ANTWORTEN_VORN),
  ].slice(0, breit ? 6 : 5);
  const lage = netzLage(mitte, gezeigt, breite, hoehe, undefined, paare);
  const { x: cx, y: cy } = lage.knoten[0];
  const fx = Math.min(1.6, Math.max(1, breite / 1000));
  // Ein einzelner Nachbar haengt unter der Mitte: Darueber steht die Aussage
  const fy = (hoehe / (breite < 600 ? LAGE_HOEHE.schmal : LAGE_HOEHE.breit)) * (gezeigt.length === 1 ? -1 : 1);
  for (const k of lage.knoten) {
    k.x = cx + (k.x - cx) * fx;
    k.y = cy + (k.y - cy) * fy;
  }
  return lage;
}

/** Was die Beschriftung von einem Knoten (netz.component.ts) braucht und setzt. */
export interface BeschrifteterKnoten {
  id: string;
  tiefe: 0 | 1 | 2;
  text: string;
  x: number;
  y: number;
  r: number;
  zeilen: string[];
  anker: 'start' | 'middle' | 'end';
  lx: number;
  ly: number;
}

export interface Kasten {
  links: number;
  rechts: number;
  oben: number;
  unten: number;
}

/** Zeilenabstand bei normaler Schrift. */
export const RUHIG_ZEILE = 20;

type Platz = Pick<BeschrifteterKnoten, 'zeilen' | 'anker' | 'lx' | 'ly'>;

/** Die Flaeche der Beschriftung, grosszuegig gerechnet; `schrift` ist 1 bei normaler Schriftgroesse. */
export function kasten(k: BeschrifteterKnoten, p: Platz = k, schrift = 1): Kasten {
  const zeichen = (k.tiefe === 0 ? 9 : 7.5) * schrift;
  const w = Math.max(0, ...p.zeilen.map((z) => z.length)) * zeichen;
  const links = k.x + p.lx - (p.anker === 'start' ? 0 : p.anker === 'end' ? w : w / 2);
  const oben = k.y + p.ly - 14 * schrift;
  return { links, rechts: links + w, oben, unten: k.y + p.ly + ((p.zeilen.length - 1) * RUHIG_ZEILE + 5) * schrift };
}

/**
 * Groessen und Beschriftung: die Aussage in der Mitte immer, die Nachbarn nur breit. Je Knoten
 * gewinnt der Platz (darueber, darunter, aussen, innen), der am wenigsten Linien, Knoten und andere Texte trifft.
 */
export function ruhigBeschriften(knoten: BeschrifteterKnoten[], kanten: Pick<LageKante, 'von' | 'zu' | 'tiefe'>[], breite: number, schrift = 1): void {
  const breit = breite >= RUHIG_BREIT_AB;
  const hoehe = ruhigeHoehe(breite);
  const rand = breite * RUHIG_RAND;
  const wo = new Map(knoten.map((k) => [k.id, k]));
  const strecken = kanten.map((k) => ({ a: wo.get(k.von)!, b: wo.get(k.zu)!, gewicht: k.tiefe === 1 ? 1 : 0.3 }));
  for (const k of knoten) {
    k.r = k.tiefe === 0 ? (breit ? 15 : 11) : k.tiefe === 1 ? (breit ? 8.5 : 6.5) : 3.5;
    k.zeilen = [];
  }
  const belegt: Kasten[] = [];
  // Die Mitte zuerst, dann der Ring in fester Reihenfolge
  for (const k of knoten.filter((x) => x.tiefe === 0 || (breit && x.tiefe === 1)).sort((a, b) => a.tiefe - b.tiefe)) {
    let bester: Platz | null = null;
    let wenigste = Infinity;
    plaetze(k, breite, schrift).forEach((p, i) => {
      const f = kasten(k, p, schrift);
      let kosten = i * 3;
      if (f.links < rand || f.rechts > breite - rand || f.oben < 12 || f.unten > hoehe - 12) {
        kosten += 2000;
      }
      for (const b of belegt) {
        kosten += f.links < b.rechts + 8 && f.rechts > b.links - 8 && f.oben < b.unten + 4 && f.unten > b.oben - 4 ? 2000 : 0;
      }
      for (const n of knoten) {
        const nah = n.x + n.r + 3 > f.links && n.x - n.r - 3 < f.rechts && n.y + n.r + 3 > f.oben && n.y - n.r - 3 < f.unten;
        kosten += nah && n !== k ? (n.tiefe === 2 ? 60 : 1000) : 0;
      }
      for (const s of strecken) {
        const laenge = laengeIm(s.a, s.b, f);
        // Schon ein angeschnittener Buchstabe stoert: eine Verbindung der Mitte kostet auch kurz
        kosten += laenge > 0 ? (laenge + 40) * s.gewicht : 0;
      }
      if (kosten < wenigste) {
        wenigste = kosten;
        bester = p;
      }
    });
    Object.assign(k, bester);
    belegt.push(kasten(k, k, schrift));
  }
}

/** Die moeglichen Plaetze eines Knotens, der liebste zuerst. */
function plaetze(k: BeschrifteterKnoten, breite: number, schrift: number): Platz[] {
  const zeile = RUHIG_ZEILE * schrift;
  const drueber = (zeilen: string[]): Platz => ({ zeilen, anker: 'middle', lx: 0, ly: -(k.r + 10) - (zeilen.length - 1) * zeile });
  const drunter = (zeilen: string[]): Platz => ({ zeilen, anker: 'middle', lx: 0, ly: k.r + 6 + 14 * schrift });
  if (k.tiefe === 0) {
    const passt = Math.floor((breite * (1 - 2 * RUHIG_RAND)) / (9 * schrift)) - 2;
    const zwei = inAnfuehrung(umbrechen(k.text, Math.min(26, passt)));
    const eine = umbrechen(k.text, Math.min(48, passt));
    return [...(eine.length === 1 ? [drueber(inAnfuehrung(eine))] : []), drueber(zwei), drunter(zwei)];
  }
  const zeilen = umbrechen(k.text, 28);
  const seite = (rechts: boolean): Platz => ({
    zeilen,
    anker: rechts ? 'start' : 'end',
    lx: rechts ? k.r + 9 : -(k.r + 9),
    ly: 5 * schrift - ((zeilen.length - 1) * zeile) / 2,
  });
  const rechts = k.x >= breite / 2;
  const oben = k.y < ruhigeHoehe(breite) / 2;
  return [oben ? drueber(zeilen) : drunter(zeilen), seite(rechts), oben ? drunter(zeilen) : drueber(zeilen), seite(!rechts)];
}

function inAnfuehrung(zeilen: string[]): string[] {
  return zeilen.map((z, i) => `${i === 0 ? '„' : ''}${z}${i === zeilen.length - 1 ? '“' : ''}`);
}

/** Wie viel der Strecke a–b im Kasten liegt, in Bildpunkten (Liang–Barsky). */
export function laengeIm(a: { x: number; y: number }, b: { x: number; y: number }, f: Kasten): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let von = 0;
  let bis = 1;
  for (const [p, q] of [
    [-dx, a.x - f.links],
    [dx, f.rechts - a.x],
    [-dy, a.y - f.oben],
    [dy, f.unten - a.y],
  ]) {
    if (p === 0) {
      if (q < 0) {
        return 0;
      }
    } else if (p < 0) {
      von = Math.max(von, q / p);
    } else {
      bis = Math.min(bis, q / p);
    }
  }
  return bis > von ? (bis - von) * Math.hypot(dx, dy) : 0;
}
