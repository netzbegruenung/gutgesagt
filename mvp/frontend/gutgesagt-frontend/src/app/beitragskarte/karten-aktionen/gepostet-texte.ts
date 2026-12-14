/**
 * Die Texte der Rückmeldung „Gepostet?“ im Erfolgskasten nach dem Kopieren (#643), an einer Stelle.
 * Der Dank nennt eine echte Zahl: verschiedene Personen dieser Kalenderwoche, wie der
 * Server sie gezählt hat (CODING_STANDARDS.md „Visible numbers are real“).
 */
/**
 * Die Frage im Erfolgskasten nach dem Kopieren, nur dieses eine Wort (Maintainer 14.12.2026,
 * Befund M5). Sie steht ohne Frist da, bis die Person den Kasten schließt oder eine andere
 * Karte kopiert: Posten dauert länger als eine Snackbar (Review Spielgefühl 25.11., WCAG
 * 2.2.1). Was das Melden zählt, sagt der Dank danach (mit Konto mit echter Zahl).
 */
export const GEPOSTET_FRAGE = 'Gepostet?';
export const JA_GEPOSTET = 'Ja, gepostet';
/** Der Knopf nach dem Tippen: Er bleibt stehen (Fokus), tut aber nichts mehr. */
export const GEPOSTET_GEMELDET = 'Gepostet';
/** Melden nicht angekommen: Der Knopf steht wieder bereit (Review 25.11.). */
export const GEPOSTET_NICHT_GEZAEHLT = 'Danke! Zählen hat gerade nicht geklappt. Versuch es gleich noch einmal.';
/**
 * Der Dank ohne Konto (#799): ohne Zahl, denn gezählt werden dort nur Meldungen, keine
 * Menschen; und ohne Aufforderung, sich anzumelden.
 */
export const GEPOSTET_OHNE_KONTO_DANK = 'Danke! Schön, dass du öffentlich konterst.';

/**
 * Ohne Konto darunter ein leiser Weg ins Konto (Rundgang 2, V13, Entscheidung Sebastian
 * 28.11.2026): nur für die, die den Link schon haben, etwa vom Stand. Keine Aufforderung,
 * sich anzumelden (#799), und keine Warteliste: Es gibt keine. Seit 14.12.2026 mit dem Gewinn
 * (Pacing des Einstiegs: erst der Kick, dann die Einladung): selbst schreiben und die Wirkung sehen
 * (Wirkung, „Seit deinem letzten Besuch“).
 */
export const GEPOSTET_EINLADUNG =
  'Schon einen Einladungslink? Mit Konto schreibst du eigene Antworten und siehst, wie oft sie genutzt werden.';

/**
 * Nach dem Dank, nur mit Schalter `team_stand` (R26 Idee 1, ux-offen „Kein Bezug zum eigenen
 * Team“): ob die Meldung diese Woche auch fürs eigene Team zählt. ``teams``: wie viele eigene
 * Teams sie zählen (aktuelle Saison, Einwilligung deckt die Summe, ab 5 Mitgliedern). Ohne
 * Teamnamen und ohne Zahl; der Server zählt je Person, Team und Woche einmal.
 */
export function gepostetTeamSatz(teams: number): string | null {
  if (teams <= 0) {
    return null;
  }
  return `Dein „Ja, gepostet“ zählt diese Woche auch für ${teams === 1 ? 'dein Team' : 'deine Teams'}.`;
}

/**
 * Der Dank nach „Ja, gepostet“; ``personen`` schließt die Person selbst ein. Die Zahl
 * ist eine Selbstauskunft, deshalb „gemeldet“.
 */
export function gepostetDank(personen: number | null): string {
  if (personen === null) {
    return GEPOSTET_NICHT_GEZAEHLT;
  }
  if (personen <= 1) {
    return 'Danke! Du bist diese Woche die erste Person, die meldet, dass sie öffentlich kontert.';
  }
  return `Danke! Diese Woche haben ${personen} Menschen gemeldet, dass sie öffentlich gekontert haben. Du bist dabei.`;
}
