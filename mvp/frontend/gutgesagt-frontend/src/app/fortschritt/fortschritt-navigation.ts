import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, combineLatest, of } from 'rxjs';
import { catchError, distinctUntilChanged, filter, map, pairwise, skip, switchMap, take } from 'rxjs/operators';

import { PAGE_TITLES, ROUTES } from '../shared/constants/app.constants';
import { SpielgefuehlService, SpielgefuehlStand, punkteWirksam } from '../services/spielgefuehl.service';
import { PUNKTE_NICHT_GELADEN, UsageTrackingService } from '../services/usage-tracking.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';
import { AuthService } from '../auth/auth.service';
import { Levelstand, levelAus } from '../shared/punkteflug/punkteflug';

export { FORTSCHRITT_TAB_PARAM } from '../shared/constants/app.constants';

export type FortschrittTab = 'rangliste' | 'teams' | 'meilensteine';

/**
 * Der Reiter zu ``?tab=``; ``punkte`` (Links von vor dem 01.12., etwa im Album) führt zum
 * gemeinsamen Reiter „Rangliste & Punkte“. Unbekannt: null.
 */
export function fortschrittTabAus(wert: string | null): FortschrittTab | null {
  if (wert === 'punkte') {
    return 'rangliste';
  }
  return wert === 'rangliste' || wert === 'teams' || wert === 'meilensteine' ? wert : null;
}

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

/**
 * Auch „sofort“ (beim Öffnen von „Meine Beiträge“ oder „Fortschritt“) fragt nicht noch einmal,
 * wenn die Navigation beim selben Seitenwechsel gerade gefragt hat.
 */
export const FORTSCHRITT_DOPPELT_MS = 2_000;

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
  private readonly auth = inject(AuthService);
  private readonly punkte = new BehaviorSubject<number | null>(null);
  /** Der Anteil für Wirkung bei anderen aus derselben Antwort, für den Satz auf „Fortschritt“. */
  private readonly wirkung = new BehaviorSubject<number | null>(null);
  private readonly neuerMeilenstein = new BehaviorSubject<boolean>(false);
  /** Level aus derselben Antwort (Schalter punkteflug); null ohne Schalter oder Stand. */
  private readonly level = new BehaviorSubject<Levelstand | null>(null);
  private readonly geantwortet = new BehaviorSubject<boolean>(false);
  private zuletzt = 0;

  /**
   * Ob feststeht, was die eigenen Punkte und das Level zeigen: eine Antwort ist da (auch ein Fehler),
   * oder bei diesem Spielgefühl gibt es nichts zu fragen. Die Seite „Fortschritt“ wartet kurz darauf.
   */
  readonly punkteGeklaert$: Observable<boolean> = this.geantwortet.pipe(distinctUntilChanged());

  /** Punkte gesamt, nur wenn sie mit dem gewählten Spielgefühl zählen; sonst null. */
  readonly punkte$: Observable<number | null> = combineLatest([this.spielgefuehl.stand$, this.punkte]).pipe(
    map(([stand, punkte]) => (punkteSichtbar(stand, punkte) ? punkte : null)),
    distinctUntilChanged(),
  );

  /**
   * Punkte für Wirkung bei anderen (Nutzung, Zustimmung), unter denselben Bedingungen wie
   * punkte$; null ohne Stand oder bei älteren Antworten ohne das Feld.
   */
  readonly wirkung$: Observable<number | null> = combineLatest([this.spielgefuehl.stand$, this.punkte, this.wirkung]).pipe(
    map(([stand, punkte, wirkung]) => (punkteSichtbar(stand, punkte) ? wirkung : null)),
    distinctUntilChanged(),
  );

  /**
   * Das eigene Level für den Setzling (Punkteflug, #564), nur wenn die Punkte mit dem
   * gewählten Spielgefühl zählen und der Server eines meldet; sonst null.
   */
  readonly level$: Observable<Levelstand | null> = combineLatest([this.spielgefuehl.stand$, this.punkte, this.level]).pipe(
    map(([stand, punkte, level]) => (punkteSichtbar(stand, punkte) ? level : null)),
    distinctUntilChanged((a, b) => a?.level === b?.level && a?.punkte === b?.punkte && a?.spanne === b?.spanne),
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
    // (Der erste bekannte Stand nach „unbekannt“ ist keine Änderung, den hat laden() gerade geholt.)
    this.spielgefuehl.stufe$
      .pipe(
        distinctUntilChanged(),
        pairwise(),
        filter(([vorher]) => vorher !== undefined),
      )
      .subscribe(() => this.laden());
    // Snackbar „Meilenstein erreicht“ gezeigt: Der Punkt an „Fortschritt“ geht aus.
    this.hinweis.angezeigt$.subscribe(() => this.neuerMeilenstein.next(false));
    // Anderes Konto ohne Neuladen (Abmelden nach 401, neue Anmeldung): nichts vom vorigen behalten.
    this.auth.userInfo$
      .pipe(
        map((info) => (info?.isAuthenticated ? info.userId : null)),
        distinctUntilChanged(),
        skip(1),
      )
      .subscribe(() => {
        this.punkte.next(null);
        this.wirkung.next(null);
        this.level.next(null);
        this.neuerMeilenstein.next(false);
        this.geantwortet.next(false);
        this.zuletzt = 0;
      });
  }

  /**
   * Neu fragen; ohne ``sofort`` höchstens alle FORTSCHRITT_NACHLADEN_MS. Alle Abfragen sind
   * still (keine Umleitung zur Anmeldung bei 401, die Navigation fragt auch auf öffentlichen
   * Seiten). Punkte und Meilensteine nur, wenn sie mit dem Spielgefühl zählen können.
   */
  aktualisieren(sofort = false): void {
    if (Date.now() - this.zuletzt < (sofort ? FORTSCHRITT_DOPPELT_MS : FORTSCHRITT_NACHLADEN_MS)) {
      return;
    }
    this.laden();
  }

  private laden(): void {
    this.zuletzt = Date.now();
    this.spielgefuehl.stand$
      .pipe(
        take(1),
        switchMap((stand) =>
          stand !== undefined
            ? of(stand)
            : this.spielgefuehl.laden(true).pipe(
                take(1),
                catchError(() => of(undefined)),
              ),
        ),
      )
      .subscribe((stand) => {
        // Unbekannt (Fehler), aus oder offen: nicht nach Punkten fragen
        if (stand === undefined || (stand !== null && !punkteWirksam(stand.stufe))) {
          this.punkte.next(null);
          this.wirkung.next(null);
          this.level.next(null);
          this.neuerMeilenstein.next(false);
          this.geantwortet.next(true);
          return;
        }
        this.usageTracking
          .getEigenePunkte(true)
          .pipe(take(1))
          .subscribe((antwort) => {
            if (antwort === PUNKTE_NICHT_GELADEN) {
              this.geantwortet.next(true);
              return;
            }
            const zaehlt = !!antwort && antwort.sammelt !== false;
            this.punkte.next(zaehlt ? antwort.gesamt : null);
            this.wirkung.next(zaehlt && typeof antwort.wirkung === 'number' ? antwort.wirkung : null);
            this.level.next(zaehlt ? levelAus(antwort) : null);
            this.geantwortet.next(true);
          });
        this.hinweis
          .neueErreichte(true)
          .pipe(take(1))
          .subscribe((neu) => this.neuerMeilenstein.next(neu.length > 0));
      });
  }

  /** Die Meilensteine wurden gerade angezeigt (die Karte merkt sie selbst als gesehen). */
  meilensteineGesehen(): void {
    this.neuerMeilenstein.next(false);
  }
}
