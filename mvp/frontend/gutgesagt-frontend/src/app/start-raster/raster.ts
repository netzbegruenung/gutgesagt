import { HaeppchenArt } from '../services/haeppchen.service';
import { Anregung } from '../services/anregungen.service';
import { Thema } from '../services/dtos/themenDtos';
import { ROUTES } from '../shared/constants/app.constants';
import { Kniff, kniffeVon } from '../shared/kniffe';
import { plattformAusName, plattformName } from '../shared/plattform';
import { hatLuecke } from '../shared/vorlagen-luecke';
import { normierteGuete } from '../shared/components/siegel/siegel-zeichnung';
import { ANTWORT_TYPEN, FrischerBeitrag, kern } from '../start-einfach/community';
import { kurz } from '../start-einfach/start-einfach-texte';

/**
 * Das gemischte Raster unten auf der einfachen Startseite ohne Angular: welche Kacheln,
 * in welcher Reihenfolge (Entscheidung Maintainer 15.12.2026, „S2: gemischt“).
 */

export const TEXTE = {
  titel: 'Mehr zum Stöbern',
  antwort: 'Antwort: ',
  von: 'Von ',
  ueben: 'Zum Üben',
  uebenFrage: 'Was würdest du darauf antworten?',
  uebenLos: 'Üben',
  zurSuche: 'Mehr Antworten über die Suche finden',
  zuAnregungen: 'Alle Anregungen ansehen',
} as const;

/**
 * Eine Reihe zu dreien; am Handy zeigt das Stylesheet die ersten zwei (Themen-Reihe darüber,
 * Entwurf start-karten V1, Entscheidung Maintainer 17.12.2026; vorher neun, am Handy sechs).
 */
export const KACHELN_HOECHSTENS = 3;
/** Darunter gibt es kein Raster. */
export const KACHELN_MINDESTENS = 3;
/** Ab so vielen Antworten im Raster entfällt „Zum Ausprobieren“; mit den Gesprächen darüber sind es dann vier. */
export const ANTWORTEN_GENUG = 2;
export const ANREGUNGEN_IM_RASTER = 2;
/** Ein Beitrag ohne Güte ist „neu“, nicht schlecht: Er steht, wo die Mitte der Skala stünde. */
const GUETE_FUER_NEU = 5;

/**
 * Ein Beitrag aus `/content/recent` mit dem Namen: Der Endpunkt liefert `autor_name` nur Angemeldeten
 * und nur bei Antworten und Hintergrundinfos (Jura 08.12.2026), sonst null.
 */
export type RasterBeitrag = FrischerBeitrag & { autor_name?: string | null; ist_eigener_beitrag?: boolean | null };

/** Was das Raster braucht; alles steht schon fest, wenn es gesetzt wird. */
export interface RasterDaten {
  beitraege: readonly RasterBeitrag[];
  /** Aussagen, die weiter oben schon stehen (Gespräche, Aussage des Tages). */
  schonDa: readonly string[];
  /** Beiträge, die weiter oben schon stehen. */
  schonGezeigt: readonly string[];
  /** Das Häppchen für die Kachel „Zum Üben“; null, wenn „Üben“ oben schon steht oder nichts offen ist. */
  ueben: { art: HaeppchenArt; aussage: string } | null;
}

export interface AntwortKachel {
  art: 'antwort';
  pfad: string[];
  guete: number | null;
  aussage: string;
  text: string;
  /** Der Name klein unter der Antwort („Karte leise“, 17.12.2026); null ohne Anmeldung oder ohne Namen. */
  name: string | null;
}
export interface AnregungsKachel {
  art: 'anregung';
  pfad: string[];
  kniff: Kniff;
  titel: string;
  plattform: string;
}
export interface UebenKachel {
  art: 'ueben';
  haeppchen: HaeppchenArt;
  aussage: string;
}
export type Kachel = AntwortKachel | AnregungsKachel | UebenKachel;

function zeit(b: FrischerBeitrag): number {
  return Date.parse(b.created ?? '') || 0;
}

/** Bei gleicher Güte das Neuere zuerst. */
function nachGuete(a: FrischerBeitrag, b: FrischerBeitrag): number {
  const g = (x: FrischerBeitrag) => normierteGuete(x.guete) ?? GUETE_FUER_NEU;
  return g(b) - g(a) || zeit(b) - zeit(a);
}

/** „Du“ am eigenen Beitrag, sonst der Anzeigename; nie die Kennung. */
function nameVon(b: RasterBeitrag): string | null {
  return b.ist_eigener_beitrag ? 'Du' : b.autor_name?.trim() || null;
}

/**
 * Höchstens KACHELN_HOECHSTENS Antworten mit Aussage und Text: nach Güte, dann nach Datum, je
 * Aussage nur eine. Themen wechseln sich ab: Ein Thema kommt erst wieder dran, wenn jedes andere
 * so oft da war; die der Gespräche darüber zählen mit.
 */
