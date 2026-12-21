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
  aussage: 'Aussage: ',
  ansehen: 'Antwort ansehen',
  von: 'Von ',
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
/** Eine Anregung auf dem dritten Platz; Üben steht seit der Themen-Reihe im Wegweiser, nicht im Raster. */
export const ANREGUNGEN_IM_RASTER = 1;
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
export type Kachel = AntwortKachel | AnregungsKachel;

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
  const gesehen = new Set(daten.schonDa.map(kern));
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

/** Die neueste Anregung mit bekanntem Kniff (ANREGUNGEN_IM_RASTER), ohne die schon gezeigten. */
export function anregungsKacheln(anregungen: readonly Anregung[], schonGezeigt: readonly string[] = []): AnregungsKachel[] {
  return anregungen.flatMap((a): AnregungsKachel[] => {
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
  }).slice(0, ANREGUNGEN_IM_RASTER);
}

/** Der Platz der Anregung aus der Skizze (der dritte). */
const ANREGUNG_PLATZ = 2;

/**
 * Das Raster in Lesereihenfolge; leer bei weniger als KACHELN_MINDESTENS. Die Anregung steht auf
 * ihrem Platz aus der Skizze, aber nie mehr Anregungen als Antworten: Die sind die Hauptsache.
 * Was fehlt, füllen Antworten.
 */
export function mischen(antworten: readonly AntwortKachel[], anregungen: readonly AnregungsKachel[]): Kachel[] {
  const anregung = antworten.length > 0 ? anregungen[0] : undefined;
  const raster: Kachel[] = antworten.slice(0, KACHELN_HOECHSTENS - (anregung ? 1 : 0));
  if (anregung) {
    raster.splice(ANREGUNG_PLATZ, 0, anregung);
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
