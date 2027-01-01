import { NeuesArt, NeuesStand, neuesListe } from '../seit-letztem-besuch/neues-liste';
import { domainAus } from '../beitragskarte/karten-daten';
import { plattformAusUrl, plattformName } from '../shared/plattform';
import type { Einwurf } from '../services/einwurf.service';
import type { ContentResult } from '../services/dtos/contributionDtos';
import { ROUTES } from '../shared/constants/app.constants';
import * as T from './start-einfach-texte';

/**
 * Die eine eigene Zeile der einfachen Startseite ohne Angular (Schalter `start_einfach`,
 * GLOSSARY.md „Deins“; Startseite ruhiger, 01.01.2027): am Handy in der Sprechblase, ab 900 px
 * unter der Suche. Alles nur aus Daten, die das Backend schon liefert: der Besuch (Neues seit dem
 * letzten Mal), die eigenen Einwürfe (getOwnRawInputs) und die Nutzung der letzten 7 Tage je
 * eigenem Beitrag (getContributionsOfUser). Nichts wird geschätzt oder neu gezählt. Neues ist nur
 * Eigenes (Erfolge, keine Aufgaben: Reise-Review 14.12.2026, Lücke 2).
 */

/**
 * Der älteste eigene Einwurf, der noch auf Ausformulieren wartet (Stufe offen oder
 * destilliert). Der Endpunkt liefert neueste zuerst, höchstens eine Seite; gezählt wird nur,
 * was darin steht.
 */
export function aeltesterOffener(einwuerfe: readonly Einwurf[]): Einwurf | null {
  const offen = einwuerfe.filter((e) => e.status === 'open' || e.status === 'in_progress');
  if (offen.length === 0) {
    return null;
  }
  return offen.reduce((alt, e) => (new Date(e.created_at).getTime() < new Date(alt.created_at).getTime() ? e : alt));
}

/**
 * Welches Fundstück wartet: sein Hinweistext, sonst der schon gespeicherte Satz (der eigene vor
 * dem anderer), sonst woher der Link kommt. Viele Fundstücke sind nur ein Link, dann stand hier
 * „Dein Fundstück wartet.“, ohne dass man es wiedererkannte.
 */
export function einwurfSatz(e: Einwurf): string {
  const text = [e.content, e.own_draft, ...(e.drafts ?? []).map((d) => d.sentence)].find((t) => t?.trim());
  if (text) {
    return T.einwurfWartet(text);
  }
  const plattform = plattformAusUrl(e.url);
  const herkunft = plattform && plattform !== 'web' ? plattformName(plattform) : domainAus(e.url);
  return herkunft ? T.einwurfVonWartet(herkunft) : T.einwurfOhneTextWartet(!!e.image_url);
}

/**
 * Ein Fundstück aus dem Stapel als kurze Zeile für die Ziel-Karte „Hier wirst du gebraucht“
 * (Wegweiser, Mitschreiben): sein Text in „…“, sonst woher es kommt; es kann auch fremd sein, darum
 * ohne „Dein“.
 */
export function fundstueckZeile(e: Einwurf): string {
  const text = [e.content, e.own_draft, ...(e.drafts ?? []).map((d) => d.sentence)].find((t) => t?.trim());
  if (text) {
    return `„${T.kurz(text)}“`;
  }
  const plattform = plattformAusUrl(e.url);
  const herkunft = plattform && plattform !== 'web' ? plattformName(plattform) : domainAus(e.url);
  return herkunft ? T.fundVon(herkunft) : T.FUND_BILD;
}

/**
 * Kurzform je Art für die eine Zeile; ohne Eintrag erscheint die Art dort nicht. Nur Eigenes:
 * neue Fundstücke und Beiträge anderer sind Arbeit bzw. Bestand, kein Lohn (Reise-Review
 * 14.12.2026, Lücke 2); die Zahl neuer Fundstücke steht weiter am Zähler der Navigation.
 */
const KURZ: Partial<Record<NeuesArt, (n: number) => string>> = {
  antworten: (n) => (n === 1 ? '1 neue Antwort' : `${n} neue Antworten`),
  nutzung: (n) => (n === 1 ? '1 Nutzung' : `${n} Nutzungen`),
  echo: (n) => `${n}× gepostet`,
  danke: (n) => `${n}× Danke`,
  ausformuliert: (n) => (n === 1 ? '1 Fundstück beantwortet' : `${n} Fundstücke beantwortet`),
};

export interface NeuesZeile {
  /** Sichtbar nach „Neu:“, etwa „2 Nutzungen · 1 neue Antwort“. */
  text: string;
  ziel: string;
  queryParams?: Record<string, string>;
  fragment?: string;
  /** Diese Arten gelten nach dem Tipp als gesehen. */
  arten: NeuesArt[];
}

/** So viele Zahlen stehen höchstens in der Zeile. */
export const ZEILE_HOECHSTENS = 2;

/**
 * Das Neue seit dem letzten Besuch als eine Zeile, nur mit Eigenem (Wirkung und Nutzung eigener
 * Beiträge, Antworten auf eigene Aussagen), nicht beim ersten Besuch; ohne Eigenes keine Zeile.
 */
export function neuesZeile(stand: NeuesStand | null | undefined, erledigt: ReadonlySet<NeuesArt>): NeuesZeile | null {
  if (!stand || stand.erster_besuch) {
    return null;
  }
  const eintraege = neuesListe(stand)
    .filter((e) => KURZ[e.art] && !erledigt.has(e.art))
    .slice(0, ZEILE_HOECHSTENS);
  if (eintraege.length === 0) {
    return null;
  }
  const erster = eintraege[0];
  return {
    text: eintraege.map((e) => KURZ[e.art]!(Number.parseInt(e.zahl, 10))).join(' · '),
    ziel: erster.ziel,
    queryParams: erster.queryParams,
    fragment: erster.fragment,
    arten: eintraege.map((e) => e.art),
  };
}

/**
 * Welche Art die eine Zeile ist: Neues seit dem letzten Besuch, ein wartendes eigenes Fundstück,
 * oder nur der Weg zu den eigenen Antworten.
 */
export type EigeneArt = 'neues' | 'fund' | 'deins';

export interface EigeneZeile {
  art: EigeneArt;
  text: string;
  ziel: string | string[];
  queryParams?: Record<string, string>;
  fragment?: string;
  /** Nach dem Tipp als gesehen (nur beim Neuen). */
  arten: NeuesArt[];
}

/**
 * Höchstens eine Zeile, in dieser Reihenfolge: das Neue, sonst das älteste wartende Fundstück
 * (führt zum Schreiben der Antwort), sonst „Deins ansehen“, wenn eigene Beiträge diese Woche
 * genutzt wurden; null, wenn nichts davon da ist.
 */
export function eigeneZeile(
  stand: NeuesStand | null | undefined,
  erledigt: ReadonlySet<NeuesArt>,
  beitraege: readonly ContentResult[],
  einwuerfe: readonly Einwurf[],
): EigeneZeile | null {
  const neu = neuesZeile(stand, erledigt);
  if (neu) {
    return { ...neu, art: 'neues', text: `${T.NEU} ${neu.text}` };
  }
  const offen = aeltesterOffener(einwuerfe);
  if (offen) {
    return { art: 'fund', text: einwurfSatz(offen), ziel: ['/destillieren', offen.id], arten: [] };
  }
  return beitraege.some((b) => (b.nutzung_letzte_7_tage ?? 0) > 0)
    ? { art: 'deins', text: T.DEINS_ANSEHEN, ziel: ROUTES.MEINE_BEITRAEGE, arten: [] }
    : null;
}
