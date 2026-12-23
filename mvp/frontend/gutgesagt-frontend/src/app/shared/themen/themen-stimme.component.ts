import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnInit,
  Output,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';

import { EinwilligungHinweisComponent } from '../../einwilligung/einwilligung-hinweis.component';
import { Art9EinwilligungZustand } from '../../services/art9-einwilligung-zustand';
import { Thema, ThemenStimme } from '../../services/dtos/themenDtos';
import { ThemenService } from '../../services/themen.service';
import { ThemenAuswahlComponent } from './themen-auswahl.component';
import { THEMEN_NICHT_GESPEICHERT } from './themen-meldung';
import { THEMEN_STIMME_TEXTE } from './themen-stimme-texte';

/**
 * Die eigene Wahl zu den Themen einer Aussage (GLOSSARY.md „Themen gemeinsam zuordnen“):
 * Vorbelegt ist nur die eigene Wahl, gespeichert wird erst mit „Wahl speichern“, und was
 * andere gewählt haben, steht erst danach da.
 */
@Component({
  selector: 'app-themen-stimme',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, ThemenAuswahlComponent, EinwilligungHinweisComponent],
  template: `
    <app-einwilligung-hinweis></app-einwilligung-hinweis>
    @if (stimme?.eigene) {
      <p class="stimme-klein" data-testid="themen-eigene">{{ texte.eigene }}</p>
    } @else if (stimme?.startkonto) {
      <p class="stimme-klein" data-testid="themen-startkonto">{{ texte.startkonto }}</p>
    } @else if (stimme) {
      <app-themen-auswahl [themen]="liste" [gewaehlt]="gewaehlt" beschriftung="Deine Themen zu dieser Aussage" [immerOffen]="true"
                          (gewaehltChange)="waehlen($event)"></app-themen-auswahl>
      <p class="stimme-klein">{{ texte.hinweis }} {{ texte.regel }}</p>
      <button mat-stroked-button type="button" class="stimme-speichern" [disabled]="!geaendert || speichert"
              (click)="speichern()">{{ speichert ? texte.speichert : texte.speichern }}</button>
      @if (stimme.meine.length && !geaendert) {
        <p class="stimme-stand" role="status" data-testid="themen-andere">
          {{ texte.gespeichert }} {{ stimme.andere.length ? texte.andere(stimme.andere) : texte.niemand }}
        </p>
      }
    }
    @if (fehler) {
      <p class="stimme-fehler" role="alert">{{ fehler }}</p>
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .stimme-klein,
      .stimme-stand,
      .stimme-fehler {
        margin: 6px 0;
        font-size: var(--schrift-meta);
      }
      .stimme-klein {
        color: var(--text-leise);
      }
      .stimme-fehler {
        color: var(--fehler);
      }
      .stimme-speichern {
        min-height: 44px;
      }
    `,
  ],
})
export class ThemenStimmeComponent implements OnInit {
  @Input({ required: true }) statementId!: string;
  @Input() liste: Thema[] = [];
  /** Die Themen, die die Aussage nach dem Speichern hat. */
  @Output() themenChange = new EventEmitter<Thema[]>();

  private readonly themenService = inject(ThemenService);
  private readonly einwilligung = inject(Art9EinwilligungZustand);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly texte = THEMEN_STIMME_TEXTE;
  stimme: ThemenStimme | null = null;
  gewaehlt: string[] = [];
  speichert = false;
  fehler: string | null = null;

  /** Ob die Auswahl von der gespeicherten Wahl abweicht. */
  get geaendert(): boolean {
    const meine = this.stimme?.meine ?? [];
    return meine.length !== this.gewaehlt.length || this.gewaehlt.some((s) => !meine.includes(s));
  }

  ngOnInit(): void {
    this.themenService
      .stimme(this.statementId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (antwort) => this.uebernehmen(antwort.stimme ?? null),
        error: () => {
          this.fehler = this.texte.ladeFehler;
          this.cdr.markForCheck();
        },
      });
  }

  waehlen(schluessel: string[]): void {
    this.gewaehlt = schluessel;
  }

  speichern(): void {
    this.speichert = true;
    this.fehler = null;
    this.themenService
      .abstimmen(this.statementId, this.gewaehlt)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (antwort) => {
          this.speichert = false;
          this.uebernehmen(antwort.stimme ?? null);
          this.themenChange.emit(antwort.themen);
        },
        error: (grund: unknown) => {
          this.speichert = false;
          if (grund instanceof HttpErrorResponse && grund.status === 403) {
            this.einwilligung.hinweisZeigen();
          } else {
            this.fehler = THEMEN_NICHT_GESPEICHERT;
          }
          this.cdr.markForCheck();
        },
      });
  }

  private uebernehmen(stimme: ThemenStimme | null): void {
    this.stimme = stimme;
    this.gewaehlt = stimme?.meine ?? [];
    this.cdr.markForCheck();
  }
}
