/**
 * Der Wirkungssatz oben in Meine Beitraege, solange noch nichts genutzt ist: was als Naechstes
 * kommt, statt „noch nicht genutzt“ (Leerzustaende 26.11.). Mit Nutzung steht dort die
 * Zahlenreihe; ein Satz mit denselben Zahlen entfaellt (Review 15.12.2026).
 */
export function wirkungssatz(beitraege: number): string {
  return beitraege === 1
    ? 'Sobald jemand deinen Beitrag nutzt, siehst du es hier.'
    : 'Sobald jemand einen deiner Beiträge nutzt, siehst du es hier.';
}
