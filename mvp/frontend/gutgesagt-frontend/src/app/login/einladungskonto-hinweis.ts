/**
 * Hinweise für Eingeladene auf `/login` (16.12.2026): Wer ein Konto aus einer Einladung hat und
 * „Mit Netzbegrünung anmelden“ nimmt, landet bei der Netzbegrünung und findet dort keinen Weg
 * zurück. Darum ein Satz zwischen den beiden Knöpfen, der vorher führt, und eine Meldung, wenn die
 * Anmeldung über den Realm abgebrochen zurückkommt (BFF: `/login?anmeldung=abgebrochen`,
 * `AuthController.AnmeldungAbgebrochenZiel`). Nur hier ändern.
 */
export const EINLADUNGSKONTO_HINWEIS = {
  /** Zwischen „Mit Netzbegrünung anmelden“ und „Mit Einladungskonto anmelden“. */
  vorher: 'Per Einladung dabei? Dann nimm „Mit Einladungskonto anmelden“.',
  /** Nach der Rückkehr mit Fehler, über den Anmeldewegen. */
  abgebrochenTitel: 'Anmeldung abgebrochen',
  abgebrochenSatz: 'Per Einladung dabei? Dann nimm „Mit Einladungskonto anmelden“. Sonst versuch es einfach noch mal.',
} as const;

/** Query-Parameter, mit dem der BFF nach einer abgebrochenen Anmeldung auf `/login` zurückschickt. */
export const ANMELDUNG_PARAMETER = 'anmeldung';
export const ANMELDUNG_ABGEBROCHEN = 'abgebrochen';
