import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

import { environment } from '../../environments/environment';
import { FunktionenService } from './funktionen.service';

/** Glossar „Zustand einer Herkunft“ (domain/herkunft_einordnung.py im Suchdienst). */
export type HerkunftZustand = 'geht' | 'tot' | 'nicht_pruefbar';

export interface GepruefteHerkunft {
  herkunft_id: string;
  zustand: HerkunftZustand;
  geprueft_am: string;
}

/** So viele Kennungen nimmt der Server je Abfrage. */
const HERKUENFTE_JE_ABFRAGE = 50;

/**
 * Der Zustand der Links aus der nächtlichen Prüfung (#1094, Schalter herkunft_zustand): je
 * Kennung der Herkunft. Aus, unbekannt oder gestört heißt leer; die Auswertung steht dann wie
 * ohne Prüfung da. Der Browser ruft die Links dafür nicht ab.
 */
@Injectable({ providedIn: 'root' })
export class HerkunftZustandService {
  // Optional wie in FunktionenService: ohne HttpClient (Komponenten-Tests) leer
  private readonly http = inject(HttpClient, { optional: true });
  private readonly funktionen = inject(FunktionenService);

  zustaende(ids: readonly string[]): Observable<ReadonlyMap<string, GepruefteHerkunft>> {
    const leer: ReadonlyMap<string, GepruefteHerkunft> = new Map();
    if (!this.http || !ids.length) {
      return of(leer);
    }
    const http = this.http;
    return this.funktionen.stand$('herkunft_zustand').pipe(
      switchMap((an) =>
        an === true
          ? http.get<{ zustaende?: GepruefteHerkunft[] }>(`${environment.baseUrl}/api/v1/herkunft-zustand`, {
              params: { id: ids.slice(0, HERKUENFTE_JE_ABFRAGE) },
            })
          : of(null),
      ),
      map((antwort) => new Map((antwort?.zustaende ?? []).map((z) => [z.herkunft_id, z]))),
      catchError(() => of(leer)),
    );
  }
}
