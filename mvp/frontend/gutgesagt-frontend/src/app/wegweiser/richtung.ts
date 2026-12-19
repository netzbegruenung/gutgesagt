import { STUFEN_REIHE, STUFEN_WORT, Stufe } from '../shared/stufen-bild/stufen-bild';

/**
 * Die Richtung (GLOSSARY.md „Richtung“, Entwurf Wegweiser 17.12.2026, Entscheidung Maintainer
 * „A ⭐ Empfehlung komplett“): wofür eine Person Gut gesagt gerade nutzt. Nur die Logik ohne
 * Angular; den Stand hält RichtungService, die Perlen zeigt WegweiserComponent.
 */

export type Richtung = 'finden' | 'ueben' | 'mitschreiben';

/** Feste Reihenfolge der Perlen. Finden ist Standard. */
export const RICHTUNGEN: readonly Richtung[] = ['finden', 'ueben', 'mitschreiben'];
export const STANDARD_RICHTUNG: Richtung = 'finden';

export const RICHTUNG_NAME: Readonly<Record<Richtung, string>> = {
  finden: 'Finden',
  ueben: 'Üben',
  mitschreiben: 'Mitschreiben',
};
export const RICHTUNG_SYMBOL: Readonly<Record<Richtung, string>> = {
  finden: '🔎',
  ueben: '🎯',
  mitschreiben: '✍️',
};

/** Ein Eintrag der Navigation, der an einer Richtung hängt; „beitragen“ ist der Knopf (+). */
export type NavEintrag = 'suchen' | 'fangkorb' | 'meine' | 'fortschritt' | 'beitragen';

/** Was eine Richtung in die Navigation bringt (in der Reihenfolge der Navigation). */
export const NAV_JE_RICHTUNG: Readonly<Record<Richtung, readonly NavEintrag[]>> = {
  finden: ['suchen'],
  ueben: ['fortschritt'],
  mitschreiben: ['fangkorb', 'meine', 'beitragen'],
};

/** Wie die Einträge im Satz „… sind dazugekommen“ heißen, wie sie in der Navigation stehen. */
export const NAV_NAME: Readonly<Record<NavEintrag, string>> = {
  suchen: 'Suchen',
  fangkorb: 'Fundstücke',
  meine: 'Meine',
  fortschritt: 'Fortschritt',
  beitragen: 'Beitragen',
};

/** Die drei Zustände einer Perle: gewählt, schon einmal gewählt, noch nie gewählt. */
export type PerlenZustand = 'jetzt' | 'an' | 'offen';

export function perlenZustand(r: Richtung, jetzt: Richtung, an: ReadonlySet<Richtung>): PerlenZustand {
  if (r === jetzt) {
    return 'jetzt';
  }
  return an.has(r) ? 'an' : 'offen';
}

/** Die Einträge der Navigation, die bei diesen Richtungen zu sehen sind. */
export function navEintraege(an: ReadonlySet<Richtung>): Set<NavEintrag> {
  return new Set(RICHTUNGEN.filter((r) => an.has(r)).flatMap((r) => NAV_JE_RICHTUNG[r]));
}

/** Was mit dieser Richtung neu in die Navigation kommt (vorher nicht zu sehen). */
export function neuInNav(vorher: ReadonlySet<Richtung>, r: Richtung): NavEintrag[] {
  const alt = navEintraege(vorher);
  return NAV_JE_RICHTUNG[r].filter((e) => !alt.has(e));
}

function aufzaehlen(namen: readonly string[]): string {
  return namen.length > 1 ? `${namen.slice(0, -1).join(', ')} und ${namen.at(-1)}` : (namen[0] ?? '');
}

/**
 * Was `role="status"` nach dem Wechsel einmal sagt: „Mitschreiben: Fundstücke, Meine und
 * Beitragen sind dazugekommen.“ Ohne Neues nur die Richtung.
 */
export function wechselSatz(r: Richtung, neu: readonly NavEintrag[]): string {
  const name = RICHTUNG_NAME[r];
  if (neu.length === 0) {
    return `${name} gewählt.`;
  }
  return `${name}: ${aufzaehlen(neu.map((e) => NAV_NAME[e]))} ${neu.length > 1 ? 'sind' : 'ist'} dazugekommen.`;
}

