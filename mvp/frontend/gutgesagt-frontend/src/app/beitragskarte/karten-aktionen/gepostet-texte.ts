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
/** Nach dem Melden steht das mit Haken als Text an der Stelle des Knopfs (Sebastian 15.12.2026). */
export const GEPOSTET_GEMELDET = 'Gepostet';
/** Melden nicht angekommen: Der Knopf steht wieder bereit (Review 25.11.). */
export const GEPOSTET_NICHT_GEZAEHLT = 'Danke! Zählen hat gerade nicht geklappt. Versuch es gleich noch einmal.';
/** Damit beginnt jeder Dank nach „Ja, gepostet“, mit und ohne Konto (Sebastian 15.12.2026). */
export const GEPOSTET_DANK = 'Danke, dass du das postest.';
/**
 * Der Dank ohne Konto (#799): ohne Zahl, denn gezählt werden dort nur Meldungen, keine
 * Menschen; und ohne Aufforderung, sich anzumelden.
 */
export const GEPOSTET_OHNE_KONTO_DANK = GEPOSTET_DANK;

/**
 * Ohne Konto nach dem Dank der nächste Schritt: noch eine Antwort finden (Entscheidung Sebastian
 * 14.12.2026, „⭐ Sackgasse + Wirkung“, Reise-Review Lücke 1). Der Link führt auf die Startseite,
 * das Fragment setzt den Fokus ins Suchfeld (wie „Erste Antwort suchen“, ERSTER_SPRUCH).
 */
export const GEPOSTET_NOCH_EINE = 'Noch eine Aussage?';
export const GEPOSTET_NOCH_EINE_LINK = 'Antwort finden';

/**
 * Darunter, leiser, der Weg ins Konto mit seinem Gewinn (Pacing des Einstiegs 14.12.2026: erst
 * der Kick, dann die Einladung). Seit 14.12.2026 für alle ohne Konto, nicht mehr nur für die mit
 * Einladungslink: Ziel ist „Noch kein Konto?“ auf der Anmeldeseite. Dort stehen
 * „Ich habe einen Link oder QR-Code“ und „Ich hätte gern eine Einladung“ (Warteliste über
 * „Feedback“), klein darunter Ausprobieren (Schalter `probiermodus`) und Mitglied werden. Ohne Einladung oder Mitgliedschaft gibt es kein Konto, deshalb „So kommst du zu
 * einem Konto“ und kein „Konto anlegen“.
 * Ersetzt Rundgang 2, V13 (Entscheidung 28.11.2026: nur „Schon einen Einladungslink?“ mit Ziel
 * /einladung). Weiter keine Aufforderung, sich anzumelden (#799).
 */
export const GEPOSTET_EINLADUNG = 'Mit Konto schreibst du eigene Antworten und siehst, wie oft sie genutzt werden.';
export const GEPOSTET_EINLADUNG_LINK = 'So kommst du zu einem Konto';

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
    return `${GEPOSTET_DANK} Du bist diese Woche die erste Person, die meldet, dass sie öffentlich kontert.`;
  }
  return `${GEPOSTET_DANK} Diese Woche haben ${personen} Menschen gemeldet, dass sie öffentlich gekontert haben. Du bist dabei.`;
}
