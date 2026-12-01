import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, combineLatest, of } from 'rxjs';
import { catchError, distinctUntilChanged, map, skip, take } from 'rxjs/operators';

import { PAGE_TITLES, ROUTES } from '../shared/constants/app.constants';
import { SpielgefuehlService, SpielgefuehlStand, punkteWirksam } from '../services/spielgefuehl.service';
import { PUNKTE_NICHT_GELADEN, UsageTrackingService } from '../services/usage-tracking.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';

export { FORTSCHRITT_TAB_PARAM } from '../shared/constants/app.constants';

export type FortschrittTab = 'meilensteine' | 'punkte' | 'rangliste';

/**
 * Der Eintrag „Fortschritt“ der Hauptnavigation (Sebastian 01.12.: Suchen · Fangkorb ·
 * Meine · Fortschritt · Mehr), immer sichtbar für Angemeldete.
 */
export const FORTSCHRITT_NAV = {
  text: PAGE_TITLES.FORTSCHRITT,
  icon: 'emoji_events',
  pfad: ROUTES.FORTSCHRITT,
} as const;

/** Höchstens so oft fragt die Navigation die eigenen Punkte beim Seitenwechsel nach. */
export const FORTSCHRITT_NACHLADEN_MS = 60_000;

/** Punkte zählen für diesen Stand: Stufe ab „Nur für mich“, im bisherigen Modell (null) laut Server. */
export function punkteSichtbar(stand: SpielgefuehlStand | null | undefined, punkte: number | null): boolean {
  if (punkte === null || stand === undefined) {
    return false;
  }
  return stand === null || punkteWirksam(stand.stufe);
}

/**
 * Der eigene Punktestand für das Abzeichen an „Fortschritt“ und die Kachel im Deckel von
 * „Meine Beiträge“: ein gemeinsamer Stand, damit beide nicht je eigens fragen.
 *
 * Gefragt wird beim Seitenwechsel, höchstens alle FORTSCHRITT_NACHLADEN_MS, und sofort, wenn
 * sich die Stufe des Spielgefühls ändert. Beide Endpunkte antworten auch bei ausgeschaltetem
 * Schalter mit 200 und fragen nur, solange FunktionenService bzw. /punkte/status den Schalter
 * nicht sicher aus melden (CODING_STANDARDS „Endpoints“).
 */
@Injectable({ providedIn: 'root' })
export class FortschrittStandService {
  private readonly spielgefuehl = inject(SpielgefuehlService);
  private readonly usageTracking = inject(UsageTrackingService);
  private readonly hinweis = inject(MeilensteinHinweisService);
  private readonly punkte = new BehaviorSubject<number | null>(null);
  private readonly neuerMeilenstein = new BehaviorSubject<boolean>(false);
  private zuletzt = 0;

  /** Punkte gesamt, nur wenn sie mit dem gewählten Spielgefühl zählen; sonst null. */
  readonly punkte$: Observable<number | null> = combineLatest([this.spielgefuehl.stand$, this.punkte]).pipe(
    map(([stand, punkte]) => (punkteSichtbar(stand, punkte) ? punkte : null)),
    distinctUntilChanged(),
  );

  /**
   * Ein erreichter Meilenstein, der noch nicht angezeigt wurde (Sebastian 01.12.: „Meilensteine
   * pulsiert“). Dieselbe Quelle wie die Snackbar „Meilenstein erreicht“: der Merker im Browser
   * (meilenstein-merker.ts, MeilensteinHinweisService.neueErreichte), keine neue Speicherung.
   * Ohne Merker (Schalter aus, kein Speicher) immer false; als gesehen gilt er, sobald die
   * Meilensteine angezeigt wurden (Reiter geöffnet oder Snackbar).
   */
  readonly neuerMeilenstein$: Observable<boolean> = combineLatest([this.punkte$, this.neuerMeilenstein]).pipe(
    map(([punkte, neu]) => punkte !== null && neu),
    distinctUntilChanged(),
  );

  constructor() {
    // Eine neue Stufe wirkt sofort auf Abzeichen und Kachel.
    this.spielgefuehl.stufe$.pipe(skip(1), distinctUntilChanged()).subscribe(() => this.aktualisieren(true));
  }

  /** Neu fragen; ohne ``sofort`` höchstens alle FORTSCHRITT_NACHLADEN_MS. */
  aktualisieren(sofort = false): void {
    const jetzt = Date.now();
    if (!sofort && jetzt - this.zuletzt < FORTSCHRITT_NACHLADEN_MS) {
      return;
    }
    this.zuletzt = jetzt;
    this.spielgefuehl.stand$.pipe(take(1)).subscribe((stand) => {
      if (stand === undefined) {
        this.spielgefuehl
          .laden(true)
          .pipe(
            take(1),
            catchError(() => of(null)),
          )
          .subscribe();
      }
    });
    this.usageTracking
      .getEigenePunkte()
      .pipe(take(1))
      .subscribe((antwort) => {
        if (antwort === PUNKTE_NICHT_GELADEN) {
          return;
        }
        this.punkte.next(antwort && antwort.sammelt !== false ? antwort.gesamt : null);
      });
    this.hinweis
      .neueErreichte()
      .pipe(take(1))
      .subscribe((neu) => this.neuerMeilenstein.next(neu.length > 0));
  }

  /** Die Meilensteine wurden gerade angezeigt (die Karte merkt sie selbst als gesehen). */
  meilensteineGesehen(): void {
    this.neuerMeilenstein.next(false);
  }
}
