/**
 * Das eine Ziel der Finden-Startseite (Schalter `start_einfach`) ohne Angular. Seit der Navigation
 * v1.9.0 ist der Start immer „Finden“: Üben und Mitschreiben haben eigene Orte in der unteren
 * Leiste. Üben zeigt sich auf dem Start nur noch als Zeile der Gruß-Blase, ein wartendes eigenes
 * Fundstück als die eigene Zeile (start-einfach.component.ts, deins.ts). Geprüft in weg.spec.ts.
 */

/** Die Karte, die den einen gefüllten Knopf mit Ring bekommt. */
export type Ziel = 'aktion' | 'heute' | 'suche';

/**
 * Das eine Ziel der Seite: am Aktionstag die Aussage des Tages (Entscheidung Maintainer
 * 15.12.2026), dann mit Konto und ohne eigene Zeile die Aussage des Tages („Heute im Netz“), sonst
 * die Suche. Eigenes ist seit dem 01.01.2027 eine Zeile und nie das Ziel (Startseite ruhiger,
 * 01.01.2027).
 */
export function zielWaehlen(e: {
  aktion: boolean;
  /** Mit Konto, ohne eigene Zeile und mit einer Aussage des Tages, zu der die Suche Antworten hat (oder es nicht weiß). */
  heute: boolean;
}): Ziel {
  if (e.aktion) {
    return 'aktion';
  }
  return e.heute ? 'heute' : 'suche';
}
