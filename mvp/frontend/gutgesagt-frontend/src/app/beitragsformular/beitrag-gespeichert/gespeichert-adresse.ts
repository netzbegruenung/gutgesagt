import { ActivatedRouteSnapshot } from '@angular/router';

import { EINWURF_PARAM } from '../../destillieren/einwurf-adresse';
import { ROUTES } from '../../shared/constants/app.constants';
import { AUSSAGE_PARAM, SUCHTEXT_PARAM } from '../../shared/formular-adresse';
import { THEMEN_NAMEN } from '../../thema/themen-namen';

/**
 * Was die Ergebnisseite nach dem Speichern wissen muss.
 *
 * Woher das Formular kam, steht in der Adresse (bleibt beim Neuladen erhalten
 * und bestimmt den Zurueck-Pfeil): ?einwurf=<id> aus dem Fangkorb, ?von=suche
 * (optional mit ?suche=<Anfrage>) aus der Suche, sonst frei. Was nur der eben
 * gespeicherte Aufruf weiss - worauf geantwortet wurde und ob die Verknuepfung
 * mit Aussage und Einwurf geklappt hat -, reist als Router-State mit und fehlt nach dem
 * Neuladen einfach.
 */
export const VON_PARAM = 'von';
export const SUCHE_PARAM = 'suche';

/**
 * ?von=hier-fehlt-eine-antwort: Das Formular kam ueber "Antworten" von
 * "Hier fehlt eine Antwort". Es gilt nicht als aus der Suche (sonst zeigte die
 * Ergebnisseite die letzte, fremde Suchanfrage), und die Pfeile fuehren dorthin zurueck.
 */
export const VON_HIER_FEHLT_EINE_ANTWORT = 'hier-fehlt-eine-antwort';

export function vonHierFehltEineAntwort(params: { get(name: string): string | null }): boolean {
  return params.get(VON_PARAM) === VON_HIER_FEHLT_EINE_ANTWORT;
}

/**
 * ?von=hier-fehlt-eine-antwort&thema=verkehr: „Antworten“ stand auf der Themenseite, die
 * Pfeile fuehren dorthin zurueck. Nur bekannte Themen, sonst null.
 */
export const THEMA_PARAM = 'thema';

export function themaAus(params: { get(name: string): string | null }): string | null {
  const thema = params.get(THEMA_PARAM);
  return thema && Object.prototype.hasOwnProperty.call(THEMEN_NAMEN, thema) ? thema : null;
}

/** Wohin die Pfeile nach „Antworten“ fuehren: zum Thema, sonst zu „Hier fehlt eine Antwort“. */
export function hierFehltEltern(params: { get(name: string): string | null }): string {
  const thema = themaAus(params);
  return thema ? `${ROUTES.THEMA}/${thema}` : ROUTES.HIER_FEHLT_EINE_ANTWORT;
}

/**
 * ?von=braunbrocken: Das Formular kam ueber den Weg „Antworten“ an einem Braunbrocken
 * (Sebastian 18.12.2026). Aussage und Antwort entstehen dort in einem Schritt wie bei
 * jedem Beitrag; das Feld fuer die Aussage bleibt leer, das Zitat wird nie uebernommen.
 * Der Pfeil fuehrt zurueck in den Fangkorb.
 */
export const VON_BRAUNBROCKEN = 'braunbrocken';

export function vonBraunbrocken(params: { get(name: string): string | null }): boolean {
  return params.get(VON_PARAM) === VON_BRAUNBROCKEN;
}

/**
 * ?themen=klima,verkehr: die Themen des Braunbrockens als Vorauswahl einer neuen Aussage.
 * Nur Schluessel, kein Freitext; was nicht wie ein Schluessel aussieht, faellt weg.
 */
export const THEMEN_PARAM = 'themen';

export function themenAus(params: { get(name: string): string | null }): string[] {
  return (params.get(THEMEN_PARAM) ?? '')
    .split(',')
    .map((schluessel) => schluessel.trim())
    .filter((schluessel) => /^[a-z0-9-]{1,40}$/.test(schluessel))
    .slice(0, 10);
}

/**
 * ?gesucht=<N>: Wie viele Personen ohne Treffer nach der Aussage gesucht haben, wie
 * "Hier fehlt eine Antwort" sie zeigt. Reist von dort ueber das Formular auf die
 * Ergebnisseite mit, die damit "Luecke zu" sagt; die Zahl steht auf der Herkunftsseite
 * schon offen, ein neuer Abruf entsteht nicht.
 */
export const GESUCHT_PARAM = 'gesucht';

/** Die Zahl aus ?gesucht=: nur eine bis fuenf Ziffern, sonst 0. */
export function gesuchtAus(params: { get(name: string): string | null }): number {
  const roh = params.get(GESUCHT_PARAM) ?? '';
  return /^\d{1,5}$/.test(roh) ? Number(roh) : 0;
}

/** Der Satz unter "Luecke zu.", je nachdem, wie viele Personen gesucht haben. */
export function lueckeZuSatz(personen: number): string {
  if (personen <= 0) {
    return 'Wer danach sucht, findet ab jetzt deine Antwort.';
  }
  return personen === 1
    ? 'Eine Person hat danach gesucht, ab jetzt findet sie was.'
    : `${personen} Personen haben danach gesucht, ab jetzt finden sie was.`;
}

/**
 * Der Satz unter „Lücke zu!“ im großen Moment (#787). Gezählt sind Personen wie in
 * „Hier fehlt eine Antwort“, nicht Suchen; ohne Zahl ein ruhiger Satz ohne Zahl.
 */
