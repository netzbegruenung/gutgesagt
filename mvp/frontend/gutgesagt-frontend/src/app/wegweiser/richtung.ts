import { ROUTES } from '../shared/constants/app.constants';
import { STUFEN_WORT, Stufe } from '../shared/stufen-bild/stufen-bild';

/**
 * Die Richtung (GLOSSARY.md „Richtung“, Entwurf Wegweiser 17.12.2026, Entscheidung Maintainer
 * „A ⭐ Empfehlung komplett“): wofür eine Person Gut gesagt gerade nutzt. Nur die Logik ohne
 * Angular; den Stand hält RichtungService, die Perlen zeigt HauptnavigationComponent.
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
 * Die Schrittreihe im Seitenkopf (Navigationsumbau v1.9.0, Entscheidung Maintainer 20.12.2026):
 * Fund → Satz → Antwort, eine Bauart (Kreis mit Zeichen, 38 px), antippbar. Sie steht nur bei
 * Mitschreiben; Üben hat keine Reihe mehr. Der aktuelle Schritt folgt der Seite.
 */
export interface Schritt {
  stufe: Stufe;
  name: string;
  bild: string;
  pfad: string;
}

export const FUND_PFAD = '/mitschreiben/fund';
export const SATZ_PFAD = '/fangkorb';
export const ANTWORT_PFAD = '/contributions';
/** Tippen auf „Mitschreiben“: landet beim nächsten offenen Schritt (naechsterSchritt). */
export const MITSCHREIBEN_PFAD = '/mitschreiben';

export const SCHRITTE: readonly Schritt[] = [
  { stufe: 'fund', name: STUFEN_WORT.fund, bild: 'perlen/fund.svg', pfad: FUND_PFAD },
  { stufe: 'satz', name: STUFEN_WORT.satz, bild: 'perlen/satz.svg', pfad: SATZ_PFAD },
  { stufe: 'antwort', name: STUFEN_WORT.antwort, bild: 'perlen/antwort.svg', pfad: ANTWORT_PFAD },
];

/**
 * „Antwort fehlt“ (bis 22.12.2026 „Gesucht“) rechts in der Kopfzeile von Mitschreiben (Maintainer 22.12.2026): die Aussagen ohne Antwort
 * („Hier fehlt eine Antwort“). Kein Schritt der Kette, deshalb ohne Linie und nicht in SCHRITTE.
 */
export const GESUCHT = { name: 'Antwort fehlt', bild: 'perlen/gesucht.svg', pfad: ROUTES.HIER_FEHLT_EINE_ANTWORT } as const;

/** Ob die Adresse die Seite hinter „Antwort fehlt“ ist. */
export function istGesucht(url: string): boolean {
  return url.split(/[?#]/)[0] === GESUCHT.pfad;
}

/** Ob über der Seite die Kopfzeile von Mitschreiben steht: auf jedem Schritt und auf „Antwort fehlt“. */
export function mitSchrittreihe(url: string): boolean {
  return schrittVonUrl(url) !== null || istGesucht(url);
}

/** Welche Seiten zu welchem Schritt gehören (Index in SCHRITTE); Schreibseite und Stapel sind Satz. */
const SEITEN: readonly { pfad: string; hier: number }[] = [
  { pfad: FUND_PFAD, hier: 0 },
  { pfad: SATZ_PFAD, hier: 1 },
  { pfad: '/destillieren', hier: 1 },
  { pfad: ANTWORT_PFAD, hier: 2 },
];

/** Der Index des Schritts, zu dem diese Adresse gehört; null auf allen anderen Seiten. */
export function schrittVonUrl(url: string): number | null {
  const pfad = url.split(/[?#]/)[0];
  return SEITEN.find((s) => pfad === s.pfad || pfad.startsWith(s.pfad + '/'))?.hier ?? null;
}

/**
 * Landelogik „nächster offener Schritt“: eigene Funde ohne Satz → Satz; sonst eigene Funde mit
 * Satz, aber ohne Antwort → Antwort; sonst Fund. `offen`: noch ohne Satz, `mitSatz`: Satz da,
 * Antwort fehlt (beide ohne verworfene Funde).
 */
export function naechsterSchritt(zaehlung: { offen: number; mitSatz: number }): Schritt {
  if (zaehlung.offen > 0) {
    return SCHRITTE[1];
  }
  return zaehlung.mitSatz > 0 ? SCHRITTE[2] : SCHRITTE[0];
}
