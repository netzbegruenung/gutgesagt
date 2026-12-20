/**
 * Das eine Ziel der Finden-Startseite (Schalter `start_einfach`) ohne Angular. Seit der Navigation
 * v1.9.0 ist der Start immer „Finden“: Üben und Mitschreiben haben eigene Orte in der unteren
 * Leiste. Üben zeigt sich nur noch als Knopf der Gruß-Blase (start-einfach.component.ts), das
 * Fundstück wartet unter „Mitschreiben“. Geprüft in weg.spec.ts.
 */

/** Die Karte, die den einen gefüllten Knopf mit Ring bekommt. */
export type Ziel = 'aktion' | 'deins' | 'heute' | 'neues' | 'suche';

/**
 * Das eine Ziel der Seite: am Aktionstag die Aussage des Tages (Entscheidung Maintainer
 * 15.12.2026), sonst Eigenes („Deins“), dann mit Konto die Aussage des Tages („Heute im Netz“),
 * ohne Konto die Suche (das Ziel des ersten Besuchs bleibt). Fehlt das, „Seit deinem letzten
 * Besuch“, sonst die Suche: Es gibt nie eine leere Karte.
 */
export function zielWaehlen(e: {
  aktion: boolean;
  deins: boolean;
  /** Mit Konto und einer Aussage des Tages, zu der die Suche Antworten hat (oder es nicht weiß). */
  heute: boolean;
  neues: boolean;
}): Ziel {
  if (e.aktion) {
    return 'aktion';
  }
  if (e.deins) {
    return 'deins';
  }
  if (e.heute) {
    return 'heute';
  }
  return e.neues ? 'neues' : 'suche';
}
