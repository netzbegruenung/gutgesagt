import { NeuesArt, NeuesStand, neuesListe } from '../seit-letztem-besuch/neues-liste';
import type { Einwurf } from '../services/einwurf.service';
import type { ContentResult } from '../services/dtos/contributionDtos';
import * as T from './start-einfach-texte';

/**
 * Karte „Deins“ und die Zeile „Seit deinem letzten Besuch“ der einfachen Startseite ohne
 * Angular (Schalter `start_einfach`, GLOSSARY.md „Deins“). Alles nur aus Daten, die das
 * Backend schon liefert: Nutzung der letzten 7 Tage je eigenem Beitrag
 * (getContributionsOfUser), Danke seit dem letzten Besuch (Besuch) und die eigenen Einwürfe
 * (getOwnRawInputs). Nichts wird geschätzt oder neu gezählt.
 */

export interface Deins {
  /** Erste Zeile, der Lohn; null ohne Wirkung. */
  lohn: string[];
  /** Der älteste eigene offene Einwurf; null ohne. */
  einwurf: { id: string; satz: string } | null;
  /** Was der Lohn schon zeigt; die Zeile „Seit deinem letzten Besuch“ lässt es aus. */
  zeigt: NeuesArt[];
}

/** Ganze Tage zwischen zwei Zeitpunkten, nie negativ. */
export function tageSeit(iso: string, jetzt: Date): number {
  const ms = jetzt.getTime() - new Date(iso).getTime();
  return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 86_400_000) : 0;
}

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

/** Der eigene Beitrag mit der meisten Nutzung in den letzten 7 Tagen; null ohne Nutzung. */
export function meistGenutzt(beitraege: readonly ContentResult[]): ContentResult | null {
  let bester: ContentResult | null = null;
  for (const b of beitraege) {
    const n = b.nutzung_letzte_7_tage ?? 0;
    if (n > 0 && b.title?.trim() && (!bester || n > (bester.nutzung_letzte_7_tage ?? 0))) {
      bester = b;
    }
  }
  return bester;
}

/** Die Karte „Deins“; null, wenn es weder Wirkung noch einen offenen Einwurf gibt. */
export function deinsBauen(
  beitraege: readonly ContentResult[],
  einwuerfe: readonly Einwurf[],
  neuDanke: number | null | undefined,
  jetzt: Date,
): Deins | null {
  const lohn: string[] = [];
  const zeigt: NeuesArt[] = [];
  const genutzt = meistGenutzt(beitraege);
  if (genutzt) {
    lohn.push(T.lohnNutzung(genutzt.title ?? '', genutzt.nutzung_letzte_7_tage ?? 0));
    zeigt.push('nutzung');
  }
  if (neuDanke && neuDanke > 0) {
    lohn.push(T.lohnDanke(neuDanke));
    zeigt.push('danke');
  }
  const offen = aeltesterOffener(einwuerfe);
  const einwurf = offen
    ? {
        id: offen.id,
        satz: offen.content?.trim() ? T.einwurfWartet(offen.content, tageSeit(offen.created_at, jetzt)) : T.FUNDSTUECK_OHNE_TEXT,
      }
    : null;
  return lohn.length > 0 || einwurf ? { lohn, einwurf, zeigt } : null;
}

/** Kurzform je Art für die eine Zeile; ohne Eintrag erscheint die Art dort nicht. */
const KURZ: Partial<Record<NeuesArt, (n: number) => string>> = {
  antworten: (n) => (n === 1 ? '1 neue Antwort' : `${n} neue Antworten`),
  nutzung: (n) => (n === 1 ? '1 Nutzung' : `${n} Nutzungen`),
  echo: (n) => `${n}× gepostet`,
  danke: (n) => `${n}× Danke`,
  ausformuliert: (n) => (n === 1 ? '1 Fundstück beantwortet' : `${n} Fundstücke beantwortet`),
  einwuerfe: (n) => (n === 1 ? '1 Fundstück' : `${n} Fundstücke`),
  beitraege: (n) => (n === 1 ? '1 neuer Beitrag' : `${n} neue Beiträge`),
};

export interface NeuesZeile {
  /** Sichtbar nach „Seit deinem letzten Besuch:“, etwa „2 Nutzungen · 6 Einwürfe“. */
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
 * „Seit deinem letzten Besuch“ als eine Zeile statt Kacheln, nur mit echtem Neuem (ohne die
 * Zahl der wartenden Aussagen, die kein Stand ist), nicht beim ersten Besuch. `ohne`: Arten,
 * die die Karte „Deins“ schon zeigt (Danke), damit nichts doppelt steht.
 */
export function neuesZeile(
  stand: NeuesStand | null | undefined,
  erledigt: ReadonlySet<NeuesArt>,
  ohne: ReadonlySet<NeuesArt> = new Set(),
): NeuesZeile | null {
  if (!stand || stand.erster_besuch) {
    return null;
  }
  const eintraege = neuesListe(stand)
    .filter((e) => KURZ[e.art] && !erledigt.has(e.art) && !ohne.has(e.art))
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
