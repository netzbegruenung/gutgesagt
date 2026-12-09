import { Probe } from './probe-speicher';

/**
 * Die sichtbaren Wortlaute des Probiermodus an einer Stelle, damit Jura sie im Diff prüfen kann
 * (Akte 09.12.2026). Bedingung 4: beide Knöpfe gleich, keine Schuld- oder Verlustsprache,
 * kein zweites Nachfragen; „Anmelden und behalten“, weil niemand ohne Einladung ein Konto
 * anlegen kann.
 */
export const PROBE_TEXTE = {
  knopf: 'Ausprobieren',
  band: 'Probe – nur du siehst das',
  bandZusatz: 'bleibt nur in diesem Tab, bis du ihn schließt',
  fertig: 'Fertig',
  anmelden: 'Anmelden und behalten',
  verwerfen: 'Verwerfen',
  ohneKonto: 'Noch kein Konto?',
  einladung: 'So bekommst du eine Einladung',
  geloescht: 'Probe gelöscht.',
  gegenlesenMitKonto: 'Gegenlesen mit Konto',
  soLiest: 'So liest Gut gesagt gegen',
  nurBeiMir: 'nur bei dir',
  beispiel: 'Beispiel',
  veroeffentlichen: 'Veröffentlichen',
  einwerfen: 'Einwerfen',
  nichtsVeroeffentlicht: 'Nichts veröffentlicht, Probe gelöscht.',
} as const;

/** Überschrift und Satz der Karte „noch nicht veröffentlicht“, je nach Proben. */
export function hinweisWortlaut(proben: readonly Probe[]): { titel: string; satz: string } {
  if (proben.length > 1) {
    return { titel: `${proben.length} Proben sind noch nicht veröffentlicht.`, satz: 'Mit Konto behältst du sie.' };
  }
  if (proben[0]?.art === 'einwurf') {
    return { titel: 'Dein Einwurf ist noch nicht im Fangkorb.', satz: 'Mit Konto behältst du ihn.' };
  }
  return { titel: 'Dein Kommentar ist noch nicht veröffentlicht.', satz: 'Mit Konto behältst du ihn.' };
}

/** Frage und Knopf je Entwurf nach dem Anmelden (Jura Bedingung 5). */
export function uebernahmeWortlaut(probe: Probe): { frage: string; tun: string } {
  return probe.art === 'einwurf'
    ? { frage: 'Diesen Einwurf jetzt in den Fangkorb?', tun: PROBE_TEXTE.einwerfen }
    : { frage: 'Diesen Entwurf jetzt veröffentlichen?', tun: PROBE_TEXTE.veroeffentlichen };
}

/** Wörter, die im Hinweis nicht vorkommen dürfen (Schuld- und Verlustsprache, Bedingung 4). */
export const VERBOTENE_HINWEIS_WOERTER = ['wirklich', 'verlieren', 'verloren', 'schade', 'sicher?', 'weg für immer'];