/** Was der Browser sich merkt (RichtungService, richtung-merker.ts). */
export interface RichtungStand {
  jetzt: Richtung;
  /** Einmal gewählte Richtungen; die gewählte gehört immer dazu. */
  an: Richtung[];
  /** Richtungen, deren Rundgang schon lief (beim ersten Tipp auf die Perle). */
  gezeigt: Richtung[];
}

export const LEERER_STAND: RichtungStand = { jetzt: STANDARD_RICHTUNG, an: [STANDARD_RICHTUNG], gezeigt: [] };

function istRichtung(wert: unknown): wert is Richtung {
  return typeof wert === 'string' && (RICHTUNGEN as readonly string[]).includes(wert);
}

function liste(wert: unknown): Richtung[] {
  return Array.isArray(wert) ? RICHTUNGEN.filter((r) => wert.includes(r)) : [];
}

/** Liest einen gemerkten Stand; alles Unbekannte fällt weg, kaputt heißt leer. */
export function standLesen(text: string | null): RichtungStand {
  if (!text) {
    return LEERER_STAND;
  }
  try {
    const roh = JSON.parse(text) as Partial<Record<keyof RichtungStand, unknown>>;
    const jetzt = istRichtung(roh?.jetzt) ? roh.jetzt : STANDARD_RICHTUNG;
    const an = liste(roh?.an);
    return { jetzt, an: RICHTUNGEN.filter((r) => r === jetzt || r === STANDARD_RICHTUNG || an.includes(r)), gezeigt: liste(roh?.gezeigt) };
  } catch {
    return LEERER_STAND;
  }
}

/**
 * Die Bildzeile im Seitenkopf („Seitenkopf 1“ des Entwurfs): was auf dieser Seite passiert, als
 * Weg in drei Bildern; der aktuelle Schritt ist gefüllt. Reine Auskunft, nichts davon ist antippbar.
 * Mitschreiben zeigt die Formen des Stufen-Bilds (Fund · Satz · Antwort), Üben die Symbole.
 */
export interface Bildschritt {
  symbol: string;
  name: string;
  /** Mitschreiben zeigt statt des Symbols die Form der Stufe (Stufen-Bild V3, 17.12.2026). */
  form?: Stufe;
}

export const BILDZEILE: Readonly<Record<Exclude<Richtung, 'finden'>, readonly Bildschritt[]>> = {
  mitschreiben: STUFEN_REIHE.map((stufe) => ({ symbol: '', name: STUFEN_WORT[stufe], form: stufe })),
  ueben: [
    { symbol: '🎯', name: 'Häppchen' },
    { symbol: '📝', name: 'Spickzettel' },
    { symbol: '🌱', name: 'Fortschritt' },
  ],
};

export interface SeitenRichtung {
  richtung: Exclude<Richtung, 'finden'>;
  /** Index des aktuellen Schritts in BILDZEILE. */
  hier: number;
  /** Name der Bildzeile für Screenreader. */
  laut: string;
  /**
   * Nur, wenn die Richtung an ist: Fortschritt steht auch über das Spielgefühl in der Navigation,
   * ohne dass jemand Üben gewählt hat (Review #1088 Befund 7).
   */
  nurWennAn?: boolean;
}

const SEITEN: readonly { pfad: string; kopf: SeitenRichtung }[] = [
  { pfad: '/fangkorb', kopf: { richtung: 'mitschreiben', hier: 1, laut: 'So entsteht eine Antwort' } },
  { pfad: '/contributions', kopf: { richtung: 'mitschreiben', hier: 2, laut: 'So entsteht eine Antwort' } },
  { pfad: '/haeppchen', kopf: { richtung: 'ueben', hier: 0, laut: 'So übst du' } },
  { pfad: '/fortschritt', kopf: { richtung: 'ueben', hier: 2, laut: 'So übst du', nurWennAn: true } },
];

/**
 * Der Seitenkopf zu einer Adresse; null auf Seiten ohne (Start, Treffer, Formulare …).
 * `stapelHier`: Auf den Fundstücken folgt der aktuelle Schritt der obersten Karte im Stapel
 * (StapelStufeService); ohne Meldung gilt der feste Wert der Seite.
 */
export function seitenRichtung(url: string, stapelHier: number | null = null): SeitenRichtung | null {
  const pfad = url.split(/[?#]/)[0];
  const seite = SEITEN.find((s) => pfad === s.pfad || pfad.startsWith(s.pfad + '/'));
  if (!seite) {
    return null;
  }
  return seite.pfad === '/fangkorb' && stapelHier != null ? { ...seite.kopf, hier: stapelHier } : seite.kopf;
}
