/**
 * Die Texte der Rückmeldung „Gepostet?“ im Erfolgskasten nach dem Kopieren (#643), an einer Stelle.
 * Der Dank nennt eine echte Zahl: verschiedene Personen dieser Kalenderwoche, wie der
 * Server sie gezählt hat (CODING_STANDARDS.md „Visible numbers are real“).
 */
/**
 * Die Frage im Erfolgskasten nach dem Kopieren. Sie steht ohne Frist da, bis die Person
 * den Kasten schließt oder eine andere Karte kopiert: Posten dauert länger als eine
 * Snackbar (Review Spielgefühl 25.11., WCAG 2.2.1).
 *
 * Ohne das Fachwort „Konter“ (Sebastian 01.12.: „zählt dein Konter mit“ verstand niemand)
 * und nur, was die Meldung wirklich tut: Der Server zählt die Person einmal je Woche zu den
 * Menschen, die öffentlich widersprechen (api/v1/usage.py, gepostet_melden); eine eigene
 * Zählung zum Nachsehen gibt es nicht. Jura-Vorprüfung 01.12. (keine Rechtsberatung): ok.
 */
export const GEPOSTET_FRAGE = 'Gepostet? Sag kurz Bescheid – wir zählen, wie viele Menschen diese Woche öffentlich widersprechen.';
/**
 * Dieselbe Frage ohne Konto (Gamification-Check 26.11., Befund 21): Meldungen ohne Konto
 * zählen nicht zu „Öffentlich gekontert“, deshalb ohne „zählt mit“.
 */
export const GEPOSTET_FRAGE_OHNE_KONTO = 'Gepostet? Kurz antippen, wenn ja.';
export const JA_GEPOSTET = 'Ja, gepostet';
/**
 * Statt der Frage, wenn die Person nach dem Kopieren zurückkommt (Rückkehr-Moment,
 * Entscheidung 25.11.): einmal je Kopieren, Gewinn statt Druck. Nicht „fürs gemeinsame
 * Ziel“: Das Gemeinschaftsziel gibt es nur mit laufender Saison, Schalter `saison_ziel`
 * und erreichter Schwelle; die Meldung zählt aber immer zu „Öffentlich gekontert“.
 * Wortlaut des zweiten Satzes exakt nach Jura-Vorprüfung 01.12. (Prüfwert bis Wochenende,
 * Teamsumme nur mit Team-Einwilligung; „nicht speichern“ deckt die Datenschutzerklärung).
 */
export const GEPOSTET_RUECKKEHR =
  'Gepostet? Kurz antippen – dann zählst du diese Woche zu den Menschen, die öffentlich widersprechen. Deinen Namen und dein Konto speichern wir dabei nicht.';
/**
 * Dasselbe ohne Konto (#799): Meldungen ohne Konto sind keine Menschen und zählen weder
 * zu „Öffentlich gekontert“ noch fürs Gemeinschaftsziel, deshalb ohne „zählt mit“; gezählt
 * wird nur die Zahl der Meldungen je Woche.
 */
export const GEPOSTET_RUECKKEHR_OHNE_KONTO = 'Gepostet? Kurz antippen – so sehen wir, wie oft Antworten öffentlich ankommen.';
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
 * Der nächste Schritt unter dem Dank (UX-Review 26.11.2026, Befund 5): Nach dem Kontern
 * endete der Weg sonst. Ein einziger Vorschlag, mit und ohne Konto, ohne Druck.
 */
export const GEPOSTET_WEITER = 'Noch eine Aussage, die dich sprachlos macht?';
/** Der Link dazu: auf die Startseite, Fokus ins Suchfeld. */
export const GEPOSTET_WEITER_LINK = 'Antwort suchen';

/**
 * Ohne Konto darunter ein leiser Weg ins Konto (Rundgang 2, V13, Entscheidung Sebastian
 * 28.11.2026): nur für die, die den Link schon haben, etwa vom Stand. Keine Aufforderung,
 * sich anzumelden (#799), und keine Warteliste: Es gibt keine.
 */
export const GEPOSTET_EINLADUNG = 'Schon einen Einladungslink? Mit Konto schreibst du selbst Antworten.';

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
