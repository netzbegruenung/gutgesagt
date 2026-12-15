import { ChangeDetectorRef, Component, ElementRef, Inject, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  SUCH_RUECKMELDUNG_FREITEXT_MAX,
  SuchRueckmeldungKontext,
  SuchRueckmeldungService,
} from './such-rueckmeldung.service';

/** Bestätigungssatz unter dem Freitextfeld, Wortlaut Jura 30.11. (nicht ohne Jura ändern). */
export const SUCH_RUECKMELDUNG_DATENSCHUTZ_SATZ =
  'Wir speichern deine Suche, die gezeigten Treffer und deinen Text, um die Suche zu verbessern – ' +
  'ohne Konto, und deine IP-Adresse speichern wir dafür nicht. Bitte keine Namen oder Daten anderer ' +
  'und nichts, woran man dich erkennt.';

export const SUCH_RUECKMELDUNG_DANKE = 'Danke, das hilft uns, die Suche zu verbessern.';

/**
 * Kleine Bestätigung zur Suchrückmeldung (GLOSSARY.md): optional ein kurzer Text, ein
 * Satz zum Datenschutz, „Senden“. Danach der Dank in einer Live-Region. Ohne Konto
 * möglich; was die Seite gezeigt hat, bringt der Kontext mit.
 */
@Component({
  selector: 'app-such-rueckmeldung-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  template: `
    <h2 mat-dialog-title>{{ titel }}</h2>
    <mat-dialog-content>
      <div aria-live="polite" class="status-region">
        <p *ngIf="gesendet" class="danke" role="status" data-testid="such-rueckmeldung-danke">{{ danke }}</p>
      </div>
      <ng-container *ngIf="!gesendet">
        <p class="frage">{{ frage }}</p>
        <mat-form-field appearance="outline" class="feld">
          <mat-label>Was hast du gesucht? (optional)</mat-label>
          <input matInput
                 name="freitext"
                 [(ngModel)]="freitext"
                 [maxlength]="freitextMax"
                 autocomplete="off"
                 data-testid="such-rueckmeldung-freitext"
                 (keydown.enter)="senden()" />
          <mat-hint align="end">{{ freitext.length }} / {{ freitextMax }}</mat-hint>
        </mat-form-field>
        <p class="hinweis" data-testid="such-rueckmeldung-datenschutz">{{ datenschutzSatz }}</p>
        <p *ngIf="fehler" class="fehler" role="alert">{{ fehler }}</p>
      </ng-container>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <ng-container *ngIf="!gesendet; else schliessenKnopf">
        <button mat-button type="button" data-testid="such-rueckmeldung-abbrechen" (click)="schliessen()">Abbrechen</button>
        <button mat-raised-button class="dark-green-button" type="button" data-testid="such-rueckmeldung-senden"
                [disabled]="sendet" (click)="senden()">
          {{ sendet ? 'Wird gesendet …' : 'Senden' }}
        </button>
      </ng-container>
      <ng-template #schliessenKnopf>
        <button #schliessenKnopfEl mat-raised-button class="dark-green-button" type="button"
                data-testid="such-rueckmeldung-schliessen" (click)="schliessen()">Schließen</button>
      </ng-template>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .feld {
        width: 100%;
      }
      .frage {
        margin-top: 0;
      }
      .hinweis {
        font-size: var(--schrift-meta);
        color: var(--text-leise);
      }
      .fehler {
        color: var(--fehler);
      }
      .danke {
        font-size: 1rem;
        margin: 0;
      }
      /* Fingerfreundlich am Handy (WCAG 2.5.8): Knöpfe mindestens 44 px hoch */
      mat-dialog-actions button {
        min-height: 44px;
      }
    `,
  ],
})
export class SuchRueckmeldungDialogComponent {
  readonly freitextMax = SUCH_RUECKMELDUNG_FREITEXT_MAX;
  readonly datenschutzSatz = SUCH_RUECKMELDUNG_DATENSCHUTZ_SATZ;
  readonly danke = SUCH_RUECKMELDUNG_DANKE;

  @ViewChild('schliessenKnopfEl', { read: ElementRef }) private schliessenKnopfEl?: ElementRef<HTMLButtonElement>;

  freitext = '';
  sendet = false;
  gesendet = false;
  fehler: string | null = null;

  constructor(
    public dialogRef: MatDialogRef<SuchRueckmeldungDialogComponent, boolean>,
    private service: SuchRueckmeldungService,
    @Inject(MAT_DIALOG_DATA) public kontext: SuchRueckmeldungKontext,
    private cdr: ChangeDetectorRef,
  ) {}

  /** Ein Treffer markiert oder „nichts passend“. */
  get einTreffer(): boolean {
    return this.kontext.markierter_treffer !== null;
  }

  get titel(): string {
    return this.einTreffer ? 'Passt nicht zu deiner Suche?' : 'Nichts Passendes dabei?';
  }

  get frage(): string {
    return this.einTreffer
      ? 'Sag uns, dass dieser Treffer nicht zu deiner Suche passt. Ein paar Worte dazu helfen, müssen aber nicht sein.'
      : 'Sag uns, dass nichts Passendes dabei war. Ein paar Worte dazu helfen, müssen aber nicht sein.';
  }

  senden(): void {
    if (this.sendet || this.gesendet) {
      return;
    }
    this.sendet = true;
    this.fehler = null;
    this.service.senden({ ...this.kontext, freitext: this.freitext.trim() || null }).subscribe({
      next: () => {
        this.sendet = false;
        this.gesendet = true;
        // Der Senden-Knopf ist weg: Fokus auf "Schließen", der Dank steht in der Live-Region
        this.cdr.detectChanges();
        this.schliessenKnopfEl?.nativeElement.focus();
      },
      error: (error) => {
        this.sendet = false;
        this.fehler =
          error?.status === 429
            ? 'Gerade kamen sehr viele Rückmeldungen an. Bitte versuch es in ein paar Minuten noch einmal.'
            : error?.status === 409
              ? 'Rückmeldungen zur Suche sind gerade abgeschaltet. Über „Feedback“ erreichst du uns weiter.'
              : 'Deine Rückmeldung wurde nicht gesendet. Bitte versuch es noch einmal.';
      },
    });
  }

  schliessen(): void {
    this.dialogRef.close(this.gesendet);
  }
}

/** Öffnet die Bestätigung; das Ergebnis ist true, wenn gesendet wurde. */
export function suchRueckmeldungOeffnen(
  dialog: MatDialog,
  kontext: SuchRueckmeldungKontext,
): MatDialogRef<SuchRueckmeldungDialogComponent, boolean> {
  return dialog.open(SuchRueckmeldungDialogComponent, {
    width: '480px',
    maxWidth: '95vw',
    // Nicht ins Textfeld: am Handy verdeckte die Tastatur sonst Datenschutzsatz und "Senden"
    autoFocus: 'dialog',
    restoreFocus: true,
    data: kontext,
  });
}
