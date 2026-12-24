/**
 * Vision, Mission und Verhaltensregeln von Gut gesagt, wörtlich wie am 14.12.2026 entschieden
 * (leitbild.spec.ts hält den Wortlaut fest). Hier ändern, nicht an den Stellen:
 * Die Regeln stehen kurz beim Beitritt (Willkommen nach dem ersten Anmelden, Team beigetreten)
 * und vollständig in der Hilfe, die Vision und die Mission auf der Über-Seite.
 * Es gibt keinen Bestätigungsklick: Die Regeln stehen nur da.
 */

/** Die Vision, eine Zeile: der gesetzte Slogan mit Ergänzung. */
export const VISION = 'Nie wieder sprachlos: gute Argumente, immer und überall.';

/** Die Mission, ein Satz. */
export const MISSION =
  'Gemeinsam sammeln, prüfen und teilen wir gute Argumente von Menschen für Menschen, ' +
  'damit aus vielen einzelnen Stimmen eine starke wird und alle selbstbewusst mitreden können.';

/** Überschrift über den Regeln, beim Beitritt und in der Hilfe gleich. */
export const MITEINANDER_TITEL = 'So gehen wir miteinander um';

export interface Verhaltensregel {
  /** Anker fürs Auge, für Screenreader ausgeblendet. */
  emoji: string;
  text: string;
}

/** Die vier Verhaltensregeln, wörtlich und in fester Reihenfolge. */
export const VERHALTENSREGELN: readonly Verhaltensregel[] = [
  { emoji: 'antwort', text: 'Wir antworten auf Aussagen, nie auf Personen oder Gruppen.' },
  { emoji: '🤝', text: 'Kritik an Beiträgen: freundlich, konkret, mit Vorschlag.' },
  { emoji: 'finden', text: 'Nichts Erfundenes, Zahlen nur mit Quelle.' },
  { emoji: '✋', text: 'Wer andere herabsetzt oder stört, wird angesprochen und beim zweiten Mal entfernt.' },
];
