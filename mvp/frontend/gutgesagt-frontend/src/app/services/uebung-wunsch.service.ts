import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

import { environment } from '../../environments/environment';
import { stillerKontext } from '../shared/selbst-nachladen';
import { FunktionenService } from './funktionen.service';

/** Schalter „Das will ich“ (services/schalter_service.py). */
export const UEBUNG_WUNSCH_SCHALTER = 'uebung_wunsch';
export const UEBUNG_WUNSCH_URL = `${environment.baseUrl}/api/v1/uebung-wunsch`;
/** Alle Stimmen löschen, nur Admins. */
export const UEBUNG_WUENSCHE_ADMIN_URL = `${environment.baseUrl}/api/v1/moderation/uebung-wuensche`;
/** Ohne Anmeldung, auch für die Datenschutzerklärung. */
export const UEBUNG_WUNSCH_STAND_URL = `${UEBUNG_WUNSCH_URL}/stand`;

export interface UebungWunschStand {
  aktiv: boolean;
  gespeichert: boolean;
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
  private readonly funktionen = inject(FunktionenService);

  /** Der Stand, oder null, wenn es den Knopf nicht gibt (Schalter aus, Fehler). Nie 401. */
  stand(): Observable<UebungWunschStand | null> {
    const http = this.http;
    if (!http) {
      return of(null);
    }
    return this.funktionen.stand$(UEBUNG_WUNSCH_SCHALTER).pipe(
      switchMap((an) =>
        an === false
          ? of(null)
          : http.get<UebungWunschStand>(UEBUNG_WUNSCH_STAND_URL, { context: stillerKontext() }),
      ),
      map((stand) => (stand?.aktiv ? stand : null)),
      catchError(() => of(null)),
    );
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
