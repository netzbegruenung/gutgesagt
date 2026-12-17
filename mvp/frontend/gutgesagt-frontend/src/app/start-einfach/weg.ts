/**
 * Das eine Ziel der einfachen Startseite (Schalter `start_einfach`) ohne Angular. Seit dem
 * Wegweiser (Entwurf 17.12.2026, GLOSSARY.md „Wegweiser“, „Richtung“) folgt es der gewählten
 * Richtung; die vier Stationen der früheren Weg-Zeile gibt es nicht mehr. Geprüft in weg.spec.ts.
 */
import type { Richtung } from '../wegweiser/richtung';

/** Die Karte, die den einen gefüllten Knopf mit Ring bekommt. */
export type Ziel = 'aktion' | 'deins' | 'heute' | 'ueben' | 'fundstueck' | 'neues' | 'suche';

/**
 * Das eine Ziel der Seite: am Aktionstag die Aussage des Tages (Entscheidung Maintainer
 * 15.12.2026), sonst Eigenes („Deins“), dann das Ziel der Richtung:
 * - Finden: mit Konto die Aussage des Tages („Heute im Netz“, Finden 2 des Entwurfs), ohne Konto
 *   die Suche (das Ziel des ersten Besuchs bleibt);
 * - Üben: das Häppchen dieser Woche, solange es nicht geschafft ist;
 * - Mitschreiben: das nächste Fundstück aus dem Stapel (nur mit Konto).
 * Fehlt das Ziel der Richtung, „Seit deinem letzten Besuch“, sonst die Suche: Es gibt nie eine
 * leere Karte.
 */
export function zielWaehlen(e: {
  aktion: boolean;
  deins: boolean;
  richtung: Richtung;
  /** Mit Konto und einer Aussage des Tages, zu der die Suche Antworten hat (oder es nicht weiß). */
  heute: boolean;
  /** Ein Häppchen dieser Woche, das noch nicht geschafft ist. */
  uebenDa: boolean;
  /** Ein Fundstück wartet im Stapel. */
  fundstueckDa: boolean;
  neues: boolean;
}): Ziel {
  if (e.aktion) {
    return 'aktion';
  }
  if (e.deins) {
    return 'deins';
  }
  if (e.richtung === 'finden' && e.heute) {
    return 'heute';
  }
  if (e.richtung === 'ueben' && e.uebenDa) {
    return 'ueben';
  }
  if (e.richtung === 'mitschreiben' && e.fundstueckDa) {
    return 'fundstueck';
  }
  return e.neues ? 'neues' : 'suche';
}
