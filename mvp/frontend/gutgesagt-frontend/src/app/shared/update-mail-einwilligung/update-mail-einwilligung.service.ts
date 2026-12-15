import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';

import { environment } from '../../../environments/environment';
import { LoggingService } from '../../services/logging.service';

/** GET /api/v1/update-mail/einwilligung: Stand und Wortlaut fürs Häkchen „Neuigkeiten per Mail“. */
export interface UpdateMailEinwilligungStand {
  /** false: Schalter update_mail aus; ein gespeichertes Ja lässt sich dann nur widerrufen. */
  aktiv: boolean;
  eingewilligt: boolean;
  wortlaut: string | null;
  aktueller_wortlaut: { kennung: string; text: string };
}

/**
 * Die eigene Einwilligung zur Update-Mail (GLOSSARY.md „Update-Mail“, Jura-Akte 09.12.2026):
 * getrennt von allen anderen, nichts vorbelegt. Einwilligen geht nur mit Schalter, widerrufen
 * immer. Der Server antwortet immer 200 (die Seite fragt beim Öffnen); bei einem Fehler ist der
 * Stand null und das Häkchen fehlt.
 */
@Injectable({ providedIn: 'root' })
export class UpdateMailEinwilligungService {
  private readonly url = `${environment.baseUrl}/api/v1/update-mail/einwilligung`;
  /** undefined: noch nicht geladen; null: Fehler. */
  private readonly stand = new BehaviorSubject<UpdateMailEinwilligungStand | null | undefined>(undefined);
  readonly stand$ = this.stand.asObservable();

  constructor(
    private http: HttpClient,
    private logger: LoggingService,
  ) {}

  laden(): Observable<UpdateMailEinwilligungStand | null> {
    return this.http.get<UpdateMailEinwilligungStand>(this.url).pipe(
      catchError((error) => {
        if (error?.status !== 404) {
          this.logger.error('Einwilligung Update-Mail nicht geladen', error);
        }
        return of(null);
      }),
      tap((stand) => this.stand.next(stand)),
    );
  }

  /** Einwilligen oder widerrufen; true, wenn es gespeichert ist. */
  setzen(eingewilligt: boolean): Observable<boolean> {
    const stand = this.stand.value;
    if (!stand) {
      return of(false);
    }
    const kennung = eingewilligt ? stand.aktueller_wortlaut.kennung : (stand.wortlaut ?? stand.aktueller_wortlaut.kennung);
    return this.http.put(this.url, { eingewilligt, wortlaut: kennung }).pipe(
      map(() => true),
      tap(() => this.stand.next({ ...stand, eingewilligt, wortlaut: kennung })),
      catchError((error) => {
        this.logger.error('Einwilligung Update-Mail nicht gespeichert', error);
        return of(false);
      }),
    );
  }
}
