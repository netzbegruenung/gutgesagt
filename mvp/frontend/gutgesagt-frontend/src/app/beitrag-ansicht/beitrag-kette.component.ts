import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, EventEmitter, Input, OnChanges, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, combineLatest, of } from 'rxjs';
import { catchError, distinctUntilChanged, map, switchMap } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { Einwurf, EinwurfService } from '../services/einwurf.service';
import { FundZeile, fundKetteMit, nameInDerKette } from '../beitragsformular/beitrag-gespeichert/fund-moment';

/**
 * Die Kette eines Beitrags aus dem Fangkorb, wie der Fund-Moment nach dem Speichern sie
 * zeigt: „📥 gefunden von A · ⚗️ auf den Punkt gebracht von X · 🖋️ ausformuliert von B“.
 * Aus dem ersten Einwurf, dessen Verknuepfung mit diesem Beitrag einen Satz nennt.
 * Ohne einen solchen Einwurf keine Kette.
 */
export function beitragsKette(
  einwuerfe: Einwurf[],
  beitragId: string,
  autorEigen: boolean | null | undefined,
  autorName: string | null | undefined,
): FundZeile[] | null {
  // Der Autor ist bekannt, sobald die Karte ihn kennt: ohne Namen „jemandem“.
  const autor = nameInDerKette(autorEigen === true, autorName);
  for (const einwurf of einwuerfe) {
    const zeilen = fundKetteMit(einwurf, beitragId, autor);
    if (zeilen) {
      return zeilen;
    }
  }
  return null;
}

/** Die Kette als ein Satz fuer Screenreader. */
export function ketteAnsage(zeilen: FundZeile[]): string {
  // Anzeigenamen enden oft mit einem Punkt („Bert B.“): dann kein zweiter.
  const kette = zeilen.map((zeile) => `${zeile.wer} ${zeile.name}`).join(', ').replace(/\.$/, '');
  return `${kette.charAt(0).toUpperCase()}${kette.slice(1)}.`;
}

/**
 * Auf der Beitragsseite unter der Karte, klein: wer den Einwurf gefunden, wer ihn auf den
 * Punkt gebracht und wer ihn ausformuliert hat. Nur fuer Angemeldete: Die Namen kommen
 * aus der Einwurf-Antwort mit ihren Saetzen, die nur Angemeldete bekommen (#385). Ohne
 * Anmeldung fragt die Seite gar nicht erst und zeigt keine Kette. Der Stand der Anmeldung
 * kommt aus `userInfo$`: Kommt er nach dem Beitrag (direkter Link), erscheint die Kette
 * dann; nach dem Abmelden verschwindet sie.
 */
@Component({
  selector: 'app-beitrag-kette',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p *ngIf="zeilen as kette" class="beitrag-kette" data-testid="beitrag-kette">
      <span class="cdk-visually-hidden">{{ ansage(kette) }}</span>
      <ng-container *ngFor="let zeile of kette; let letzte = last">
        <span class="kette-glied" aria-hidden="true"><span class="kette-icon">{{ zeile.icon }}</span> {{ zeile.wer }} <span class="kette-name">{{ zeile.name }}</span></span><span *ngIf="!letzte" class="kette-trenner" aria-hidden="true"> · </span>
      </ng-container>
    </p>
  `,
  styles: [
    `
      .beitrag-kette {
        margin: -8px 0 0;
        font-size: 0.875rem;
        line-height: 1.5;
        color: var(--text-leise);
      }

      .kette-glied {
        white-space: nowrap;
      }

      .kette-name {
        color: var(--text);
        font-weight: 500;
      }

      @media (max-width: 599px) {
        .kette-glied {
          white-space: normal;
        }
      }
    `,
  ],
})
export class BeitragKetteComponent implements OnInit, OnChanges {
  @Input({ required: true }) beitragId!: string;
  @Input() autorEigen: boolean | null | undefined = null;
  @Input() autorName: string | null | undefined = null;
  /** Ob es eine Kette gibt: fuer das Merkmal "aus dem Fangkorb" (Netz), ohne Namen. */
  @Output() ausFangkorb = new EventEmitter<boolean>();

  zeilen: FundZeile[] | null = null;
  readonly ansage = ketteAnsage;

  private readonly eingaben = new BehaviorSubject<string | null>(null);

  constructor(
    private einwurfService: EinwurfService,
    private authService: AuthService,
    private cdr: ChangeDetectorRef,
    private destroyRef: DestroyRef,
  ) {}

  ngOnInit(): void {
    const angemeldet$ = this.authService.userInfo$.pipe(
      map((info) => !!info?.isAuthenticated),
      distinctUntilChanged(),
    );
    combineLatest([this.eingaben, angemeldet$])
      .pipe(
        switchMap(([beitragId, angemeldet]) =>
          !angemeldet || !beitragId
            ? of(null)
            : this.einwurfService.zuBeitrag(beitragId).pipe(
                map((einwuerfe) => beitragsKette(einwuerfe, beitragId, this.autorEigen, this.autorName)),
                // Die Kette ist eine Beigabe: Ohne Antwort bleibt die Seite, wie sie ist.
                catchError(() => of(null)),
              ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((zeilen) => {
        this.zeilen = zeilen;
        this.ausFangkorb.emit(!!zeilen);
        this.cdr.markForCheck();
      });
  }

  ngOnChanges(): void {
    this.eingaben.next(this.beitragId || null);
  }
}
