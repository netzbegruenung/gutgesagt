import { Injectable } from '@angular/core';

/** So lange steht die Statuszeile, wenn niemand vorher tippt (UX Fangkorb-Stufen, V2). */
export const DESTILLIER_MOMENT_MS = 6000;

/**
 * So lange nach „Nächster Einwurf“ darf der nächste Einwurf den Moment noch abholen. Der
 * Sprung laeuft ueber /destillieren?nach=… und dauert zwei Navigationen; was danach noch
 * liegt, ist alt und gehoert zu keinem Wechsel mehr.
 */
export const DESTILLIER_MOMENT_FRIST_MS = 10000;

/**
 * Der Destillier-Moment (Entscheidung 28.11.2026, V2): Nach „Nächster Einwurf“ mit einem
 * Satz sagt eine Statuszeile ueber dem naechsten Einwurf, dass der vorige jetzt eine
 * Stufe weiter ist. Der Satz muss die Navigation ueberstehen (die Ansicht wird zwischen
 * /destillieren und /destillieren/:id neu erzeugt), deshalb haelt ihn dieser Dienst.
 *
 * Nur im Arbeitsspeicher, einmal abholbar, mit kurzer Frist: kein Browser-Speicher, kein
 * Server, keine neue Verarbeitung.
 */
@Injectable({ providedIn: 'root' })
export class DestillierMomentService {
  private gemerkt: { satz: string; seit: number } | null = null;

  /** Merkt den eben gespeicherten Satz fuer den naechsten Einwurf. */
  merken(satz: string, jetzt: number = Date.now()): void {
    const text = satz.trim();
    this.gemerkt = text ? { satz: text, seit: jetzt } : null;
  }

  /** Der gemerkte Satz, einmal; danach und nach der Frist null. */
  abholen(jetzt: number = Date.now()): string | null {
    const gemerkt = this.gemerkt;
    this.gemerkt = null;
    if (!gemerkt || jetzt - gemerkt.seit > DESTILLIER_MOMENT_FRIST_MS) {
      return null;
    }
    return gemerkt.satz;
  }

  /** Verwirft den Moment, etwa wenn kein naechster Einwurf kommt. */
  verwerfen(): void {
    this.gemerkt = null;
  }
}
