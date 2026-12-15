import { Injectable } from '@angular/core';

import type { FrischerBeitrag } from '../start-einfach/community';
import type { RasterStand } from './start-raster.component';

/** So lange gilt der gemerkte Stand; danach lädt die Startseite auch auf dem Rückweg neu. */
export const MERKER_GILT_MS = 10 * 60 * 1000;

export interface GemerkteStartseite {
  beitraege: FrischerBeitrag[];
  stand: RasterStand;
}

/**
 * Was die Startseite beim Tipp auf eine Antwort-Kachel zeigte, nur im Arbeitsspeicher: Beim
 * direkten Rückweg steht sie sofort wieder so da, und die Karte kann an ihren Platz zurückdrehen.
 * Ohne das lüde sie erst neu (das Kopieren leert den HTTP-Cache), und das Raster käme zu spät.
 */
@Injectable({ providedIn: 'root' })
export class RasterMerker {
  private gemerkt: (GemerkteStartseite & { id: string; um: number }) | null = null;

  merken(id: string, seite: GemerkteStartseite): void {
    this.gemerkt = { ...seite, id, um: Date.now() };
  }

  /** Nur für den Rückweg von genau diesem Beitrag und nur kurze Zeit. */
  fuer(id: string | null): GemerkteStartseite | null {
    const g = this.gemerkt;
    if (g && (g.id !== id || Date.now() - g.um > MERKER_GILT_MS)) {
      this.gemerkt = null;
    }
    return this.gemerkt;
  }
}
