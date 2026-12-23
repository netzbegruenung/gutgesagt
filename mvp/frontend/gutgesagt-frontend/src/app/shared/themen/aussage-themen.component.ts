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
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import { catchError, distinctUntilChanged, filter, map, switchMap, take } from 'rxjs/operators';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AuthService } from '../../auth/auth.service';
import { Thema } from '../../services/dtos/themenDtos';
import { AussageMitThemenFeld, ThemenService, schluesselVon } from '../../services/themen.service';
import { ThemenAuswahlComponent } from './themen-auswahl.component';
import { ThemenStimmeComponent } from './themen-stimme.component';
import { THEMEN_GEMEINSAM } from './themen-stimme-texte';
import { FunktionenService } from '../../services/funktionen.service';
import { THEMEN_NICHT_GESPEICHERT } from './themen-meldung';

let naechsteId = 0;

/**
 * Die Themen einer Aussage als Marken, mit „Themen ändern“ bzw. „Themen zuordnen“ fuer
 * Angemeldete, auf der Ergebnisseite, unter einem Beitrag auf /beitrag/:id, im
 * Beitragsformular bei einer vorhandenen Aussage, auf „Gespeichert“ und in „Beitrag
 * ändern“. Bedienung
 * wie in „Hier fehlt eine Antwort“: Der Umschalter klappt die Themenauswahl auf, jeder
 * Klick speichert gleich (ThemenService.aendern), ein Spinner zeigt das Speichern.
 * Abgemeldete sehen nur die Marken; ohne Themen zeigt die Komponente ihnen nichts.
 * Sind die Themen unbekannt (Nachschlagen gescheitert), uebergibt die Seite keine Aussage:
 * Ein Klick auf „Themen zuordnen“ ersetzte sonst die vorhandenen.
 * Mit „Themen gemeinsam zuordnen“ öffnet der Umschalter für alle außer Admins die eigene
 * Wahl (app-themen-stimme); die Marken zeigen weiter, was gilt. Nach dem Schalter fragt die
 * Komponente erst beim Aufklappen.
 */
