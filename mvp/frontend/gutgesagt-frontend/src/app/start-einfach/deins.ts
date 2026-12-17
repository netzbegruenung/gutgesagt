import { NeuesArt, NeuesStand, neuesListe } from '../seit-letztem-besuch/neues-liste';
import { domainAus } from '../beitragskarte/karten-daten';
import { plattformAusUrl, plattformName } from '../shared/plattform';
import type { Einwurf } from '../services/einwurf.service';
import type { ContentResult } from '../services/dtos/contributionDtos';
import * as T from './start-einfach-texte';

/**
 * Karte „Deins“ und die Zeile „Seit deinem letzten Besuch“ der einfachen Startseite ohne
 * Angular (Schalter `start_einfach`, GLOSSARY.md „Deins“). Alles nur aus Daten, die das
 * Backend schon liefert: Wirkungs-Echo und Danke seit dem letzten Besuch (Besuch), Nutzung der
 * letzten 7 Tage je eigenem Beitrag (getContributionsOfUser) und die eigenen Einwürfe
 * (getOwnRawInputs). Nichts wird geschätzt oder neu gezählt. Die Zeile „Seit deinem letzten
 * Besuch“ zeigt nur Eigenes (Erfolge, keine Aufgaben: Reise-Review 14.12.2026, Lücke 2).
 */

export interface Deins {
  /** Erste Zeile, der Lohn; null ohne Wirkung. */
  lohn: string[];
  /** Der älteste eigene offene Einwurf; null ohne. */
  einwurf: { id: string; satz: string } | null;
  /** Was der Lohn schon zeigt; die Zeile „Seit deinem letzten Besuch“ lässt es aus. */
  zeigt: NeuesArt[];
  /**
   * Der Lohn als Zahl je Art, in derselben Reihenfolge; am Handy mit Konto stehen sie als Chips in der
   * Sprechblase (StartBlaseComponent), der ganze Satz nur für Screenreader.
   */
  zahlen: DeinsZahl[];
}

/** Eine Lohn-Art mit ihrer Zahl und dem ganzen Satz aus `lohn`. */
export interface DeinsZahl {
  art: T.LohnArt;
  zahl: number;
  satz: string;
}

export type { LohnArt } from './start-einfach-texte';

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

/** Neues seit dem letzten Besuch aus der Antwort des Besuchs, das „Deins“ als Lohn zeigt. */
export interface DeinsNeu {
  /** Zuwachs des Wirkungs-Echos über alle eigenen Beiträge (`neu_oeffentlich_gepostet`). */
  gepostet?: number | null;
  danke?: number | null;
}

/**
 * Die Karte „Deins“; null, wenn es weder Wirkung noch einen offenen Einwurf gibt. Erste Lohnzeile
 * ist das Wirkungs-Echo, die Wirkung nach außen (Reise-Review 14.12.2026, Lücke 3), dann Nutzung
 * und Danke.
 */
export function deinsBauen(
  beitraege: readonly ContentResult[],
  einwuerfe: readonly Einwurf[],
  neu: DeinsNeu,
): Deins | null {
  const lohn: string[] = [];
  const zeigt: NeuesArt[] = [];
  const zahlen: DeinsZahl[] = [];
  const gepostet = neu.gepostet ?? 0;
  if (gepostet > 0) {
    lohn.push(T.lohnGepostet(gepostet, beitraege.length > 1));
    zeigt.push('echo');
    zahlen.push({ art: 'echo', zahl: gepostet, satz: lohn[lohn.length - 1] });
  }
  const neuDanke = neu.danke;
  const genutzt = meistGenutzt(beitraege);
  if (genutzt) {
    lohn.push(T.lohnNutzung(genutzt.title ?? '', genutzt.nutzung_letzte_7_tage ?? 0));
    zeigt.push('nutzung');
    zahlen.push({ art: 'nutzung', zahl: genutzt.nutzung_letzte_7_tage ?? 0, satz: lohn[lohn.length - 1] });
  }
  if (neuDanke && neuDanke > 0) {
    lohn.push(T.lohnDanke(neuDanke));
    zeigt.push('danke');
    zahlen.push({ art: 'danke', zahl: neuDanke, satz: lohn[lohn.length - 1] });
  }
  const offen = aeltesterOffener(einwuerfe);
  const einwurf = offen ? { id: offen.id, satz: einwurfSatz(offen) } : null;
  return lohn.length > 0 || einwurf ? { lohn, einwurf, zeigt, zahlen } : null;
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
  /** Sichtbar nach „Seit deinem letzten Besuch:“, etwa „2 Nutzungen · 1 neue Antwort“. */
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
 * „Seit deinem letzten Besuch“ als eine Zeile statt Kacheln, nur mit eigenem Neuem (Wirkung und
 * Nutzung eigener Beiträge, Antworten auf eigene Aussagen), nicht beim ersten Besuch; ohne
 * Eigenes keine Zeile. `ohne`: Arten, die die Karte „Deins“ schon zeigt (Echo, Nutzung, Danke),
 * damit nichts doppelt steht.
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