export function antwortKacheln(daten: RasterDaten): AntwortKachel[] {
  const gesehen = new Set([...daten.schonDa, ...(daten.ueben ? [daten.ueben.aussage] : [])].map(kern));
  const offen = [...daten.beitraege]
    .sort(nachGuete)
    .flatMap((b) => {
      const text = b.short_text?.trim() || b.text?.trim();
      const aussage = b.aussage?.text?.trim();
      if (!b.id || daten.schonGezeigt.includes(b.id) || !ANTWORT_TYPEN.includes(b.result_type ?? '')) return [];
      if (!text || !aussage || hatLuecke(text) || gesehen.has(kern(aussage))) return [];
      gesehen.add(kern(aussage));
      return [{ beitrag: b, id: b.id, text, aussage, thema: b.aussage?.themen?.[0] ?? null }];
    });
  const oft = new Map<string, number>();
  const anzahl = (t: Thema | null) => oft.get(t?.schluessel ?? '') ?? 0;
  for (const b of daten.beitraege.filter((x) => x.id && daten.schonGezeigt.includes(x.id))) {
    const thema = b.aussage?.themen?.[0] ?? null;
    oft.set(thema?.schluessel ?? '', anzahl(thema) + 1);
  }
  const kacheln: AntwortKachel[] = [];
  while (offen.length && kacheln.length < KACHELN_HOECHSTENS) {
    const wenigste = Math.min(...offen.map((o) => anzahl(o.thema)));
    const [o] = offen.splice(offen.findIndex((x) => anzahl(x.thema) === wenigste), 1);
    oft.set(o.thema?.schluessel ?? '', wenigste + 1);
    kacheln.push({
      art: 'antwort',
      pfad: [ROUTES.BEITRAG, o.id],
      guete: o.beitrag.guete ?? null,
      aussage: kurz(o.aussage, 140),
      text: kurz(o.text, 200),
      name: nameVon(o.beitrag),
    });
  }
  return kacheln;
}

/** Die neuesten Anregungen mit bekanntem Kniff, möglichst mit verschiedenen Kniffen, ohne die schon gezeigten. */
export function anregungsKacheln(anregungen: readonly Anregung[], schonGezeigt: readonly string[] = []): AnregungsKachel[] {
  const alle = anregungen.flatMap((a): AnregungsKachel[] => {
    const kniff = kniffeVon(a.kniffe)[0];
    const titel = a.title?.trim();
    if (!a.id || schonGezeigt.includes(a.id) || !kniff || !titel) return [];
    const plattform = plattformAusName(a.platform);
    return [{
      art: 'anregung',
      pfad: [ROUTES.BEITRAG, a.id],
      kniff,
      titel: kurz(titel, 120),
      plattform: plattform ? plattformName(plattform) : a.platform?.trim() || 'Web',
    }];
  });
  const andere = alle.filter((a, i) => alle.findIndex((b) => b.kniff.wert === a.kniff.wert) === i);
  return [...andere, ...alle.filter((a) => !andere.includes(a))].slice(0, ANREGUNGEN_IM_RASTER);
}

/** Plätze der Skizze, die keine Antwort sind: Anregung, Üben, Anregung. */
const ANDERE_PLAETZE = [2, 5, 7];

/**
 * Das Raster in Lesereihenfolge; leer bei weniger als KACHELN_MINDESTENS. Anregungen und Üben
 * stehen auf ihren Plätzen aus der Skizze, aber nie mehr als Antworten: Die sind die Hauptsache.
 * Was fehlt, füllen Antworten.
 */
export function mischen(
  antworten: readonly AntwortKachel[],
  anregungen: readonly AnregungsKachel[],
  ueben: RasterDaten['ueben'],
): Kachel[] {
  const [erste, zweite] = anregungen;
  const uebenKachel: UebenKachel | undefined = ueben
    ? { art: 'ueben', haeppchen: ueben.art, aussage: kurz(ueben.aussage, 140) }
    : undefined;
  const andere = [erste, uebenKachel, zweite]
    .map((kachel, i) => ({ kachel, platz: ANDERE_PLAETZE[i] }))
    // Nur Plätze innerhalb des Rasters: bei drei Kacheln also nur die erste Anregung auf Platz 3
    .filter((x): x is { kachel: AnregungsKachel | UebenKachel; platz: number } => !!x.kachel && x.platz < KACHELN_HOECHSTENS)
    .slice(0, antworten.length);
  const raster: Kachel[] = antworten.slice(0, KACHELN_HOECHSTENS - andere.length);
  for (const { kachel, platz } of andere) {
    raster.splice(platz, 0, kachel);
  }
  return raster.length < KACHELN_MINDESTENS ? [] : raster;
}

/**
 * So viele Kacheln am Ende stehen zu zweit statt zu dritt in der Reihe, damit bei jeder Anzahl
 * jede Reihe voll ist und keine Kachel allein steht: 4 = 2+2, 5 = 3+2, 7 = 3+2+2, 8 = 3+3+2.
 */
export function zuZweit(anzahl: number): number {
  return [0, 4, 2][anzahl % 3];
}
