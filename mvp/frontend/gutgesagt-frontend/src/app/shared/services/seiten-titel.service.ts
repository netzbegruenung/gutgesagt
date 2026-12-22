import { Injectable, signal } from '@angular/core';

/** Titel, den erst der Inhalt der Seite kennt; null = der Titel der Route (RouteConfigService). */
@Injectable({ providedIn: 'root' })
export class SeitenTitelService {
  readonly titel = signal<string | null>(null);
}
