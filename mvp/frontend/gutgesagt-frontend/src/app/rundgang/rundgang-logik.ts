/**
 * Die Regeln der Rundgänge ohne Angular und ohne DOM (07.12.2026): wer welchen Rundgang sieht,
 * wann einer von selbst startet, wie ein Startlink gelesen wird, welches Ziel ein Schritt nimmt
 * und wie der Zähler lautet. RundgangService und RundgangComponent binden nur an; geprüft wird
 * hier tabellengetrieben (rundgang-logik.spec.ts). Die Schritte selbst stehen in rundgang-daten.ts.
 */

import { RUNDGAENGE, Rolle, RundgangId, RundgangSchritt } from './rundgang-daten';

/** Query-Parameter des Startlinks, etwa `/search?rundgang=fangkorb`. */
export const STARTLINK_PARAM = 'rundgang';

/**
 * Seiten, über denen kein Rundgang startet, auch nicht über einen Startlink: Anmeldung,
 * Einwilligung und Einladung verlangen erst eine Antwort. Ein Startlink wartet, bis die Person
 * dort fertig ist.
 */
export const PFLICHTSEITEN: readonly string[] = ['/login', '/einwilligung', '/einladung', '/willkommen'];

/** Ab dann gilt ein Ersatzziel, wenn das bessere noch fehlt (es kann nachladen). */
export const ERSATZ_NACH_MS = 1500;

/** Die Rolle aus den Anmeldedaten. */
export function rolleAus(info: { isAuthenticated: boolean; isAdmin?: boolean } | null): Rolle {
  if (!info?.isAuthenticated) return 'besucher';
  return info.isAdmin ? 'admin' : 'angemeldet';
}

/**
 * Ob es den Rundgang für diese Rolle gibt. „Selbst beitragen“ gibt es auch ohne Konto: dann als
 * Vorschau in Bildern (RundgangService.starten).
 */
export function rundgangErlaubt(id: RundgangId, rolle: Rolle): boolean {
  const fuer = RUNDGAENGE[id].fuer;
  if (fuer === 'admin') return rolle === 'admin';
  if (fuer === 'angemeldet') return rolle !== 'besucher';
  return true;
}

/** Die Rundgänge, die Hilfe und Startlink für diese Rolle kennen, in fester Reihenfolge. */
export function rundgaengeFuer(rolle: Rolle): RundgangId[] {
  return (Object.keys(RUNDGAENGE) as RundgangId[]).filter((id) => rundgangErlaubt(id, rolle));
}

/**
 * Die id aus einem Startlink: nur ein einzelner Text, der ein bekannter Rundgang ist. Mehrfach
 * angegeben (Liste), unbekannt oder ein Name aus dem Prototyp (`__proto__`, `constructor`) gilt
 * nicht.
 */
export function startlinkLesen(wert: unknown): RundgangId | null {
  return typeof wert === 'string' && Object.hasOwn(RUNDGAENGE, wert) ? (wert as RundgangId) : null;
}

/**
 * Liest den Startlink aus einer Adresse der App (Pfad mit Query) und gibt die Adresse ohne ihn
 * zurück; `null`, wenn die Adresse keinen trägt. Mehrfach angegeben zählt wie unbekannt.
 */
export function startlinkAus(url: string): { id: RundgangId | null; ohne: string } | null {
  const [vorFragment, fragment] = teilen(url, '#');
  const [pfad, query] = teilen(vorFragment, '?');
  if (query === undefined) return null;
  const params = new URLSearchParams(query);
  if (!params.has(STARTLINK_PARAM)) return null;
  const werte = params.getAll(STARTLINK_PARAM);
  params.delete(STARTLINK_PARAM);
  const rest = params.toString();
  const ohne = pfad + (rest ? `?${rest}` : '') + (fragment !== undefined ? `#${fragment}` : '');
  return { id: werte.length === 1 ? startlinkLesen(werte[0]) : null, ohne };
}

function teilen(text: string, zeichen: string): [string, string | undefined] {
  const i = text.indexOf(zeichen);
  return i < 0 ? [text, undefined] : [text.slice(0, i), text.slice(i + 1)];
}

/** Liegt der Pfad (ohne Query) auf oder unter `seite`? `/search` trifft nicht `/searchx`. */
export function liegtAuf(url: string, seite: string): boolean {
  const pfad = teilen(teilen(url, '#')[0], '?')[0];
  return pfad === seite || pfad.startsWith(seite.endsWith('/') ? seite : `${seite}/`);
}

export interface StartLage {
  /** Aktuelle Adresse der App. */
  url: string;
  /** Null, solange nicht feststeht, wer da ist. */
  rolle: Rolle | null;
  /** Angemeldet und die Art.-9-Einwilligung ist geklärt; ohne Konto immer wahr. */
  eingewilligt: boolean;
  /** Ein Dialog ist offen (Hilfe, Melden, Einwilligungshinweis …). */
  dialogOffen: boolean;
  /** Ein Rundgang läuft oder lädt gerade seinen ersten Schritt. */
  laeuft: boolean;
}

