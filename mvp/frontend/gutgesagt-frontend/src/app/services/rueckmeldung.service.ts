import { Injectable, OnDestroy } from '@angular/core';
import { Subscription, forkJoin } from 'rxjs';
import { distinctUntilChanged, filter, map, switchMap } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { UsageTrackingService } from './usage-tracking.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';

/**
 * Der Besuch beim Anmelden (#349): Das Backend nennt, was seit dem letzten Besuch neu ist, und
 * schreibt den Stand fort. Die Zahlen zeigt nur die Startseite („Deins“, „Seit deinem letzten
 * Besuch“; UsageTrackingService.besuchStand$). Eine eigene Meldung gibt es seit 15.12.2026 nicht mehr:
 * Auf Unterseiten verdeckte sie den Knopf, um den es dort ging.
 *
 * Bei jeder Anmeldung beginnt hier auch der Merker der Meilensteine neu (#351): Er wird
 * gelöscht und still mit allem schon Erreichten angelegt (§ 25 TDDDG, 13.11.2026). Neu
 * erreichte nennt der Hinweis nach dem eigenen Tun.
 *
 * Gefragt wird einmal je angemeldeter Person und App-Start: Die Anmeldedaten kommen
 * oft zweimal (erst aus der Login-Antwort, dann aus /api/user-info), deshalb zaehlt
 * nur ein Wechsel der Kennung. Jede Frage gilt dem Backend als Besuch.
 */
@Injectable({ providedIn: 'root' })
export class RueckmeldungService implements OnDestroy {
  private abo?: Subscription;

  constructor(
    private authService: AuthService,
    private usageTrackingService: UsageTrackingService,
    private meilensteinHinweis: MeilensteinHinweisService,
  ) {}

  /** Einmal beim App-Start aufrufen; weitere Aufrufe tun nichts. */
  starten(): void {
    if (this.abo) {
      return;
    }
    this.abo = this.authService.userInfo$
      .pipe(
        map((info) => (info?.isAuthenticated ? info.userId : null)),
        distinctUntilChanged(),
        filter((kennung): kennung is string => !!kennung),
        switchMap(() =>
          forkJoin([this.usageTrackingService.besuchMelden(), this.meilensteinHinweis.anmeldung()]),
        ),
      )
      .subscribe();
  }

  ngOnDestroy(): void {
    this.abo?.unsubscribe();
    this.abo = undefined;
  }
}
