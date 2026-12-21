import { Injectable, OnDestroy } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { EMPTY, Observable, Subscription, merge, timer } from 'rxjs';
import { distinctUntilChanged, filter, map, switchMap, take } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { UsageTrackingService } from './usage-tracking.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';
import { liegtAuf } from '../rundgang/rundgang-logik';
import { ROUTES } from '../shared/constants/app.constants';
import { mitNachladen, nurUnbeantwortet } from '../shared/lade-wiederholung';

/**
 * Seiten, deren Öffnen als Besuch zählt: die Startseite, weil nur sie die neuen Zahlen zeigt, dazu
 * Beitragen und „Meine Beiträge“, weil dort „Meine Aussagen“ an derselben Antwort hängt.
 */
const BESUCH_SEITEN: readonly string[] = [ROUTES.SEARCH, ROUTES.CONTRIBUTE, ROUTES.MITSCHREIBEN, ROUTES.MEINE_BEITRAEGE];

/**
 * Der Besuch (#349): Das Backend nennt, was seit dem letzten Besuch neu ist, und
 * schreibt den Stand fort. Gemeldet wird er deshalb erst, wenn eine der BESUCH_SEITEN offen ist
 * (16.12.2026): Wer nur einen Link öffnet, kopiert und schließt, verlöre sonst die neuen Nutzungen
 * ungesehen. Die Zahlen zeigt nur die Startseite („Deins“, „Seit deinem letzten
 * Besuch“; UsageTrackingService.besuchStand$). Eine eigene Meldung gibt es seit 15.12.2026 nicht mehr:
 * Auf Unterseiten verdeckte sie den Knopf, um den es dort ging.
 *
 * Bei jeder Anmeldung beginnt hier auch der Merker der Meilensteine neu (#351): Er wird
 * gelöscht und still mit allem schon Erreichten angelegt (§ 25 TDDDG, 13.11.2026). Neu
 * erreichte nennt der Hinweis nach dem eigenen Tun.
 *
 * Gefragt wird höchstens einmal je angemeldeter Person und App-Start: Die Anmeldedaten kommen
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
    private router: Router,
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
        switchMap((kennung) => {
          if (!kennung) {
            return EMPTY; // abgemeldet: auch ein noch wartender Besuch entfällt
          }
          // Bis zur neuen Antwort gilt der Stand der vorigen Person nicht mehr
          this.usageTrackingService.besuchStand$.next(null);
          return merge(
            this.meilensteinHinweis.anmeldung(),
            // Nach einem Ausfall fragt er von selbst nach (LadeWiederholung), die Startseite zeigt ihn dann.
            // Nur ohne Antwort oder gebremst: Ein zweiter POST nach einem verarbeiteten ersten setzte
            // „seit dem letzten Besuch“ neu, und die Startseite zeigte keine Neuigkeiten.
            this.besuchSeiteOffen().pipe(
              switchMap(() => mitNachladen(this.usageTrackingService.besuchFragen(), null, { streuung: 0.3, lohnt: nurUnbeantwortet })),
            ),
          );
        }),
      )
      .subscribe();
  }

  /**
   * Meldet sich einmal, sobald eine der BESUCH_SEITEN offen ist. Ist es die aktuelle, erst nach dem
   * laufenden Durchlauf: Nach der Anmeldung führt die App von der Startseite gleich weiter zum
   * gemerkten Ziel (AppComponent), dann war sie nicht gemeint.
   */
  private besuchSeiteOffen(): Observable<unknown> {
    return merge(
      timer(0).pipe(filter(() => this.router.navigated && !this.router.getCurrentNavigation())),
      this.router.events.pipe(filter((ereignis) => ereignis instanceof NavigationEnd)),
    ).pipe(
      filter(() => BESUCH_SEITEN.some((seite) => liegtAuf(this.router.url, seite))),
      take(1),
    );
  }

  ngOnDestroy(): void {
    this.abo?.unsubscribe();
    this.abo = undefined;
  }
}