/** Ob jetzt eine Pflicht davorsteht: Anmeldung, Einwilligung, Einladung oder ein offener Dialog. */
function blockiert(lage: StartLage): boolean {
  return (
    lage.rolle === null ||
    lage.dialogOffen ||
    lage.laeuft ||
    !lage.eingewilligt ||
    PFLICHTSEITEN.some((s) => liegtAuf(lage.url, s))
  );
}

/**
 * Was mit einem vorgemerkten Startlink jetzt geschieht: starten, weiter warten (eine Pflicht
 * steht davor, die Rolle ist noch offen) oder verwerfen (den Rundgang gibt es für diese Rolle nicht).
 * Ohne Konto wartet ein Rundgang für Angemeldete, statt zu verfallen: Meldet sich die Person im
 * selben Besuch an (oder meldete die Sitzungsprüfung sie nur kurz als Besucher), startet er dann.
 */
export function startlinkJetzt(id: RundgangId, lage: StartLage): 'starten' | 'warten' | 'verwerfen' {
  if (blockiert(lage)) return 'warten';
  const rolle = lage.rolle as Rolle;
  if (rundgangErlaubt(id, rolle)) return 'starten';
  return rolle === 'besucher' ? 'warten' : 'verwerfen';
}

export interface AutostartLage extends StartLage {
  /** In diesem Besuch lief schon ein Rundgang (von selbst, über Hilfe oder Startlink). */
  schonEinerImBesuch: boolean;
  /** Ein Startlink wartet noch: Er geht vor. */
  startlinkWartet: boolean;
  /** Ob der Vermerk unter diesem Schlüssel schon steht (oder in diesem Besuch gesetzt wurde). */
  gesehen: (schluessel: string) => boolean;
  /**
   * Der allererste Besuch dieses Kontos (Antwort auf den Besuch, `erster_besuch`); null, solange
   * sie aussteht oder fehlt. Nur dann starten Rundgänge mit `nurErsterBesuch` von selbst.
   */
  ersterBesuch: boolean | null;
}

/**
 * Welcher Rundgang jetzt von selbst startet, sonst null. Nur angemeldet und eingewilligt, nur auf
 * den eigenen Seiten des Rundgangs (so nie über Formularen, Einladung oder Einwilligung), nie zwei
 * zugleich, nie über einem offenen Dialog, nie nach einem anderen im selben Besuch und nie, solange
 * ein Startlink wartet. Je Rundgang nur einmal: danach steht sein Vermerk. Einer mit
 * `nurErsterBesuch` nur beim ersten Besuch des Kontos; sonst bleibt nur sein Band.
 */
export function autostartFaellig(lage: AutostartLage): RundgangId | null {
  if (blockiert(lage) || lage.rolle === 'besucher' || lage.schonEinerImBesuch || lage.startlinkWartet) return null;
  for (const id of rundgaengeFuer(lage.rolle as Rolle)) {
    const auto = RUNDGAENGE[id].autostart;
    if (!auto || (auto.nurErsterBesuch && lage.ersterBesuch !== true)) continue;
    if (auto.seiten.some((s) => liegtAuf(lage.url, s)) && !lage.gesehen(auto.schluessel)) return id;
  }
  return null;
}

/** Selektoren des Ziels in Rangfolge. */
export function zielSelektoren(schritt: Pick<RundgangSchritt, 'ziel'>): readonly string[] {
  return typeof schritt.ziel === 'string' ? [schritt.ziel] : schritt.ziel;
}

/**
 * Ziel aus den sichtbaren Treffern je Rang (Reihenfolge wie `zielSelektoren`): das erste sofort,
 * ein Ersatz erst nach ERSATZ_NACH_MS, denn das bessere kann noch nachladen. Null: weiter warten.
 */
export function zielWaehlen<T>(trefferJeRang: readonly (T | null)[], vergangenMs: number): T | null {
  for (const [rang, treffer] of trefferJeRang.entries()) {
    if (treffer !== null && (rang === 0 || vergangenMs >= ERSATZ_NACH_MS)) return treffer;
  }
  return null;
}

/** Ab hier zeigt die App den mobilen Kopf mit unterer Leiste (app.component.ts). */
export const MOBILER_KOPF = '(max-width: 959px)';

/** Mobiler Kopf: Die Schrittzahl kann dort kleiner sein (nurDesktop). */
export function mobilerKopf(passt: (q: string) => boolean = (q) => typeof window.matchMedia === 'function' && window.matchMedia(q).matches): boolean {
  return passt(MOBILER_KOPF);
}

/** Zähler: sichtbar kurz „2/5“, für Screenreader „Schritt 2 von 5“. */
export function schrittAnzeige(index: number, gesamt: number): { kurz: string; lang: string } {
  return { kurz: `${index + 1}/${gesamt}`, lang: `Schritt ${index + 1} von ${gesamt}` };
}

export type RundgangAktion = 'weiter' | 'zurueck' | 'ende';

/** Tasten in der Sprechblase: Escape beendet, Pfeil rechts und links blättern. */
export function rundgangTaste(taste: string): RundgangAktion | null {
  if (taste === 'Escape' || taste === 'Esc') return 'ende';
  if (taste === 'ArrowRight') return 'weiter';
  if (taste === 'ArrowLeft') return 'zurueck';
  return null;
}
