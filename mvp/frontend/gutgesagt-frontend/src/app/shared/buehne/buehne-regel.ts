/**
 * Die Bühnenregel ohne Angular und ohne DOM (Einführung A+, 12.12.2026): Je Bildschirm hat genau
 * eine Stimme das Wort. Was um Aufmerksamkeit bittet (Bänder, Overlays, Meldungen, Karten mit
 * neuer Richtung), meldet sich mit einem Rang an; die Regel sagt, wer gerade zu sehen ist.
 * BuehneService bindet sie an, geprüft wird hier (buehne.spec.ts).
 *
 * Vorrang, fest:
 * 1. `tun`: was die Person gerade tut (Rundgang auf Wunsch, Probiermodus, Stapel im Fangkorb;
 *    neben dem Stapel schweigen bewusst auch Rückmeldungen; neue Meilensteine nennt sein Moment)
 * 2. `rueckmeldung`: die eine Rückmeldung auf ihre Handlung (Setzling, Dank, Meilenstein)
 * 3. `eigenes`: Neues zu eigenen Beiträgen („Seit deinem letzten Besuch“)
 * 4. `station`: der nächste Schritt (Willkommen, „Dein nächster Schritt“, Neu-Punkt)
 * 5. `einladung`: eine Einladung (App installieren; die Ranglisten-Karte entfällt seit 13.12.2026)
 * Gemeinschaft (Saisonziel, Fangkorb-Woche …) ist Inhalt und meldet sich nicht an.
 *
 * Leise Zeichen (Neu-Punkt, Zähler und Punkte an der Navigation) melden sich nicht an: Sie zeigen
 * sich nur, solange niemand spricht, und nie auf dem Kernweg (Treffer, Beitrag, Varianten). Dort
 * hat die Antwort zum Kopieren das Wort (Kernweg zuerst, 14.12.2026).
 */

/** Seiten des Kernwegs Finden → Kopieren: Treffer, ein Beitrag, seine Varianten. */
const KERNWEG = ['/result', '/beitrag', '/varianten'];

/** Ob `url` (mit oder ohne Query und Fragment) eine Seite des Kernwegs ist. */
export function aufKernweg(url: string): boolean {
  const pfad = url.split(/[?#]/)[0];
  return KERNWEG.some((s) => pfad === s || pfad.startsWith(s + '/'));
}

export type Rang = 'tun' | 'rueckmeldung' | 'eigenes' | 'station' | 'einladung';

export const RANGFOLGE: readonly Rang[] = ['tun', 'rueckmeldung', 'eigenes', 'station', 'einladung'];

export interface Wunsch {
  /** Fester Name der Stimme, etwa `punkteflug`. */
  id: string;
  rang: Rang;
  /** Reihenfolge der Anmeldung: Bei gleichem Rang spricht, wer zuerst kam. */
  folge: number;
  /**
   * Steht immer, belegt aber seinen Rang: das Probier-Band (Jura-Rahmen) und der Kopiert-Kasten
   * (die Antwort auf das Kopieren selbst). Alle mit schwächerem Rang schweigen daneben.
   */
  fest?: boolean;
  /**
   * Steht im Seitenfluss (Band, Karte), nicht als Ebene darüber. Eine Rückmeldung lässt sie
   * stehen: Sonst spränge die Seite unter dem Finger, während die Person gerade etwas tut.
   */
  imInhalt?: boolean;
}

function stufe(rang: Rang): number {
  return RANGFOLGE.indexOf(rang);
}

/** Geht `a` vor `b`? Erst der Rang, bei Gleichstand das Feste, dann wer zuerst kam. */
function vor(a: Wunsch, b: Wunsch): boolean {
  if (stufe(a.rang) !== stufe(b.rang)) {
    return stufe(a.rang) < stufe(b.rang);
  }
  if (!!a.fest !== !!b.fest) {
    return !!a.fest;
  }
  return a.folge < b.folge;
}

/** Ob `wunsch` unter allen angemeldeten `alle` jetzt zu sehen ist. */
export function hatDasWort(wunsch: Wunsch, alle: readonly Wunsch[]): boolean {
  if (wunsch.fest) {
    return true;
  }
  return alle.every(
    (anderer) =>
      anderer.id === wunsch.id || (wunsch.imInhalt && anderer.rang === 'rueckmeldung') || vor(wunsch, anderer),
  );
}

/** Die Stimmen, die jetzt zu sehen sind. */
export function sprechende(alle: readonly Wunsch[]): Set<string> {
  return new Set(alle.filter((w) => hatDasWort(w, alle)).map((w) => w.id));
}

/** Ein Rechteck im Bild wie aus getBoundingClientRect, in Pixeln. */
export interface Rechteck {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export function ueberlappen(a: Rechteck, b: Rechteck): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * Kopieren bleibt frei (UX-Review 12.12., Muss 3): Eine Rückmeldung oder Einladung, die unten
 * steht, geht nach oben, wenn sie unten einen Kopieren-Knopf verdecken würde. Liegt auch oben einer,
 * bleibt sie unten, wenn sie dort weniger Knöpfe verdeckt, sonst oben.
 */
export function freieLage(kopieren: readonly Rechteck[], unten: Rechteck, oben: Rechteck): 'unten' | 'oben' {
  const verdeckt = (platz: Rechteck): number => kopieren.filter((k) => ueberlappen(k, platz)).length;
  const untenZahl = verdeckt(unten);
  if (untenZahl === 0) {
    return 'unten';
  }
  return verdeckt(oben) < untenZahl ? 'oben' : 'unten';
}
