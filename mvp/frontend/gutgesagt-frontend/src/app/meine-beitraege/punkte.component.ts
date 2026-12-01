import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subject, interval, timer } from 'rxjs';
import { filter, switchMap, takeUntil } from 'rxjs/operators';

import { PUNKTE_NICHT_GELADEN, Punktestand, UsageTrackingService } from '../services/usage-tracking.service';
import { SpielgefuehlService, SpielgefuehlStufe } from '../services/spielgefuehl.service';

/** So oft lädt die Seite den Punktestand nach, solange sie sichtbar ist. */
export const PUNKTE_NACHLADEN_MS = 60_000;
/** Erst nach so langer Wartezeit erscheint der Platzhalter, damit nichts aufblitzt. */
export const PUNKTE_PLATZHALTER_MS = 1_000;

/**
 * Der eigene Punktestand auf der Seite „Fortschritt“ (#352, ADR 0004): gesamt und je Stufe.
 * Nur die Person selbst sieht ihn (Datenschutzerklärung „Punkte“); Ranglisten kommen
 * später mit eigener Zustimmung.
 *
 * Punkte entstehen vor allem dadurch, dass andere die Beiträge nutzen; die Seite lädt
 * den Stand deshalb selbst nach: beim Zurückkehren in den Tab und, solange der Bereich
 * sichtbar ist (nicht hinter dem Tab „Meine Einwürfe“), jede Minute. Der Pfad steht
 * deshalb nicht im Cache (auth/cache.interceptor.ts).
 *
 * Nichts zu sehen bei ausgeschalteten Punkten (`aktiv: false`, ältere Backends 404) und für Konten, die keine Punkte
 * sammeln (Startkonto, keine Art.-9-Einwilligung). Scheitert ein Nachladen anders,
 * bleibt der letzte Stand stehen.
 */
@Component({
  selector: 'app-punkte',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './punkte.component.html',
  styleUrls: ['./punkte.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PunkteComponent implements OnInit, OnDestroy {
  punkte: Punktestand | null = null;
  /** Stand noch unbekannt und schon eine Weile gewartet: Platzhalter zeigen. */
  platzhalter = false;
  /**
   * Noch nie geladen und die letzte Anfrage scheiterte (502, Zeitüberschreitung): statt
   * „wird berechnet …“ ohne Ende ehrlich „gerade nicht abrufbar“. Der Takt versucht es weiter.
   */
  nichtAbrufbar = false;
  private bekannt = false;
  /** Stufe des Spielgefühls (Schalter spielgefuehl_buehne); null ohne Schalter oder Antwort. */
  stufe: SpielgefuehlStufe | null | undefined = undefined;
  private laden$ = new Subject<void>();
  private destroy$ = new Subject<void>();

  constructor(
    private usageTrackingService: UsageTrackingService,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
    private host: ElementRef<HTMLElement>,
    private spielgefuehl: SpielgefuehlService,
  ) {}

  ngOnInit(): void {
    // switchMap: Eine neue Anfrage ersetzt eine noch laufende, der Stand bleibt der neueste.
    this.laden$
      .pipe(
        switchMap(() => this.usageTrackingService.getEigenePunkte()),
        takeUntil(this.destroy$),
      )
      .subscribe((antwort) => {
        if (antwort === PUNKTE_NICHT_GELADEN) {
          // Ein bekannter Stand bleibt stehen; ohne ihn kein endloses „wird berechnet …“.
          if (!this.bekannt) {
            this.nichtAbrufbar = true;
            this.cdr.markForCheck();
          }
          return;
        }
        this.punkte = antwort?.sammelt === false ? null : antwort;
        this.bekannt = true;
        this.platzhalter = false;
        this.nichtAbrufbar = false;
        this.cdr.markForCheck();
      });
    // Takte laufen ausserhalb der Angular-Zone, sonst wird die Anwendung nie
    // "stable"; nur was sie ausloesen, laeuft wieder in der Zone.
    this.zone.runOutsideAngular(() => {
      interval(PUNKTE_NACHLADEN_MS)
        .pipe(
          filter(() => document.visibilityState === 'visible' && !this.verborgen),
          takeUntil(this.destroy$),
        )
        .subscribe(() => this.zone.run(() => this.laden$.next()));
      timer(PUNKTE_PLATZHALTER_MS)
        .pipe(
          filter(() => !this.bekannt),
          takeUntil(this.destroy$),
        )
        .subscribe(() =>
          this.zone.run(() => {
            this.platzhalter = true;
            this.cdr.markForCheck();
          }),
        );
    });
    // Eine neue Stufe des Spielgefühls wirkt sofort: gleich neu laden.
    this.spielgefuehl.stufe$.pipe(takeUntil(this.destroy$)).subscribe((stufe) => {
      const bisher = this.stufe;
      this.stufe = stufe;
      if (bisher !== undefined && stufe !== undefined) {
        this.laden$.next();
      }
      this.cdr.markForCheck();
    });
    this.laden$.next();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** Die Punkte fürs Tun ohne den Anteil fürs Bewerten, den die Aufschlüsselung eigens nennt. */
  get tunOhneBewertungen(): number {
    return (this.punkte?.tun ?? 0) - (this.punkte?.bewertungen ?? 0);
  }

  /** „1 Punkt“, sonst „n Punkte“: für die Erklärung „So entstehen Punkte“. */
  anzahl(n: number): string {
    return n === 1 ? '1 Punkt' : `${n} Punkte`;
  }

  /** Zurück im Tab: gleich den neuen Stand holen, nicht erst beim nächsten Takt. */
  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
      this.laden$.next();
    }
  }

  /** Hinter einem anderen Reiter (`[hidden]`) fragt die Seite nicht nach. */
  private get verborgen(): boolean {
    return this.host.nativeElement.closest('[hidden]') !== null;
  }
}
