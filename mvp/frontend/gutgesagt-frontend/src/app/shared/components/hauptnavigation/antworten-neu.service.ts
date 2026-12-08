import { Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { BehaviorSubject, Observable, combineLatest, of } from 'rxjs';
import { distinctUntilChanged, filter, map, shareReplay, switchMap } from 'rxjs/operators';

import { AuthService } from '../../../auth/auth.service';
import { BesuchResponse, UsageTrackingService } from '../../../services/usage-tracking.service';
import { ROUTES } from '../../constants/app.constants';

/**
 * Der Punkt am Ziel „Meine“ der Hauptnavigation (#760): neue Antworten anderer auf eigene
 * Aussagen (`antworten_auf_eigene_aussagen` aus dem Besuch beim App-Start), dieselbe Zahl
 * wie die Kachel auf der Startseite. Ein Punkt statt einer Zahl, damit er neben der Zahl am
 * Fangkorb nicht wie ein zweiter Zähler wirkt. Ohne Schalter `antworten_hinweis` ist die
 * Zahl null und es gibt keinen Punkt. Kein eigener Abruf.
 *
 * Auch Wirkungs-Echo und Danke (ux-offen RK 3) setzen den Punkt: Ihre Kacheln auf der
 * Startseite führen ebenfalls nach „Meine Beiträge“. Ohne Schalter `wirkungs_echo` sind
 * beide Zahlen null.
 *
 * Wer „Meine Beiträge“ öffnet, hat den Hinweis gesehen: Dann verschwindet der Punkt für
 * diesen App-Start, wie die Zahl am Fangkorb (FangkorbNeuService).
 */
@Injectable({ providedIn: 'root' })
export class AntwortenNeuService {
  private readonly usage = inject(UsageTrackingService);
  private readonly router = inject(Router);
  private readonly gesehen$ = new BehaviorSubject(false);

  /**
   * Der Zusatz zum zugänglichen Namen von „Meine“, wenn es Neues gibt und „Meine Beiträge“
   * seitdem nicht offen war; sonst null (kein Punkt).
   */
  readonly zusatz$: Observable<string | null> = inject(AuthService).userInfo$.pipe(
    map((info) => (info?.isAuthenticated && info.userId ? info.userId : null)),
    distinctUntilChanged(),
    switchMap((kennung) => {
      if (!kennung) {
        return of(null);
      }
      this.gesehen$.next(false);
      return combineLatest([this.usage.besuchStand$, this.gesehen$]).pipe(
        map(([stand, gesehen]) => (gesehen ? null : meineZusatz(stand))),
      );
    }),
    distinctUntilChanged(),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  constructor() {
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        if (e.urlAfterRedirects.split(/[?#]/)[0] === ROUTES.MEINE_BEITRAEGE) {
          this.gesehen$.next(true);
        }
      });
  }
}

/** Was der zugängliche Name des Ziels „Meine“ je Art Neues sagt (Wirkungs-Echo: „öffentlich gepostet“, GLOSSARY). */
const MEINE_NEUES = {
  antworten: 'neue Antworten auf deine Aussagen',
  echo: 'deine Beiträge wurden öffentlich gepostet',
  danke: 'neues Danke für deine Beiträge',
} as const;

/**
 * Was es unter „Meine“ Neues gibt, als Zusatz zum zugänglichen Namen (der Punkt selbst ist
 * aria-hidden); null ohne Neues.
 */
export function meineZusatz(stand: BesuchResponse | null): string | null {
  const teile: string[] = [];
  if ((stand?.antworten_auf_eigene_aussagen ?? 0) > 0) {
    teile.push(MEINE_NEUES.antworten);
  }
  if ((stand?.neu_oeffentlich_gepostet ?? 0) > 0) {
    teile.push(MEINE_NEUES.echo);
  }
  if ((stand?.neu_danke ?? 0) > 0) {
    teile.push(MEINE_NEUES.danke);
  }
  return teile.length ? `, ${teile.join(', ')}` : null;
}
