/**
 * Die Weg-Zeile der einfachen Startseite (Schalter `start_einfach`, Startseiten-Check
 * 13.12.2026, GLOSSARY.md „Weg-Zeile“) ohne Angular: vier Stationen, ihr Stand und welche
 * Karte das eine Ziel der Seite ist. Geprüft in weg.spec.ts.
 */

export type Station = 'finden' | 'kopieren' | 'ueben' | 'beitragen';

/** Feste Reihenfolge. */
export const STATIONEN: readonly Station[] = ['finden', 'kopieren', 'ueben', 'beitragen'];

/** Was schon geschafft ist, aus vorhandenen Vermerken und Daten. */
export interface WegDaten {
  /** In diesem App-Start einmal selbst gesucht und Treffer gesehen (Entscheidung Maintainer 15.12.2026). */
  gefunden: boolean;
  /** Eine Antwort kopiert oder geteilt (in diesem App-Start oder mit Konto „Zuletzt genutzt“). */
  kopiert: boolean;
  /** Ein Häppchen zu Ende geübt (Spickzettel im Browser, letzte acht Wochen). */
  geuebt: boolean;
  /** Mit Konto: mindestens ein eigener Beitrag. */
  beigetragen: boolean;
  /** Mit „×“ geschlossen (Vermerk erst beim Klick, Jura 13.12.2026). */
  ausgeblendet: boolean;
}

export interface WegStand {
  /** Geschaffte Stationen: 0 bis 4. */
  geschafft: number;
  /** Je Station, ob sie geschafft ist, in der Reihenfolge von STATIONEN. */
  fertig: readonly boolean[];
  /** Die erste offene Station; null, wenn alle geschafft sind. */
  naechste: Station | null;
  /** Ob die Zeile steht: nicht fertig und nicht mit „×“ geschlossen. */
  sichtbar: boolean;
}

export function wegStand(d: WegDaten): WegStand {
  // Wer schon kopiert, geübt oder beigetragen hat, hat auch gefunden: Offen ist „Finden“ nur bei Neuen
  const fertig = [d.gefunden || d.kopiert || d.geuebt || d.beigetragen, d.kopiert, d.geuebt, d.beigetragen];
  const offen = fertig.indexOf(false);
  const naechste = offen < 0 ? null : STATIONEN[offen];
  const geschafft = fertig.filter(Boolean).length;
  return { geschafft, fertig, naechste, sichtbar: naechste !== null && !d.ausgeblendet };
}

/** Die Karte, die den einen gefüllten Knopf mit Ring bekommt. */
export type Ziel = 'aktion' | 'deins' | 'suche' | 'ueben' | 'beitragen' | 'neues';

/**
 * Das eine Ziel der Seite: am Aktionstag die Aussage des Tages (Entscheidung Maintainer 15.12.2026),
 * sonst Eigenes (Rang 3 der Bühne), dann die nächste Station des Wegs (Rang 4; „Finden“ und
 * „Kopieren“ gehen über die Suche), dann „Seit deinem letzten Besuch“, sonst die Suche. Ohne
 * Häppchen gibt es keine Karte „Üben“: Dann gilt die Station danach. Wer gerade erst geübt hat,
 * wird nicht gleich zum Schreiben geschickt: „Beitragen“ kommt erst beim nächsten Besuch, bis
 * dahin ist die Suche das Ziel.
 */
export function zielWaehlen(e: {
  aktion: boolean;
  deins: boolean;
  weg: WegStand;
  uebenDa: boolean;
  /** In diesem App-Start geübt (HaeppchenGeraet, nur Arbeitsspeicher). */
  geuebtJetzt: boolean;
  neues: boolean;
}): Ziel {
  if (e.aktion) {
    return 'aktion';
  }
  if (e.deins) {
    return 'deins';
  }
  if (e.weg.sichtbar) {
    if (e.weg.naechste === 'finden' || e.weg.naechste === 'kopieren') {
      return 'suche';
    }
    if (e.weg.naechste === 'ueben' && e.uebenDa) {
      return 'ueben';
    }
    // Ohne Häppchen zählt die Station danach, solange es noch keinen eigenen Beitrag gibt
    if (!e.weg.fertig[3]) {
      return e.geuebtJetzt ? 'suche' : 'beitragen';
    }
  }
  return e.neues ? 'neues' : 'suche';
}

/**
 * Die Station, deren Knopf das Ziel der Seite ist und auf der Bühne als Station spricht (die
 * Weg-Zeile selbst hebt seit 14.12.2026 keine Station hervor). Ohne Häppchen dieser Woche ist
 * das Ziel „Beitragen“, obwohl „Üben“ noch offen ist. Ist das Ziel nicht die nächste Station
 * (Aktionstag, Eigenes, Neues, Suche nach dem Weg), gibt es keine.
 */
export function ringStation(ziel: Ziel | null, weg: WegStand): Station | null {
  if (ziel === 'suche') {
    return weg.naechste === 'finden' || weg.naechste === 'kopieren' ? weg.naechste : null;
  }
  return ziel === 'ueben' || ziel === 'beitragen' ? ziel : null;
}
