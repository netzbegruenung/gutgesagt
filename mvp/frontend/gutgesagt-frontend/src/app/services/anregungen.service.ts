import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { environment } from '../../environments/environment';
import type { KniffWert } from '../shared/kniffe';

/**
 * Eine Anregung (#804): ein sichtbarer Post mit Kniff, Lernpunkten und optional einer
 * Kopiervorlage, alles in eigenen Worten. `autor_name` nur für Angemeldete, wie in der Suche.
 */
export interface Anregung {
  id: string;
  title: string;
  text: string | null;
  /** Name der Plattform, wie gespeichert („Instagram“) */
  platform: string;
  /** „Gepostet von“: das Konto auf der Plattform, optional */
  author?: string | null;
  url?: string | null;
  kniffe: string[];
  lernpunkte: string[];
  kopiervorlage?: string | null;
  created: string;
  /** Wer den Post eingestellt hat; nur angemeldet, nie „Gepostet von“. */
  autor_name?: string | null;
  ist_eigener_beitrag?: boolean | null;
}

/** GET /api/v1/anregungen: nur mit dem Schalter `anregungen`, sonst 404. Zählt nichts. */
@Injectable({ providedIn: 'root' })
export class AnregungenService {
  private readonly http = inject(HttpClient);

  liste(kniff: KniffWert | null): Observable<Anregung[]> {
    let params = new HttpParams();
    if (kniff) {
      params = params.set('kniff', kniff);
    }
    return this.http
      .get<{ anregungen: Anregung[] }>(`${environment.baseUrl}/api/v1/anregungen`, { params })
      .pipe(map((antwort) => antwort?.anregungen ?? []));
  }
}
