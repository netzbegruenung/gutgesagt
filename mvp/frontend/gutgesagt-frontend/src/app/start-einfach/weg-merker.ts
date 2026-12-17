/**
 * Ausblende-Vermerk des Wegweisers (bis 17.12.2026 Weg-Zeile) im Browser (Schalter `start_einfach`, Jura 13.12.2026): nur, dass die
 * Zeile mit „×“ geschlossen wurde, unter dem festen Schlüssel „gutgesagt-weg-ausgeblendet“,
 * geschrieben erst beim Klick (Muster des Home-Hinweises, § 25 Abs. 2 Nr. 2 TDDDG). Keine
 * Kennung, kein Zeitpunkt, nichts geht an den Server. Den Stand der Stationen speichert die
 * Zeile nicht: „Kopiert“ gilt in diesem App-Start oder mit Konto aus „Zuletzt genutzt“.
 */
import { gesehen, merken } from '../rundgang/rundgang-merker';

export const WEG_AUSGEBLENDET_SCHLUESSEL = 'gutgesagt-weg-ausgeblendet';

/** Ob die Zeile auf diesem Gerät geschlossen wurde; ohne Speicher nein. */
export function wegAusgeblendet(): boolean {
  return gesehen(WEG_AUSGEBLENDET_SCHLUESSEL);
}

/** Nach dem Klick auf „×“; ohne Speicher gilt es bis zum Neuladen. */
export function wegAusblendenMerken(): void {
  merken(WEG_AUSGEBLENDET_SCHLUESSEL);
}
