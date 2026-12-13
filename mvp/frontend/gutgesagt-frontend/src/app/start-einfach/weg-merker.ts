/**
 * Vermerk der Weg-Zeile im Browser (Schalter `start_einfach`, wartet auf Jura): unter dem
 * festen Schlüssel „gutgesagt-weg“ nur, ob schon einmal eine Antwort kopiert oder geteilt
 * wurde, und wie oft die einfache Startseite geöffnet wurde (gedeckelt). Keine Kennung,
 * kein Prüfwert, kein Inhalt, kein Zeitpunkt; nichts davon geht an den Server. Geschrieben
 * wird nur, solange der Schalter wirkt (WegService); ohne Speicher (privates Fenster) steht
 * die Weg-Zeile auf dem Stand dieses Besuchs. Diese Datei ohne Angular.
 */
import { WEG_BESUCHE_MAX } from './weg';

export const WEG_SCHLUESSEL = 'gutgesagt-weg';

/** Höher zählt der Vermerk nicht: Ab hier steht die Weg-Zeile nicht mehr (Datensparsamkeit). */
export const BESUCHE_DECKEL = WEG_BESUCHE_MAX + 1;

export interface WegVermerk {
  kopiert: boolean;
  besuche: number;
}

const LEER: WegVermerk = { kopiert: false, besuche: 0 };

/** Der Vermerk; ohne Speicher oder bei unlesbarem Inhalt ein leerer. */
export function wegVermerkLesen(): WegVermerk {
  try {
    const roh = JSON.parse(localStorage.getItem(WEG_SCHLUESSEL) ?? 'null');
    if (!roh || typeof roh !== 'object') {
      return { ...LEER };
    }
    const besuche = Number.isInteger(roh.besuche) ? Math.min(Math.max(roh.besuche, 0), BESUCHE_DECKEL) : 0;
    return { kopiert: roh.kopiert === true, besuche };
  } catch {
    return { ...LEER };
  }
}

/** Schreibt den Vermerk; ohne Speicher passiert nichts. */
export function wegVermerkSchreiben(vermerk: WegVermerk): void {
  try {
    localStorage.setItem(
      WEG_SCHLUESSEL,
      JSON.stringify({ kopiert: vermerk.kopiert, besuche: Math.min(vermerk.besuche, BESUCHE_DECKEL) }),
    );
  } catch {
    // Ohne Speicher bleibt es beim Stand dieses Besuchs.
  }
}

/** Entfernt den Vermerk, sobald der Schalter sicher aus ist (WegService.aufraeumen); ohne Speicher passiert nichts. */
export function wegVermerkEntfernen(): void {
  try {
    localStorage.removeItem(WEG_SCHLUESSEL);
  } catch {
    // nichts zu tun
  }
}
