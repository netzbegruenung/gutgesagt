import { ROUTES } from '../shared/constants/app.constants';
import { SUCHFELD_FOKUS_FRAGMENT } from '../naechster-schritt/naechster-schritt';

/**
 * Der erste leichte Schritt nach dem Beitreten (UX-Review 25.11.2026, Vorschlag 5): nicht
 * schreiben, sondern eine Antwort auf das suchen, was einen zuletzt sprachlos gemacht hat. Gleich nach dem
 * Teamergebnis auf /einladung und auf der Begrüßung nach einer Einladung ohne Team
 * (/willkommen). Kein Rechtstext: Er steht nach Beitritt und Konto, nicht vor einer Frage.
 */
export const ERSTER_SPRUCH = {
  satz: 'Was hat dich zuletzt sprachlos gemacht? Tipp es ein: Oft findest du in Sekunden eine Antwort zum Kopieren.',
  /**
   * Nach dem Teambeitritt: neutral, denn viele treten mit einem Konto bei, mit dem sie schon
   * gesucht haben (Teamlink an Bestehende, „Du bist schon dabei“).
   */
  knopf: 'Antwort suchen',
  /**
   * Auf /willkommen: Dort steht, wer gerade ein Konto aus einer Einladung angelegt hat oder, mit
   * dem Schalter nach_und_nach, zum ersten Mal eingewilligt hat (dessen Konto kann älter sein).
   */
  knopfNeuesKonto: 'Erste Antwort suchen',
  /** Die Startseite; das Fragment setzt dort den Fokus ins Suchfeld (search-view). */
  ziel: ROUTES.SEARCH,
  fragment: SUCHFELD_FOKUS_FRAGMENT,
} as const;
