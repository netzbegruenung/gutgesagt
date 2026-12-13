/**
 * Die Weg-Zeile der einfachen Startseite (Schalter `start_einfach`, Startseiten-Check
 * 13.12.2026, GLOSSARY.md „Weg-Zeile“) ohne Angular: vier Stationen, ihr Stand und welche
 * Karte das eine Ziel der Seite ist. Geprüft in weg.spec.ts.
 */

export type Station = 'finden' | 'kopieren' | 'ueben' | 'beitragen';

/** Feste Reihenfolge; „Finden“ ist geschenkt (Vorsprung, endowed progress). */
export const STATIONEN: readonly Station[] = ['finden', 'kopieren', 'ueben', 'beitragen'];

/**
 * Nach so vielen Besuchen bleibt die Weg-Zeile weg, auch wenn der Weg nicht fertig ist
 * (UX-Review 12.12.2026, Muss 2): Wer nur sucht und kopiert, bekommt sie nicht auf Dauer.
 */
export const WEG_BESUCHE_MAX = 7;

/** Was schon geschafft ist, aus vorhandenen Vermerken und Daten. */
export interface WegDaten {
  /** Eine Antwort kopiert oder geteilt (Vermerk im Browser oder „Zuletzt genutzt“). */
  kopiert: boolean;
  /** Ein Häppchen zu Ende geübt (Spickzettel im Browser, letzte acht Wochen). */
  geuebt: boolean;
  /** Mit Konto: mindestens ein eigener Beitrag. */
  beigetragen: boolean;
  /** Besuche der Startseite mit der Weg-Zeile, gezählt im Browser. */
  besuche: number;
}

export interface WegStand {
  /** Geschaffte Stationen, mit dem geschenkten „Finden“: 1 bis 4. */
  geschafft: number;
  /** Je Station, ob sie geschafft ist, in der Reihenfolge von STATIONEN. */
  fertig: readonly boolean[];
  /** Die erste offene Station; null, wenn alle geschafft sind. */
  naechste: Station | null;
  /** Ob die Zeile steht: nicht fertig und nicht nach WEG_BESUCHE_MAX Besuchen. */
  sichtbar: boolean;
}

export function wegStand(d: WegDaten): WegStand {
  const fertig = [true, d.kopiert, d.geuebt, d.beigetragen];
  const offen = fertig.indexOf(false);
  const naechste = offen < 0 ? null : STATIONEN[offen];
  const geschafft = fertig.filter(Boolean).length;
  return { geschafft, fertig, naechste, sichtbar: naechste !== null && d.besuche <= WEG_BESUCHE_MAX };
}

/** Die Karte, die den einen gefüllten Knopf mit Ring bekommt. */
export type Ziel = 'deins' | 'suche' | 'ueben' | 'beitragen' | 'neues';

/**
 * Das eine Ziel der Seite: Eigenes geht vor (Rang 3 der Bühne), dann die nächste Station
 * des Wegs (Rang 4; „Kopieren“ geht über die Suche), dann „Seit deinem letzten Besuch“,
 * sonst die Suche. Ohne Häppchen gibt es keine Karte „Üben“: Dann gilt die Station danach.
 */
export function zielWaehlen(e: {
  deins: boolean;
  weg: WegStand;
  uebenDa: boolean;
  neues: boolean;
}): Ziel {
  if (e.deins) {
    return 'deins';
  }
  if (e.weg.sichtbar) {
    if (e.weg.naechste === 'kopieren') {
      return 'suche';
    }
    if (e.weg.naechste === 'ueben' && e.uebenDa) {
      return 'ueben';
    }
    // Ohne Häppchen zählt die Station danach, solange es noch keinen eigenen Beitrag gibt
    if (!e.weg.fertig[3]) {
      return 'beitragen';
    }
  }
  return e.neues ? 'neues' : 'suche';
}
