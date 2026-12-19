/**
 * Bis 19.12.2026 ließ sich der Wegweiser (bis 17.12.2026 Weg-Zeile) mit „×“ schließen; der Browser
 * merkte sich das unter dem festen Schlüssel „gutgesagt-weg-ausgeblendet“, und es gab keinen Weg
 * zurück. Seitdem bleiben die Perlen immer da (Entscheidung Maintainer 19.12.2026): Der alte Vermerk kommt beim
 * Start einmal weg (Muster services/alte-sitzungskennung.ts), damit alle den Wegweiser wiederhaben.
 * Das Aufräumen kann entfallen, wenn kaum noch jemand einen Browser von vor dem 19.12. hat.
 */
export const WEG_AUSGEBLENDET_SCHLUESSEL = 'gutgesagt-weg-ausgeblendet';

/** Den sicheren Zugriff auf localStorage: ohne Storage (gesperrt) null. */
function lokalerSpeicher(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Entfernt den alten Ausblende-Vermerk des Wegweisers aus dem Browser; scheitert nie. */
export function alterWegVermerkEntfernen(speicher: Storage | null = lokalerSpeicher()): void {
  if (!speicher) {
    return;
  }
  try {
    speicher.removeItem(WEG_AUSGEBLENDET_SCHLUESSEL);
  } catch {
    // Gesperrter Speicher: dann liegt dort auch nichts, das wir lesen würden.
  }
}
