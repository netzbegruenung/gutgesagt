import { Injectable, inject, signal } from '@angular/core';

import { FunktionenService } from '../services/funktionen.service';
import { WEG_MERKER } from '../shared/geraetespeicher-schalter';
import { BESUCHE_DECKEL, WegVermerk, wegVermerkEntfernen, wegVermerkLesen, wegVermerkSchreiben } from './weg-merker';

/** Name des Schalters der einfachen Startseite (Admin-Seite, /api/v1/funktionen). */
export const START_EINFACH = 'start_einfach';

/**
 * Der Vermerk der Weg-Zeile (weg-merker.ts) als Dienst: Die Karten melden das Kopieren, die
 * einfache Startseite zählt ihre Besuche und liest den Stand. Gelesen und geschrieben wird nur,
 * solange der Schalter `start_einfach` wirkt und der Not-Aus WEG_MERKER an ist; sonst bleibt
 * alles im Arbeitsspeicher dieses App-Starts.
 */
@Injectable({ providedIn: 'root' })
export class WegService {
  private readonly funktionen = inject(FunktionenService);
  private readonly merker = inject(WEG_MERKER);

  private readonly _vermerk = signal<WegVermerk>({ kopiert: false, besuche: 0 });
  /** Der Stand der Weg-Zeile; erst nach `laden()` aus dem Browser. */
  readonly vermerk = this._vermerk.asReadonly();
  private geladen = false;
  private besuchGezaehlt = false;

  /** Ob die einfache Startseite gerade wirkt (Signal, kommt ohne Neuladen an). */
  readonly an = this.funktionen.an(START_EINFACH);

  /** Liest den Vermerk einmal je App-Start, nur mit Schalter. */
  laden(): void {
    if (this.geladen || !this.an()) {
      return;
    }
    this.geladen = true;
    if (this.merker) {
      const gelesen = wegVermerkLesen();
      // Ein Kopieren dieses App-Starts vor dem Laden geht nicht verloren
      this._vermerk.set({ kopiert: gelesen.kopiert || this._vermerk().kopiert, besuche: gelesen.besuche });
    }
  }

  /** Einmal je App-Start, wenn die einfache Startseite steht. */
  besuchZaehlen(): void {
    if (this.besuchGezaehlt || !this.an()) {
      return;
    }
    this.laden();
    this.besuchGezaehlt = true;
    // Am Deckel steht die Weg-Zeile nicht mehr: dann nichts mehr schreiben
    if (this._vermerk().besuche >= BESUCHE_DECKEL) {
      return;
    }
    this.setzen({ ...this._vermerk(), besuche: this._vermerk().besuche + 1 });
  }

  /**
   * Wenn der Schalter sicher aus ist (Antwort von /api/v1/funktionen, search-view): Der
   * Vermerk geht aus dem Browser, damit ohne Absatz in der Datenschutzerklärung nichts liegen bleibt.
   */
  aufraeumen(): void {
    this._vermerk.set({ kopiert: false, besuche: 0 });
    this.geladen = false;
    this.besuchGezaehlt = false;
    if (this.merker) {
      wegVermerkEntfernen();
    }
  }

  /** Nach dem Kopieren oder Teilen einer Antwort (KartenAktionenComponent). */
  kopiert(): void {
    if (!this.an() || this._vermerk().kopiert) {
      return;
    }
    this.laden();
    this.setzen({ ...this._vermerk(), kopiert: true });
  }

  private setzen(vermerk: WegVermerk): void {
    this._vermerk.set(vermerk);
    if (this.merker) {
      wegVermerkSchreiben(vermerk);
    }
  }
}
