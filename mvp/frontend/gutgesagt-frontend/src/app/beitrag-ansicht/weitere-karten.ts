import type { AussageNetz } from '../netz/netz';
import type { AussageKurz, WeitereAntwort } from '../services/content.service';

/** Eine Karte rechts auf der Beitragsseite: eine Aussage und eine Antwort darauf. */
export interface WeitereKarte {
  /** Die Antwort, zu der die Karte führt. */
  id: string;
  aussage: string;
  text: string;
  /** Antwort auf dieselbe Aussage oder auf eine ähnliche. */
  art: 'weitere' | 'aehnlich';
}

export const KARTEN_HOECHSTENS = 10;
/** Nach so vielen Antworten auf dieselbe Aussage folgt eine zu einer ähnlichen. */
const WEITERE_JE_AEHNLICHE = 2;

/**
 * Weitere Antworten auf dieselbe Aussage, gemischt mit Antworten auf ähnliche (Sebastian 22.12.2026).
 * Die ähnlichen kommen aus dem Sternbild, das die Seite ohnehin lädt: die Nachbar-Aussagen („ähnlich“
 * vor „gleiches Thema“) mit ihrer ersten Antwort. Keine Antwort steht zweimal da, die eigene nie.
 */
export function weitereKarten(
  eigeneId: string,
  aussage: AussageKurz | null,
  weitere: WeitereAntwort[],
  stern: AussageNetz | null,
): WeitereKarte[] {
  const schon = new Set([eigeneId]);
  const neu = (id: string) => !schon.has(id) && !!schon.add(id);
  const selbe: WeitereKarte[] = aussage
    ? weitere.filter((w) => neu(w.id)).map((w) => ({ id: w.id, aussage: aussage.text, text: w.titel, art: 'weitere' }))
    : [];
  const aehnliche: WeitereKarte[] = [];
  for (const kante of ['aehnlich', 'thema']) {
    for (const n of stern?.nachbarn ?? []) {
      const antwort =
        n.kante === kante && n.art === 'aussage' ? n.weiter?.find((w) => w.kante === 'antwort' && !schon.has(w.id)) : undefined;
      if (antwort && neu(antwort.id)) {
        aehnliche.push({ id: antwort.id, aussage: n.text, text: antwort.text, art: 'aehnlich' });
      }
    }
  }
  const karten: WeitereKarte[] = [];
  while (selbe.length || aehnliche.length) {
    karten.push(...selbe.splice(0, WEITERE_JE_AEHNLICHE), ...aehnliche.splice(0, 1));
  }
  return karten.slice(0, KARTEN_HOECHSTENS);
}