@Component({
  selector: 'app-aussage-themen',
  standalone: true,
  imports: [CommonModule, MatProgressSpinnerModule, ThemenAuswahlComponent, ThemenStimmeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *ngIf="aussage as a">
      <div class="aussage-themen" *ngIf="a.themen.length || bearbeitbar || listeFehlt">
        <span *ngIf="a.themen.length" class="marken" role="list" aria-label="Themen">
          <span *ngFor="let thema of a.themen" class="thema-marke" role="listitem"><img *ngIf="thema.motiv" class="thema-motiv" [src]="thema.motiv" alt="" aria-hidden="true" width="16" height="16">{{ thema.name }}</span>
        </span>
        <!-- Haelt dem Umschalter den Platz, bis die Liste da ist: Sonst rutscht alles darunter -->
        <span *ngIf="listeFehlt" class="themen-platz" aria-hidden="true">{{ a.themen.length ? 'Themen ändern' : 'Themen zuordnen' }}</span>
        <button *ngIf="bearbeitbar" type="button" class="themen-umschalter"
                [attr.aria-expanded]="offen" [attr.aria-controls]="offen ? id : null"
                (click)="umschalten()">{{ a.themen.length ? 'Themen ändern' : 'Themen zuordnen' }}</button>
        <mat-spinner *ngIf="speichert" class="themen-speichert" diameter="16"
                     aria-label="Themen werden gespeichert"></mat-spinner>
      </div>
      <div *ngIf="offen && bearbeitbar && alsStimme === true" class="themen-bearbeiten" [id]="id">
        <app-themen-stimme [statementId]="a.statement_id" [liste]="liste" (themenChange)="gilt(a, $event)"></app-themen-stimme>
      </div>
      <div *ngIf="offen && bearbeitbar && alsStimme === false" class="themen-bearbeiten" [id]="id">
        <app-themen-auswahl [themen]="liste" [gewaehlt]="gewaehlt"
                            beschriftung="Themen dieser Aussage" [immerOffen]="true"
                            (gewaehltChange)="setzen(a, $event)"></app-themen-auswahl>
        <p *ngIf="fehler" class="themen-fehler" role="alert">{{ fehler }}</p>
      </div>
      <span class="visually-hidden" aria-live="polite">{{ ansage }}</span>
    </ng-container>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .aussage-themen,
      .marken {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }

      /* Wie in „Hier fehlt eine Antwort“: ruhig im Hellgruen der Auswahl, 8,2:1 hell, 11,8:1 dunkel */
      .thema-marke {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: var(--schrift-meta);
        line-height: 1.3;
        padding: 3px 10px;
        border-radius: 999px;
        background: var(--primaer-tint);
        color: var(--akzent-schrift);
      }

      /* Nebenaktion: leise, aber als Link erkennbar (unterstrichen) */
      .themen-umschalter,
      .themen-platz {
        box-sizing: border-box;
        min-height: 44px; /* Tippziel 44 px (WCAG 2.5.5), auch im Formular und im Dialog */
        border: none;
        background: none;
        padding: 2px 0;
        font: inherit;
        font-size: var(--schrift-link);
        color: var(--text-leise);
        text-decoration: underline;
        text-underline-offset: 3px;
        cursor: pointer;
      }

      .themen-platz {
        visibility: hidden;
      }

      .themen-umschalter:hover {
        color: var(--text);
      }

      .themen-umschalter:focus-visible {
        outline: 2px solid var(--akzent-tanne);
        outline-offset: 2px;
      }

      .themen-bearbeiten {
        margin-top: 8px;
      }

      .themen-fehler {
        margin: 4px 0 0;
        font-size: var(--schrift-meta);
        color: var(--fehler);
      }
    `,
  ],
})
export class AussageThemenComponent implements OnInit, OnChanges {
  /** Die Aussage mit ihren Themen; die Komponente aendert `themen` beim Speichern. */
  @Input() aussage: AussageMitThemenFeld | null = null;
  /**
   * Die Themen, die die Aussage jetzt zeigt: gleich nach dem Klick und noch einmal, wenn
   * alles gespeichert ist (nach einem Fehler der Stand davor). Die Ergebnisseite zieht
   * damit ihren Themenfilter nach, ohne neue Suche.
   */
  @Output() themenChange = new EventEmitter<Thema[]>();

  liste: Thema[] = [];
  private listeDa = false;
  angemeldet = false;
  private admin = false;
  /** Die eigene Wahl statt direkt zu setzen; null, bis der Schalter bekannt ist. */
  alsStimme: boolean | null = null;
  private readonly funktionen = inject(FunktionenService);
  offen = false;
  speichert = false;
  fehler: string | null = null;
  /** Fuer Screenreader, wenn alles gespeichert ist. */
  ansage = '';
  readonly id = `aussage-themen-${naechsteId++}`;

  constructor(
    private themenService: ThemenService,
    private authService: AuthService,
    private cdr: ChangeDetectorRef,
    private destroyRef: DestroyRef,
  ) {}

  /** Eine andere Aussage (neue Suche) beginnt zugeklappt, ohne Fehler und Spinner der vorigen. */
  ngOnChanges(changes: SimpleChanges): void {
    const vorher = changes['aussage']?.previousValue as AussageMitThemenFeld | null | undefined;
    if (vorher && vorher.statement_id !== this.aussage?.statement_id) {
      this.offen = false;
      this.fehler = null;
      this.speichert = false;
      this.ansage = '';
    }
  }

  gilt(aussage: AussageMitThemenFeld, themen: Thema[]): void {
    aussage.themen = themen;
    this.themenChange.emit(themen);
    this.cdr.markForCheck();
  }

  ngOnInit(): void {
    this.authService.userInfo$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((info) => {
      this.admin = !!info?.isAdmin;
      this.cdr.markForCheck();
    });
    const angemeldet$ = this.authService.userInfo$.pipe(
      map((info) => !!info?.isAuthenticated),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    );
    angemeldet$.subscribe((angemeldet) => {
      this.angemeldet = angemeldet;
      this.cdr.markForCheck();
    });
    // Die Liste braucht nur, wer zuordnet: Abgemeldeten antwortet das BFF auf
    // /api/v1/statement/themen mit 401, und das fuehrte Besucher von der Ergebnisseite
    // auf /login. Deshalb erst nach dem Anmelden laden, bei jedem Anmelden neu: Scheiterte
    // ein Versuch (etwa still mit 401 bei abgelaufener Sitzung), kommt die Liste mit dem
    // naechsten Anmelden, ohne die Seite neu zu laden. Gelungen liegt sie im Dienst bereit.
    angemeldet$
      .pipe(
        filter((angemeldet) => angemeldet),
        switchMap(() => this.themenService.liste().pipe(catchError(() => of([] as Thema[])))),
      )
      .subscribe((liste) => {
        this.liste = liste;
        this.listeDa = true;
        this.cdr.markForCheck();
      });
  }

  /** Angemeldet, aber die Liste laedt noch. */
  get listeFehlt(): boolean {
    return this.angemeldet && !this.listeDa;
  }

  /** Zuordnen nur angemeldet und mit geladener Liste. */
  get bearbeitbar(): boolean {
    return this.angemeldet && this.liste.length > 0;
  }

  /** Die gewaehlten Schluessel, als dasselbe Array, solange sich die Themen nicht aendern. */
  get gewaehlt(): string[] {
    const themen = this.aussage?.themen ?? [];
    if (themen !== this.zuletztThemen) {
      this.zuletztThemen = themen;
      this.zuletztSchluessel = schluesselVon(themen);
    }
    return this.zuletztSchluessel;
  }
  private zuletztThemen: Thema[] | null = null;
  private zuletztSchluessel: string[] = [];

  umschalten(): void {
    this.fehler = null;
    this.offen = !this.offen;
    if (!this.offen) {
      return;
    }
    // Admins setzen weiter direkt (Redaktion)
    if (this.admin) {
      this.alsStimme = false;
      return;
    }
    this.funktionen
      .stand$(THEMEN_GEMEINSAM)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((an) => {
        this.alsStimme = an === true;
        this.cdr.markForCheck();
      });
  }

  setzen(aussage: AussageMitThemenFeld, schluessel: string[]): void {
    this.fehler = null;
    this.speichert = true;
    this.ansage = '';
    this.themenService.aendern(
      aussage,
      schluessel,
      this.liste,
      () => (this.fehler = THEMEN_NICHT_GESPEICHERT),
      (offen) => {
        // Nur fuer die angezeigte Aussage: Eine Antwort zur vorigen setzt hier nichts
        if (aussage !== this.aussage) {
          return;
        }
        this.speichert = offen > 0;
        if (offen === 0) {
          if (!this.fehler) {
            this.ansage = 'Themen gespeichert.';
          }
          this.themenChange.emit(aussage.themen);
        }
        this.cdr.markForCheck();
      },
    );
    this.themenChange.emit(aussage.themen);
  }
}
