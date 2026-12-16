import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Thema } from '../../services/dtos/themenDtos';
import { EinwurfService, HOECHSTENS_THEMEN_JE_EINWURF, ThemenErgebnis } from '../../services/einwurf.service';
import { ThemenService, schluesselVon } from '../../services/themen.service';
import { einwilligungFehlt } from '../../services/art9-einwilligung.service';
import { ThemenAuswahlComponent } from './themen-auswahl.component';
import { THEMEN_NICHT_GESPEICHERT } from './themen-meldung';

/**
 * Die Themen eines Einwurfs nachtraeglich aendern: in der Destillier-Ansicht direkt ueber
 * den Knoepfen, immer offen (Sebastian 16.12.: aufklappbar in der Mitte uebersah man sie),
 * und im Sheet „Themen ändern“ aus dem ⋮-Menue der Einwurf-Karte. Bedienung wie bei der Aussage (app-aussage-themen): Jeder Klick
 * speichert gleich, der Reihe nach in der Warteschlange des Dienstes
 * (EinwurfService.themenAendern), damit am Ende der letzte gilt und nichts verloren geht,
 * wenn die Komponente vorher verschwindet; ein Spinner zeigt das Speichern. Hoechstens zwei wie beim Einwerfen. Darf jede angemeldete Person, wie
 * das Destillieren (PUT /rawinput/{id}/themen).
 *
 * Die Marken zeigt der Kopf des Einwurfs selbst; hier steht nur die Auswahl, mit `titel`
 * darueber (im Sheet steht er im Kopf des Sheets).
 * Gemeldet wird jeder neue Stand (`themenChange`): gleich nach dem Klick und noch einmal,
 * wenn gespeichert ist (nach einem Fehler der Stand davor).
 */
