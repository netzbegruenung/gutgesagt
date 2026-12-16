import { ROUTES } from '../shared/constants/app.constants';
import { HOT_TAKES } from '../shared/startbeispiel';
import type { Thema } from '../services/dtos/themenDtos';
import { hatLuecke } from '../shared/vorlagen-luecke';
import * as T from './start-einfach-texte';

/**
 * „Frisch aus der Community“ der einfachen Startseite ohne Angular: aus der Antwort von
 * `/content/recent` (dieselbe wie auf der bisherigen Startseite) werden höchstens
 * zwei kleine Gespräche aus Aussage und Antwort.
 */

/** Was die Startseite von einem Beitrag aus `/content/recent` liest. */
export interface FrischerBeitrag {
  id?: string | null;
  result_type?: string | null;
  created?: string | null;
  title?: string | null;
  text?: string | null;
  short_text?: string | null;
  aussage?: { id?: string; text?: string | null; themen?: Thema[] | null } | null;
  /** 1–10; null heißt „neu“. */
  guete?: number | null;
}

export interface Gespraech {
  pfad: string[];
  /** Erstellt am; entscheidet über „Frisch“ oder „Zuletzt ergänzt“. */
  created?: string;
  titel: string;
  /** Worauf geantwortet wird; null ohne Aussage (etwa Bild oder Hintergrundinfo). */
  aussage: string | null;
  /** Der Antworttext; null, wenn der Beitrag nur einen Titel hat. */
  antwort: string | null;
}

/** Nur sie antworten selbst; Posts und Bilder zeigen Fremdes (wie recent-content.component.ts). */
export const ANTWORT_TYPEN: readonly string[] = ['commentary', 'generictext'];

/** So viele Gespräche stehen ab 900 px höchstens nebeneinander, am Handy nur das erste. */
export const GESPRAECHE_HOECHSTENS = 2;

/** Nur Buchstaben und Ziffern, damit Satzzeichen und Leerraum beim Vergleich nicht zählen. */
export function kern(text: string | null | undefined): string {
  return (text ?? '').toLocaleLowerCase('de-DE').replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * Höchstens `anzahl` Gespräche aus den neuesten Beiträgen, zuerst die mit Aussage und Antworttext;
 * Texte mit Platzhalter („[Hier …]“) taugen nicht als erster Eindruck. Reichen sie nicht, füllen
 * die übrigen mit ihrem Titel auf, damit der Bereich auch bei dünner Datenlage nicht halb leer ist.
 * Je Aussage nur ein Gespräch; `schonDa` sind Aussagen, die daneben schon stehen („Heute im Netz“).
 */
export function gespraeche(
  beitraege: readonly FrischerBeitrag[],
  schonDa: readonly string[] = [],
  anzahl = GESPRAECHE_HOECHSTENS,
): Gespraech[] {
  const gesehen = new Set(schonDa.map(kern));
  const alle = beitraege
    .filter((b) => b?.id && b.title?.trim())
    .map((b) => {
      // Die Kurzfassung ist fürs Posten gedacht und passt in die Blase
      const text = ANTWORT_TYPEN.includes(b.result_type ?? '') ? b.short_text?.trim() || b.text?.trim() : null;
      const aussage = b.aussage?.text?.trim() || null;
      const gespraech: Gespraech = {
        pfad: [ROUTES.BEITRAG, b.id as string],
        created: b.created ?? undefined,
        titel: (b.title as string).trim(),
        aussage: aussage ? T.kurz(aussage, 140) : null,
        antwort: text && !hatLuecke(text) ? T.kurz(text, T.ANTWORT_MAX) : null,
      };
      return { gespraech, schluessel: kern(aussage) };
    });
  return [...alle.filter((x) => ganz(x.gespraech)), ...alle.filter((x) => !ganz(x.gespraech))]
    .filter(({ schluessel }) => {
      if (schluessel && gesehen.has(schluessel)) {
        return false;
      }
      gesehen.add(schluessel);
      return true;
    })
    .slice(0, Math.max(0, anzahl))
    .map((x) => x.gespraech);
}

/** Die Aussage in der Mitte des Netzes ganz unten (StartNetzComponent). */
export interface NetzAussage {
  id: string;
  text: string;
}

/**
 * Welche Aussage das Netz unten zeigt: die Aussage der Woche, wenn ein geladener Beitrag auf sie
 * antwortet, sonst die des ersten Gesprächs, das eine hat. `/saal-spruch/heute` nennt nur den Text
 * (keine ID) und in Häppchen-Wochen gar keinen; die ID kommt deshalb immer aus `/content/recent`.
 */
export function netzAussage(
  spruch: string | null | undefined,
  gezeigt: readonly Pick<Gespraech, 'pfad'>[],
  beitraege: readonly FrischerBeitrag[],
): NetzAussage | null {
  const woche = kern(spruch);
  const kandidaten = [
    woche ? beitraege.find((b) => b.aussage?.id && kern(b.aussage.text) === woche) : undefined,
    ...gezeigt.map((g) => beitraege.find((b) => b.id === g.pfad[1])),
  ];
  for (const { aussage } of kandidaten.filter((b) => !!b)) {
    if (aussage?.id && aussage.text?.trim()) {
      return { id: aussage.id, text: aussage.text.trim() };
    }
  }
  return null;
}

/** Aussage und Antwort: ein ganzes Gespräch, nicht nur ein Titel. */
export function ganz(g: Gespraech): boolean {
  return !!g.aussage && !!g.antwort;
}

export interface Beispiel {
  text: string;
  /** Emoji zum Gegenstand der Aussage, nur Zierde. */
  symbol: string;
}

/** Symbole zu HOT_TAKES, gleiche Reihenfolge: Windräder, Heizung, E-Auto, Tempolimit, Wärmepumpe. */
const SYMBOLE: readonly string[] = ['🐦', '🌡️', '🚗', '🚦', '🏠'];
/** Das Startbeispiel (0) zuletzt: Das Suchfeld tippt es schon als Erstes vor. */
const REIHENFOLGE: readonly number[] = [1, 2, 3, 4, 0];
export const BEISPIELE_HOECHSTENS = 3;

/**
 * Beispielaussagen zum Antippen: dieselben Sätze, die das Suchfeld vortippt, ohne die, deren
 * Aussage daneben schon steht (`schonDa`: Community und „Heute im Netz“).
 */
export function beispiele(schonDa: readonly (string | null | undefined)[]): Beispiel[] {
  const da = new Set(schonDa.map(kern));
  return REIHENFOLGE.filter((i) => !da.has(kern(HOT_TAKES[i].aussage)) && !da.has(kern(HOT_TAKES[i].text)))
    .slice(0, BEISPIELE_HOECHSTENS)
    .map((i) => ({ text: HOT_TAKES[i].text, symbol: SYMBOLE[i] }));
}
