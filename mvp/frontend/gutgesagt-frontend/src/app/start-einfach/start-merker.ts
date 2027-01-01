import { Injectable, inject } from '@angular/core';
import { Observable, merge, of } from 'rxjs';
import { catchError, ignoreElements, tap } from 'rxjs/operators';

import { inhaltsStand } from '../auth/cache.interceptor';
import { AuthService } from '../auth/auth.service';

/** So lange gilt der gemerkte Stand; danach lädt die Startseite auch bei der Rückkehr neu. */
export const MERKER_GILT_MS = 10 * 60 * 1000;

interface Eintrag {
  wert: unknown;
  um: number;
  /** Für wen er gilt; null ohne Konto. */
  kennung: string | null;
  /** Wie viel bis zur Anfrage geändert war (inhaltsStand). */
  stand: number;
}

/**
 * Was die Startseite zuletzt geladen hat, nur im Arbeitsspeicher: Bei der Rückkehr steht sie sofort
 * so da, statt noch einmal aufzubauen. Die neue Antwort kommt still dazu und zählt beim nächsten
 * Mal, damit nichts umspringt (wie bei der Aussage des Tages). Hat die Person seitdem selbst etwas
 * geändert, nach MERKER_GILT_MS und nach einem Kontowechsel lädt die Seite wie beim ersten Mal.
 */
@Injectable({ providedIn: 'root' })
export class StartMerker {
  private readonly auth = inject(AuthService);
  private readonly eintraege = new Map<string, Eintrag>();

  mitStand<V>(name: string, quelle: Observable<V>): Observable<V> {
    const kennung = this.auth.getCurrentUserId();
    const stand = inhaltsStand();
    const neu$ = quelle.pipe(tap((wert) => this.eintraege.set(name, { wert, um: Date.now(), kennung, stand })));
    const alt = this.eintraege.get(name);
    return alt && alt.kennung === kennung && alt.stand === stand && Date.now() - alt.um <= MERKER_GILT_MS
      ? merge(of(alt.wert as V), neu$.pipe(ignoreElements(), catchError(() => of<V>())))
      : neu$;
  }
}
