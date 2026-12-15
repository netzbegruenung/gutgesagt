import { Injectable } from '@angular/core';

import type { FrischerBeitrag } from '../start-einfach/community';
import type { RasterStand } from './start-raster.component';

/**
 * Was die Startseite beim Tipp auf eine Antwort-Kachel zeigte, nur im Arbeitsspeicher: Beim
 * direkten Rückweg steht sie sofort wieder so da, und die Karte kann an ihren Platz zurückdrehen.
 * Ohne das lüde sie erst neu (das Kopieren leert den HTTP-Cache), und das Raster käme zu spät.
 */
@Injectable({ providedIn: 'root' })
export class RasterMerker {
  beitraege: FrischerBeitrag[] | null = null;
  stand: RasterStand | null = null;
}
