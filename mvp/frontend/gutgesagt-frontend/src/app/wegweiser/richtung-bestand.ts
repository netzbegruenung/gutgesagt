import { DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Observable, combineLatest, forkJoin, of } from 'rxjs';
import { catchError, distinctUntilChanged, map, switchMap } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { EinwurfService } from '../services/einwurf.service';
import { MeineBeitraegeService } from '../services/meine-beitraege.service';
import { RichtungService } from './richtung.service';

/** Ob die erste Seite (Größe 1) etwas enthält; ein Fehler zählt als nichts. */
function hatEtwas(quelle: Observable<{ results?: unknown[] | null; total_records_count?: number }>): Observable<boolean> {
  return quelle.pipe(
    map((seite) => (seite?.total_records_count ?? 0) > 0 || (seite?.results?.length ?? 0) > 0),
    catchError(() => of(false)),
  );
}

/**
 * Beim App-Start (AppComponent): Wer schon eigene Beiträge oder Fundstücke hat, hat Mitschreiben an,
 * auf jeder Seite, auch nach einem Deep-Link (Review #1088 Befund 2). Bisher setzte das nur die
 * Startseite. Nur mit dem Schalter `start_einfach` und mit Konto, je Konto neu (nach Abmelden oder
 * Kontowechsel ohne Neuladen wieder aus). Reine Anzeige im Arbeitsspeicher: Geschrieben wird
 * `gutgesagt-richtung` nur beim eigenen Tipp auf eine Perle (Jura 17.12.2026).
 */
export function richtungAusBestand(destroyRef: DestroyRef): void {
  const richtung = inject(RichtungService);
  const beitraege = inject(MeineBeitraegeService);
  const einwuerfe = inject(EinwurfService);
  const kennung$ = inject(AuthService).userInfo$.pipe(
    map((info) => (info?.isAuthenticated ? info.userId : null)),
    distinctUntilChanged(),
  );
  combineLatest([toObservable(richtung.einfach), kennung$])
    .pipe(
      switchMap(([einfach, kennung]) => {
        richtung.automatischSetzen('mitschreiben', false);
        return einfach && kennung
          ? forkJoin([hatEtwas(beitraege.meineBeitraege(1, 1)), hatEtwas(einwuerfe.eigeneLaden(1, 1))]).pipe(
              map(([b, e]) => b || e),
            )
          : of(false);
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe((an) => richtung.automatischSetzen('mitschreiben', an));
}
