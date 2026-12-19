import { Injectable, inject } from '@angular/core';

import { FunktionenService } from '../services/funktionen.service';

/** Name des Schalters der einfachen Startseite (Admin-Seite, /api/v1/funktionen). */
export const START_EINFACH = 'start_einfach';

/**
 * Schalter der einfachen Startseite. Der Wegweiser speichert dafür nichts im Browser: Das „×“
 * und sein Ausblende-Vermerk sind am 19.12.2026 entfallen (weg-merker.ts räumt den alten
 * Vermerk weg), die Meldungen „gefunden“ und „kopiert“ der früheren Weg-Zeile am 17.12.2026.
 */
@Injectable({ providedIn: 'root' })
export class WegService {
  private readonly funktionen = inject(FunktionenService);

  /** Ob die einfache Startseite gerade wirkt (Signal, kommt ohne Neuladen an). */
  readonly an = this.funktionen.an(START_EINFACH);
}
