/**
 * Bestandszahl auf der Startseite (Entscheidung des Maintainers vom 25.11.2026; seit den Zwei
 * Türen 09.12.2026 in der Tür „Antwort finden“): zeigt, wie viel schon da ist, etwa „800 Antworten
 * parat“ (start-tueren/kontern-tuer.component.ts). Nur Inhalte, keine Personen, keine Nutzung, keine Konten.
 *
 * Gezählt wird, was /getMetrics ohnehin für alle liefert: sichtbare Kommentare und Aussagen ohne
 * unbeantwortete Suchanfragen (Vormoderation). Abgerundet auf runde Stufen, damit die Zahl nicht
 * täglich zuckt; nie aufgerundet, die Zahl ist also nie größer als der Bestand.
 */

import { ZuwachsDto } from '../services/dtos/metricsDtos';

/** Darunter bleibt die Unterzeile ohne Zahl: „3 Antworten“ zeigt noch keinen Gewinn. */
export const BESTAND_MINDEST_KOMMENTARE = 10;

/** Im Code die Glossarbegriffe; die Oberfläche schreibt bewusst „Antworten“. Die Aussagen zählen
 * nur noch für die Mindestgrenze, die Zeile nennt sie seit dem Rundgang 28.11. nicht mehr. */
export interface Bestandszahl {
  /** Kommentare, abgerundet */
  kommentare: number;
  /** Aussagen, abgerundet */
  aussagen: number;
}

/**
 * Nach unten auf eine runde Stufe: unter 10 genau, bis 99 auf Zehner, bis 999 auf 50er,
 * bis 9.999 auf Hunderter, darüber auf Tausender.
 */
export function abgerundet(wert: number): number {
  const n = Math.max(0, Math.floor(wert));
  const stufe = n < 10 ? 1 : n < 100 ? 10 : n < 1000 ? 50 : n < 10000 ? 100 : 1000;
  return n - (n % stufe);
}

/** null: zu wenig Bestand oder eine Zählung fehlt (0 heißt bei /getMetrics auch „Fehler“). */
export function bestandszahl(kommentare: number | undefined, aussagen: number | undefined): Bestandszahl | null {
  if (kommentare === undefined || aussagen === undefined || !(kommentare >= BESTAND_MINDEST_KOMMENTARE) || !(aussagen >= 1)) {
    return null;
  }
  return { kommentare: abgerundet(kommentare), aussagen: abgerundet(aussagen) };
}

/** Erst ab so vielen neuen Antworten in sieben Tagen nennt die Tür den Zuwachs, nie „+0“. */
export const ZUWACHS_AB = 3;

/**
 * Der Zuwachs für die Tür „Antwort finden“ („+8 diese Woche“, Entscheidung Maintainer 09.12.2026:
 * „„+N“ behalten“): ``neu_7_tage`` ab ZUWACHS_AB, abgerundet wie der Bestand und nie größer als er;
 * sonst null. ``kommentare`` ist die genaue Zahl aus /getMetrics; ohne sie nur gerundet.
 */
export function zuwachsZahl(zuwachs: ZuwachsDto | null | undefined, kommentare?: number): number | null {
  const neu = zuwachs?.neu_7_tage;
  if (typeof neu !== 'number' || neu < ZUWACHS_AB) {
    return null;
  }
  const bestand = typeof kommentare === 'number' && kommentare > 0 ? kommentare : null;
  return bestand !== null ? Math.min(abgerundet(neu), abgerundet(bestand)) : abgerundet(neu);
}
