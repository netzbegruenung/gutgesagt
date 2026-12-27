import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { environment } from '../../environments/environment';
import { stillerKontext } from '../shared/selbst-nachladen';

export const UEBUNG_WUNSCH_URL = `${environment.baseUrl}/api/v1/uebung-wunsch`;
/** Alle Stimmen löschen, nur Admins. */
export const UEBUNG_WUENSCHE_ADMIN_URL = `${environment.baseUrl}/api/v1/moderation/uebung-wuensche`;
/** Ohne Anmeldung. */
export const UEBUNG_WUNSCH_STAND_URL = `${UEBUNG_WUNSCH_URL}/stand`;

export interface UebungWunschStand {
  angemeldet: boolean;
  meine: boolean;
  /** Erst ab fünf Stimmen, darunter null. */
  anzahl: number | null;
}

/** „Das will ich“ auf der leeren Übungs-Seite: eine Stimme je Konto, rücknehmbar. */
@Injectable({ providedIn: 'root' })
export class UebungWunschService {
  // Optional: Ohne HttpClient (Komponenten-Tests ohne Backend) gibt es den Knopf nicht.
  private readonly http = inject(HttpClient, { optional: true });

  /** Der Stand, oder null, wenn er nicht zu lesen ist (dann kein Knopf). Nie 401. */
  stand(): Observable<UebungWunschStand | null> {
    const http = this.http;
    if (!http) {
      return of(null);
    }
    return http
      .get<UebungWunschStand>(UEBUNG_WUNSCH_STAND_URL, { context: stillerKontext() })
      .pipe(catchError(() => of(null)));
  }

  /** Alle Stimmen löschen (nur Admins); die Antwort sagt, wie viele es waren. */
  alleLoeschen(): Observable<{ geloescht: number }> {
    return this.http!.delete<{ geloescht: number }>(UEBUNG_WUENSCHE_ADMIN_URL);
  }

  /** Stimme setzen oder zurücknehmen; die Antwort ist der neue Stand. */
  setzen(will: boolean): Observable<UebungWunschStand> {
    const http = this.http!;
    return will ? http.put<UebungWunschStand>(UEBUNG_WUNSCH_URL, null) : http.delete<UebungWunschStand>(UEBUNG_WUNSCH_URL);
  }
}
