import { Injectable, inject, signal } from '@angular/core';

import { FunktionenService } from '../services/funktionen.service';
import { WEG_AUSBLENDEN_MERKER } from '../shared/geraetespeicher-schalter';
import { wegAusblendenMerken, wegAusgeblendet } from './weg-merker';

/** Name des Schalters der einfachen Startseite (Admin-Seite, /api/v1/funktionen). */
export const START_EINFACH = 'start_einfach';

/**
 * Schalter der einfachen Startseite und ob der Wegweiser (früher Weg-Zeile) mit „×“ geschlossen
 * wurde (Jura 13.12.2026): Nur das „×“ schreibt in den Browser, erst beim Klick und nur mit dem
 * Not-Aus WEG_AUSBLENDEN_MERKER an (weg-merker.ts). „gefunden“ und „kopiert“ melden Suche und
 * Karten weiter nur in den Arbeitsspeicher; seit dem Wegweiser (17.12.2026) liest sie die
 * Startseite nicht mehr.
 */
@Injectable({ providedIn: 'root' })
export class WegService {
  private readonly funktionen = inject(FunktionenService);
  private readonly merker = inject(WEG_AUSBLENDEN_MERKER);

  /** Ob die einfache Startseite gerade wirkt (Signal, kommt ohne Neuladen an). */
  readonly an = this.funktionen.an(START_EINFACH);

  private readonly _gefunden = signal(false);
  /** In diesem App-Start selbst gesucht und Treffer gesehen; nicht gespeichert. */
  readonly gefundenJetzt = this._gefunden.asReadonly();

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

  /** Ob in diesem App-Start selbst gesucht wurde; nicht gespeichert, ohne den Suchtext. */
  private gesucht = false;

  /**
   * Jemand sucht selbst: im Suchfeld (SearchComponent), mit „Zum Ausprobieren“ oder der Aussage
   * des Tages. Wer nur einen geteilten Link zu Ergebnissen öffnet, kommt hier nicht vorbei, auch
   * nicht mit der Zurück-Taste oder nach einer Anmeldung.
   */
  sucht(): void {
    this.gesucht = true;
  }

  /** Treffer stehen da (ResultViewComponent): Nach einer eigenen Suche ist „Finden“ geschafft. */
  trefferGesehen(): void {
    if (this.gesucht && this.an()) {
      this._gefunden.set(true);
    }
  }

  /** Nach dem Kopieren oder Teilen einer Antwort (KartenAktionenComponent); nur im Arbeitsspeicher. */
  kopiert(): void {
    if (this.an()) {
      this._kopiert.set(true);
    }
  }

  /** Klick auf „×“: Der Wegweiser geht und kommt auf diesem Gerät nicht wieder. */
  ausblenden(): void {
    this._ausgeblendet.set(true);
    if (this.merker) {
      wegAusblendenMerken();
    }
  }
}