@Component({
  selector: 'app-einwurf-themen',
  standalone: true,
  imports: [CommonModule, MatProgressSpinnerModule, ThemenAuswahlComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *ngIf="liste.length">
      <div class="einwurf-themen-kopf" *ngIf="titel || speichert">
        <span *ngIf="titel" class="themen-titel" aria-hidden="true">{{ titel }}</span>
        <mat-spinner *ngIf="speichert" class="themen-speichert" diameter="16"
                     aria-label="Themen werden gespeichert"></mat-spinner>
      </div>
      <div class="themen-bearbeiten">
        <app-themen-auswahl [themen]="liste" [gewaehlt]="gewaehlt" [hoechstens]="hoechstens"
                            beschriftung="Themen des Fundstücks"
                            [hinweisText]="erinnert ? KEIN_THEMA : null" [hinweisFehlt]="erinnert"
                            (gewaehltChange)="setzen($event)"></app-themen-auswahl>
        <p *ngIf="fehler" class="themen-fehler" role="alert">{{ fehler }}</p>
      </div>
    </ng-container>
    <span class="visually-hidden" aria-live="polite">{{ ansage }}</span>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .einwurf-themen-kopf {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .einwurf-themen-kopf {
        min-height: 24px;
        margin-bottom: 6px;
      }

      .themen-titel {
        font-weight: 600;
        color: var(--text);
      }

      .themen-fehler {
        margin: 4px 0 0;
        font-size: var(--schrift-meta);
        color: var(--fehler);
      }
    `,
  ],
})
export class EinwurfThemenComponent implements OnInit, OnChanges {
  @Input({ required: true }) einwurfId!: string;
  /** Die Themen des Einwurfs, wie er geladen ist. */
  @Input() themen: Thema[] = [];
  /** Sichtbare Ueberschrift ueber der Auswahl; ohne (im Sheet) keine. */
  @Input() titel: string | null = null;
  /**
   * Vor dem naechsten Schritt an ein fehlendes Thema erinnern (Typwahl): ohne Thema ein
   * goldener Hinweis statt der Grenze. Nur Hinweis, keine Pflicht.
   */
  @Input() erinnern = false;
  @Output() themenChange = new EventEmitter<Thema[]>();

  readonly hoechstens = HOECHSTENS_THEMEN_JE_EINWURF;
  readonly KEIN_THEMA = 'Noch kein Thema gewählt. Tipp an, worum es geht.';
  liste: Thema[] = [];
  speichert = false;
  fehler: string | null = null;
  ansage = '';
  /**
   * Ob seit dem Oeffnen etwas geaendert wurde, schon beim Klick: Das Sheet laedt danach die
   * Liste neu, wenn alles gespeichert ist (EinwurfService.themenGespeichert).
   */
  geaendert = false;

  /** Der zuletzt gespeicherte Stand; nach einem Fehler zeigt die Komponente ihn wieder. */
  private gespeichert: Thema[] = [];
  private zuletztThemen: Thema[] | null = null;
  private zuletztSchluessel: string[] = [];

  constructor(
    private einwurfService: EinwurfService,
    private themenService: ThemenService,
    private cdr: ChangeDetectorRef,
    private destroyRef: DestroyRef,
  ) {}

  /** Ein anderer Einwurf beginnt ohne Fehler, Spinner und Stand des vorigen. */
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['einwurfId'] && !changes['einwurfId'].firstChange) {
      this.fehler = null;
      this.ansage = '';
      this.speichert = false;
      this.gespeichert = this.themen;
    } else if (changes['themen'] && !this.speichert) {
      this.gespeichert = this.themen;
    }
  }

  ngOnInit(): void {
    // Ist die Liste nicht ladbar, fehlt die Auswahl; der Kopf zeigt die Themen trotzdem.
    this.themenService
      .liste()
      .pipe(
        catchError(() => of([] as Thema[])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((liste) => {
        this.liste = liste;
        this.cdr.markForCheck();
      });
  }

  /** Die Antwort auf einen Auftrag; eine zu einem vorigen Einwurf setzt hier nichts. */
  private beantwortet(einwurfId: string, { offen, themen, fehler }: ThemenErgebnis): void {
    if (einwurfId !== this.einwurfId) {
      return;
    }
    if (themen === null) {
      this.fehler = einwilligungFehlt(fehler)
        ? 'Dafür brauchst du die Zustimmung zu den Nutzungsbedingungen.'
        : THEMEN_NICHT_GESPEICHERT;
    } else {
      this.gespeichert = themen;
      // Der letzte Klick gilt: Ist er gespeichert, ist ein Fehler davor erledigt.
      if (offen === 0) {
        this.fehler = null;
      }
    }
    if (offen === 0) {
      this.speichert = false;
      if (!this.fehler) {
        this.ansage = 'Themen gespeichert.';
      }
      this.themenChange.emit(this.gespeichert);
    }
    this.cdr.markForCheck();
  }

  /** Die gewaehlten Schluessel, als dasselbe Array, solange sich die Themen nicht aendern. */
  get gewaehlt(): string[] {
    if (this.themen !== this.zuletztThemen) {
      this.zuletztThemen = this.themen;
      this.zuletztSchluessel = schluesselVon(this.themen);
    }
    return this.zuletztSchluessel;
  }

  /** Ob der Hinweis „Noch kein Thema“ steht. */
  get erinnert(): boolean {
    return this.erinnern && this.themen.length === 0;
  }

  setzen(schluessel: string[]): void {
    this.fehler = null;
    this.ansage = '';
    this.speichert = true;
    // Die Anzeige folgt sofort, damit ein zweiter schneller Klick auf dem ersten aufbaut.
    const jetzt = schluessel
      .map((s) => this.liste.find((t) => t.schluessel === s))
      .filter((t): t is Thema => t !== undefined);
    this.geaendert = true;
    this.themenChange.emit(jetzt);
    const einwurfId = this.einwurfId;
    this.einwurfService.themenAendern(einwurfId, schluessel, (ergebnis) => this.beantwortet(einwurfId, ergebnis));
  }
}
