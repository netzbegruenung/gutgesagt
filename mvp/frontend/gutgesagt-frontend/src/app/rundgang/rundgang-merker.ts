/**
 * Was sich der Browser für Willkommen und Rundgang merkt (#389): nur, dass ein Angebot
 * schon beantwortet wurde (Rundgang gestartet oder ausgeblendet, #587). Kein
 * Server-Eintrag, keine Zählung, nichts über die Person. Fehlt der Speicher (privates
 * Fenster, gesperrt), merkt sich nur der laufende Besuch die Antwort: Beim nächsten
 * Besuch erscheint das Angebot wieder.
 */
export const WILLKOMMEN_SCHLUESSEL = 'gutgesagt-willkommen-gesehen';
/** Beitragen ging schon einmal auf oder „Selbst beitragen“ lief schon (bis 15.12.2026: das Band dort beantwortet). */
export const MITMACHEN_SCHLUESSEL = 'gutgesagt-mitmachen-angeboten';
/**
 * Bis zur Einführung A+ (12.12.2026) starteten diese Rundgänge beim ersten Öffnen ihres Bereichs
 * von selbst; der Vermerk sagte, dass er schon kam. Seitdem schreibt die App sie nicht mehr; die
 * Namen bleiben, weil ältere Browser sie noch tragen und die E2E-Vorbereitung sie setzt.
 */
export const FANGKORB_RUNDGANG_SCHLUESSEL = 'gutgesagt-rundgang-fangkorb-gesehen';
export const FORTSCHRITT_RUNDGANG_SCHLUESSEL = 'gutgesagt-rundgang-fortschritt-gesehen';
export const MODERATION_RUNDGANG_SCHLUESSEL = 'gutgesagt-rundgang-moderation-gesehen';
/**
 * Hinweis „Gut gesagt als App“ auf iPhone und iPad ausgeblendet. Nur dort im Browser
 * geschrieben und nur bei HOME_HINWEIS_MERKER (§ 25 TDDDG).
 */
export const HOME_HINWEIS_SCHLUESSEL = 'gutgesagt-home-hinweis-ausgeblendet';
/**
 * Die Erklärung zum Neu-Punkt am Plus („Neu: so geht Beitragen“) kam am Handy schon einmal
 * von selbst. Wie die Vermerke oben ohne Angaben über die Person (Jura 08.12., #947).
 */
export const NEU_HINWEIS_SCHLUESSEL = 'gutgesagt-neu-hinweis-gesehen';

export function gesehen(schluessel: string): boolean {
  try {
    return localStorage.getItem(schluessel) === '1';
  } catch {
    return false;
  }
}

export function merken(schluessel: string): void {
  try {
    localStorage.setItem(schluessel, '1');
  } catch {
    // Ohne Speicher kommt das Angebot beim nächsten Besuch wieder; mehr passiert nicht.
  }
}