export function lueckeZuMomentSatz(personen: number): string {
  if (personen <= 0) {
    return 'Wer danach sucht, findet ab jetzt deine Antwort.';
  }
  return personen === 1
    ? 'Eine Person hat danach gesucht und nichts gefunden. Ab jetzt findet sie deine Antwort.'
    : `${personen} Personen haben danach gesucht und nichts gefunden. Ab jetzt finden sie deine Antwort.`;
}

/**
 * Der Vermerk im Verlaufseintrag (history.state), dass der große Moment „Lücke zu!“ zu
 * dieser Antwort schon stand: Mit „Zurück“ kommt der Eintrag samt Vermerk als Router-State
 * wieder, und der Moment bleibt aus (einmal je Antwort, #787). Kein Browser-Speicher: Der
 * Vermerk haengt nur an diesem Eintrag im Verlauf des Tabs.
 */
export function mitLueckeZuGezeigt(state: unknown): Record<string, unknown> {
  const bisher = state && typeof state === 'object' ? (state as Record<string, unknown>) : {};
  return { ...bisher, lueckeZuGezeigt: true };
}

/**
 * Derselbe Vermerk fuer den Fund-Moment (V4, Entscheidung 28.11.2026): einmal je Beitrag,
 * „Zurück“ und Neuladen bringen ihn mit.
 */
export function mitFundMomentGezeigt(state: unknown): Record<string, unknown> {
  const bisher = state && typeof state === 'object' ? (state as Record<string, unknown>) : {};
  return { ...bisher, fundMomentGezeigt: true };
}

/**
 * Die Parameter der Ergebnisseite, wenn das Formular nicht aus einem Fund kam: zurueck zu „Hier
 * fehlt eine Antwort“ (samt Thema und Nachfrage) oder zur Suche, sonst keine. ``anfrage`` ist die
 * Suchanfrage dieser Sitzung: Mit ?aussage=<id> steht sie nicht in der Adresse des Formulars.
 */
export function rueckwegNachSpeichern(
  params: { get(name: string): string | null },
  anfrage: string | null | undefined,
): Record<string, string> {
  if (vonHierFehltEineAntwort(params)) {
    const thema = themaAus(params);
    const gesucht = gesuchtAus(params);
    return {
      [VON_PARAM]: VON_HIER_FEHLT_EINE_ANTWORT,
      ...(thema ? { [THEMA_PARAM]: thema } : {}),
      ...(gesucht > 0 ? { [GESUCHT_PARAM]: String(gesucht) } : {}),
    };
  }
  if (!params.get(AUSSAGE_PARAM) && !params.get(SUCHTEXT_PARAM)) {
    return {};
  }
  const suche = params.get(SUCHTEXT_PARAM)?.trim() || anfrage?.trim();
  return { [VON_PARAM]: 'suche', ...(suche ? { [SUCHE_PARAM]: suche } : {}) };
}

export type Herkunft = 'fangkorb' | 'suche' | 'frei';

/** Was ein Beitragsformular nach dem Speichern meldet; die Ergebnisseite zeigt es. */
export interface BeitragGespeichert {
  id: string;
  aussage: { id: string; text: string };
  /** false: Aussage angegeben, aber nicht verknuepft - der Beitrag steht trotzdem. */
  verknuepft: boolean;
  /** Die Aussage wurde beim Speichern neu angelegt (laut Server, #617); fehlt sonst. */
  aussageNeu?: boolean;
  /** Die gewaehlten Themen galten nicht (themenHinweisNachSpeichern); fehlt sonst. */
  themenHinweis?: string;
}

export interface GespeichertZustand {
  /** Die Aussage, auf die der Beitrag antwortet; fehlt ohne Aussage. */
  aussage?: { id: string; text: string };
  /** false: Aussage angegeben, aber nicht verknuepft. */
  verknuepft?: boolean;
  /** Die Aussage wurde beim Speichern neu angelegt: Marke "neu" an "Antwort auf" (#617). */
  aussageNeu?: boolean;
  /** Die gewaehlten Themen der neuen Aussage galten nicht: der Satz dazu (#455). */
  themenHinweis?: string;
  /** Nur Fangkorb: false, wenn der Einwurf nicht mit dem Beitrag verknuepft wurde. */
  einwurfVerknuepft?: boolean;
  /** Der große Moment „Lücke zu!“ stand schon (mitLueckeZuGezeigt, #787). */
  lueckeZuGezeigt?: boolean;
  /** Der Fund-Moment stand schon (mitFundMomentGezeigt, V4). */
  fundMomentGezeigt?: boolean;
}

export function herkunftAus(params: { get(name: string): string | null }): Herkunft {
  if (params.get(EINWURF_PARAM)) {
    return 'fangkorb';
  }
  return params.get(VON_PARAM) === 'suche' ? 'suche' : 'frei';
}

/** Der Zurueck-Pfeil der Ergebnisseite: dorthin, woher das Formular kam. */
export function gespeichertEltern(snapshot: ActivatedRouteSnapshot): string {
  const params = snapshot.queryParamMap;
  switch (herkunftAus(params)) {
    case 'fangkorb':
      return '/fangkorb';
    case 'suche': {
      const suche = params.get(SUCHE_PARAM);
      return suche ? `/result?searchQuery=${encodeURIComponent(suche)}` : '/search';
    }
    default:
      return vonHierFehltEineAntwort(params) ? hierFehltEltern(params) : '/contribute';
  }
}
