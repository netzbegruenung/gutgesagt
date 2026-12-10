import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';

/** Eine Person, die ich blockiere (Glossar „Blockieren“): nur Anzeigename, nie die Kennung. */
export interface Blockiert {
  id: string;
  /** Ohne gespeicherten Namen null („Mitglied“). */
  name: string | null;
  angelegt_am: string;
}

export const BLOCKIEREN_SCHALTER = 'blockieren';

/**
 * Blockieren (Schalter `blockieren`, App-Stores: Apple 1.2, Play UGC). Der Dienst löst die
 * Person am Beitrag selbst auf und lässt ihre Mitwirkung künftig weg. `geaendert` zählt
 * hoch, damit die Liste in „Meine Beiträge“ nachlädt, ohne dass jemand neu lädt.
 */
@Injectable({ providedIn: 'root' })
export class BlockierenService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/v1/blockieren`;
  readonly geaendert = signal(0);

  liste(): Observable<{ blockiert: Blockiert[] }> {
    return this.http.get<{ blockiert: Blockiert[] }>(this.url, { withCredentials: true });
  }

  blockieren(inhaltId: string): Observable<Blockiert> {
    return this.http
      .post<Blockiert>(this.url, { inhalt_id: inhaltId }, { withCredentials: true })
      .pipe(tap(() => this.geaendert.update((n) => n + 1)));
  }

  aufheben(id: string): Observable<void> {
    return this.http
      .delete<void>(`${this.url}/${encodeURIComponent(id)}`, { withCredentials: true })
      .pipe(tap(() => this.geaendert.update((n) => n + 1)));
  }
}
