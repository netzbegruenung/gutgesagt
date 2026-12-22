/**
 * Hinweise für Eingeladene auf `/login` (16.12.2026): Wer ein Konto aus einer Einladung hat und
 * „Mit Netzbegrünung anmelden“ nimmt, landet bei der Netzbegrünung und findet dort keinen Weg
 * zurück. Darum steht „Mit E-Mail und Passwort anmelden“ zuerst und groß (22.12.2026), und eine Meldung kommt, wenn die
 * Anmeldung über den Realm abgebrochen zurückkommt (BFF: `/login?anmeldung=abgebrochen`,
 * `AuthController.AnmeldungAbgebrochenZiel`). Scheitert sie aus einem anderen Grund, schickt der
 * BFF `?anmeldung=fehler` (`AuthController.AnmeldungFehlerZiel`), mit eigenem kurzem Text. Nur hier ändern.
 */
export const EINLADUNGSKONTO_HINWEIS = {
  /** Der große Knopf zur Anmeldeseite des Realms. */
  knopf: 'Mit E-Mail und Passwort anmelden',
  /** Nach der Rückkehr mit Fehler, über den Anmeldewegen. */
  abgebrochenTitel: 'Anmeldung abgebrochen',
  abgebrochenSatz: 'Per Einladung dabei? Dann nimm „Mit E-Mail und Passwort anmelden“. Sonst versuch es einfach noch mal.',
  /** Nach der Rückkehr mit einem anderen Fehler (nicht Abbruch). */
  fehlerTitel: 'Anmeldung hat nicht geklappt',
  fehlerSatz: 'Da ist beim Anmelden etwas schiefgegangen. Versuch es bitte gleich noch mal.',
} as const;

/** Query-Parameter, mit dem der BFF nach einer abgebrochenen Anmeldung auf `/login` zurückschickt. */
export const ANMELDUNG_PARAMETER = 'anmeldung';
export const ANMELDUNG_ABGEBROCHEN = 'abgebrochen';
export const ANMELDUNG_FEHLER = 'fehler';
