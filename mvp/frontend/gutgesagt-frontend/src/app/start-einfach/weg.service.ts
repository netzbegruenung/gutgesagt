import { Injectable, inject, signal } from '@angular/core';

import { FunktionenService } from '../services/funktionen.service';
import { WEG_AUSBLENDEN_MERKER } from '../shared/geraetespeicher-schalter';
import { wegAusblendenMerken, wegAusgeblendet } from './weg-merker';

/** Name des Schalters der einfachen Startseite (Admin-Seite, /api/v1/funktionen). */
export const START_EINFACH = 'start_einfach';

/**
 * Der Stand der Weg-Zeile, den es nicht schon anderswo gibt (Jura 13.12.2026): „kopiert“ nur
 * im Arbeitsspeicher dieses App-Starts (die Karten melden es), und ob die Zeile mit „×“
 * geschlossen wurde. Nur das „×“ schreibt in den Browser, erst beim Klick und nur mit dem
 * Not-Aus WEG_AUSBLENDEN_MERKER an (weg-merker.ts).
 */
@Injectable({ providedIn: 'root' })
export class WegService {
  private readonly funktionen = inject(FunktionenService);
  private readonly merker = inject(WEG_AUSBLENDEN_MERKER);

  /** Ob die einfache Startseite gerade wirkt (Signal, kommt ohne Neuladen an). */
  readonly an = this.funktionen.an(START_EINFACH);

  private readonly _kopiert = signal(false);
  /** In diesem App-Start eine Antwort kopiert oder geteilt; nicht gespeichert. */
  readonly kopiertJetzt = this._kopiert.asReadonly();

  private readonly _ausgeblendet = signal(false);
  /** Mit „×“ geschlossen; erst nach `laden()` aus dem Browser. */
  readonly ausgeblendet = this._ausgeblendet.asReadonly();
  private geladen = false;

  /** Liest den Ausblende-Vermerk einmal je App-Start, nur mit Schalter. */
  laden(): void {
    if (this.geladen || !this.an()) {
      return;
    }
    this.geladen = true;
    if (this.merker && wegAusgeblendet()) {
      this._ausgeblendet.set(true);
    }
  }

  /** Nach dem Kopieren oder Teilen einer Antwort (KartenAktionenComponent); nur im Arbeitsspeicher. */
  kopiert(): void {
    if (this.an()) {
      this._kopiert.set(true);
    }
  }

  /** Klick auf „×“: Die Zeile geht und kommt auf diesem Gerät nicht wieder. */
  ausblenden(): void {
    this._ausgeblendet.set(true);
    if (this.merker) {
      wegAusblendenMerken();
    }
  }
}
