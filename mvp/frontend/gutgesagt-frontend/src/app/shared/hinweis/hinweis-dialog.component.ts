import { Component, ElementRef, Inject, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialog, MatDialogModule, MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { FEEDBACK_TEXT_MAX, FeedbackService } from '../feedback/feedback.service';
import { meldeDialogOeffnen } from '../components/report-dialog/report-dialog.component';
import { HINWEIS_TEXTE } from './hinweis-texte';

export interface HinweisDialogDaten {
  /** Kennung des Beitrags oder der Aussage. */
  inhaltId: string;
  /** Registry-Schlüssel oder „statement“; geht an Feedback und Melde-Dialog. */
  inhaltTyp: string;
  /** „Passt nicht zu meiner Suche“ nur, wo es diese Rückmeldung gibt (Trefferseite). */
  unpassendAngeboten?: boolean;
  /**
   * Gleich „Fehler oder Idee zur Verbesserung“ mit diesem Text im Feld, etwa „Link geht nicht: …“
   * aus „Link kaputt?“ an einer Herkunft (17.12.2026). „Zurück“ führt weiter zur Wahl.
   */
  vorbelegt?: string;
}

/** Womit der Dialog schließt: „unpassend“ übernimmt die Seite (Suchrückmeldung). */
export type HinweisErgebnis = 'unpassend' | 'gemeldet' | 'gesendet' | undefined;

type Schritt = 'wahl' | 'text' | 'danke';

/**
 * „Hinweis geben“ (16.12.2026): EIN Eintrag an der Karte statt „Melden“ und „Passt nicht zu
 * meiner Suche“. Die Frage „Was ist los?“ führt zu
 * 1. „Fehler oder Idee“: Freitext als Feedback mit dem Inhalt (keine Meldung, keine Moderation),
 * 2. „Passt nicht zu meiner Suche“: die Suchrückmeldung der Trefferseite, nur dort,
 * 3. „Verstößt gegen Regeln oder Recht (melden)“: der Melde-Dialog (Art. 16 DSA), unverändert.
 */
@Component({
  selector: 'app-hinweis-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule],
  template: `
    <h2 mat-dialog-title>{{ t.frage }}</h2>
    <mat-dialog-content>
      <div *ngIf="schritt === 'wahl'" class="wahl" role="list">
        <div role="listitem">
          <button type="button" class="wahl-knopf hover-knopf" data-testid="hinweis-fehler" (click)="zuText()" cdkFocusInitial #erstesWahlfeld>
            <mat-icon aria-hidden="true">lightbulb</mat-icon><span>{{ t.fehlerOderIdee }}</span>
          </button>
        </div>
        <div role="listitem" *ngIf="daten.unpassendAngeboten">
          <button type="button" class="wahl-knopf hover-knopf" data-testid="hinweis-unpassend" (click)="schliessen('unpassend')">
            <mat-icon aria-hidden="true">search_off</mat-icon><span>{{ t.passtNicht }}</span>
          </button>
        </div>
        <div role="listitem">
          <button type="button" class="wahl-knopf hover-knopf" data-testid="hinweis-melden" (click)="melden()">
            <mat-icon aria-hidden="true">flag</mat-icon><span>{{ t.verstoss }}</span>
          </button>
        </div>
      </div>

      <form *ngIf="schritt === 'text'" class="text" (ngSubmit)="senden()">
        <mat-form-field appearance="outline" class="feld">
          <mat-label>{{ t.feldLabel }}</mat-label>
          <textarea matInput #feld name="text" [(ngModel)]="text" rows="4" [maxlength]="textMax"
                    [placeholder]="t.feldPlatzhalter" required></textarea>
        </mat-form-field>
        <p class="zum-meldeweg">
          {{ t.zumMeldeweg }}
          <button type="button" class="link-knopf" data-testid="hinweis-zum-meldeweg" (click)="melden()">{{ t.zumMeldewegLink }}</button>
        </p>
        <p class="leise">{{ t.datenHinweis }}
          <a [href]="t.datenHinweisZiel" target="_blank" rel="noopener" data-testid="hinweis-datenschutz">{{ t.datenHinweisLink }}<span class="visually-hidden"> (öffnet in neuem Tab)</span></a></p>
        <p *ngIf="fehler" class="fehler" role="alert">{{ fehler }}</p>
      </form>

      <p *ngIf="schritt === 'danke'" class="danke" role="status" tabindex="-1" #dank data-testid="hinweis-danke">
        <mat-icon aria-hidden="true">check_circle</mat-icon><span>{{ t.danke }}</span>
      </p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <ng-container *ngIf="schritt === 'text'">
        <button mat-button type="button" data-testid="hinweis-zurueck" (click)="zurueck()">Zurück</button>
        <button mat-raised-button class="dark-green-button" type="button" data-testid="hinweis-senden"
                [disabled]="!kannSenden" (click)="senden()">{{ sendet ? 'Wird gesendet …' : 'Senden' }}</button>
      </ng-container>
      <button *ngIf="schritt === 'wahl'" mat-button type="button" (click)="schliessen()">Abbrechen</button>
      <button *ngIf="schritt === 'danke'" mat-raised-button class="dark-green-button" type="button"
              (click)="schliessen('gesendet')">Schließen</button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .wahl { display: flex; flex-direction: column; gap: 8px; }
      .wahl-knopf {
        display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px;
        padding: 8px 12px; border: 1px solid var(--linie); border-radius: 8px;
        background: transparent; color: var(--text); font: inherit; text-align: left; cursor: pointer;
      }
      .wahl-knopf:focus-visible { outline: 2px solid var(--akzent-klee); outline-offset: 2px; }
      .wahl-knopf mat-icon { flex: none; color: var(--text-leise); }
      /* Platz fuer die Beschriftung des Umriss-Felds, sonst schneidet der Dialog sie oben ab */
      .text { padding-top: 8px; }
      .feld { width: 100%; }
      .zum-meldeweg { margin: 0 0 8px; }
      .link-knopf {
        display: inline; min-height: 24px; padding: 0; border: 0; background: none; font: inherit;
        color: var(--primaer-text); text-decoration: underline; cursor: pointer;
      }
      .link-knopf:focus-visible { outline: 2px solid var(--akzent-klee); outline-offset: 1px; }
      .leise { color: var(--text-leise); font-size: var(--schrift-meta); margin: 0; }
      .fehler { color: var(--fehler); }
      .danke { display: flex; align-items: center; gap: 8px; margin: 8px 0; }
      .danke mat-icon { flex: none; color: var(--primaer-text); }
    `,
  ],
})
export class HinweisDialogComponent {
  readonly t = HINWEIS_TEXTE;
  readonly textMax = FEEDBACK_TEXT_MAX;
  schritt: Schritt = 'wahl';
  text = '';
  sendet = false;
  fehler: string | null = null;

  // Fokus erst nach dem Zeichnen: Ein Fokus mitten in der Prüfung änderte das Formularfeld darin.
  @ViewChild('feld') set feld(element: ElementRef<HTMLTextAreaElement> | undefined) {
    if (element) setTimeout(() => element.nativeElement.focus());
  }

  @ViewChild('erstesWahlfeld') erstesWahlfeld?: ElementRef<HTMLButtonElement>;

  @ViewChild('dank') set dank(element: ElementRef<HTMLElement> | undefined) {
    // Formular und Knöpfe verschwinden: Der Fokus geht auf den Dank, damit er vorgelesen wird.
    if (element) setTimeout(() => element.nativeElement.focus());
  }

  constructor(
    private readonly dialogRef: MatDialogRef<HinweisDialogComponent, HinweisErgebnis>,
    @Inject(MAT_DIALOG_DATA) public readonly daten: HinweisDialogDaten,
    private readonly feedback: FeedbackService,
    private readonly dialog: MatDialog,
  ) {
    if (daten.vorbelegt) {
      this.text = daten.vorbelegt;
      this.schritt = 'text';
    }
  }

  get kannSenden(): boolean {
    return !this.sendet && this.text.trim().length > 0;
  }

  zuText(): void {
    this.fehler = null;
    this.schritt = 'text';
  }

  senden(): void {
    if (!this.kannSenden) {
      return;
    }
    this.sendet = true;
    this.fehler = null;
    this.feedback.hinweisSenden(this.text.trim(), this.daten.inhaltId, this.daten.inhaltTyp).subscribe({
      next: () => {
        this.sendet = false;
        this.schritt = 'danke';
      },
      error: (error) => {
        this.sendet = false;
        this.fehler = error?.status === 429 ? this.t.zuViele : this.t.fehler;
      },
    });
  }

  /**
   * Der Meldeweg (Art. 16 DSA): dieser Dialog geht zu, der Melde-Dialog erst danach auf. Öffnete er
   * im selben Moment, merkte er sich den verschwindenden Knopf dieses Dialogs als Rückkehrziel, und
   * der Fokus fiele nach dem Melden auf body statt zurück auf das ⋮-Menü der Karte.
   */
  melden(): void {
    const daten = { contentId: this.daten.inhaltId, contentType: this.daten.inhaltTyp };
    this.dialogRef.afterClosed().subscribe(() => meldeDialogOeffnen(this.dialog, daten));
    this.dialogRef.close('gemeldet');
  }

  /** Vom Freitext zurück zur Wahl; der Fokus geht auf die erste Wahl, nicht auf body. */
  zurueck(): void {
    this.schritt = 'wahl';
    setTimeout(() => this.erstesWahlfeld?.nativeElement.focus());
  }

  schliessen(ergebnis?: HinweisErgebnis): void {
    this.dialogRef.close(ergebnis);
  }
}

/** Öffnet „Hinweis geben“; schließt mit „unpassend“, wenn die Seite die Suchrückmeldung zeigen soll. */
export function hinweisDialogOeffnen(
  dialog: MatDialog,
  daten: HinweisDialogDaten,
  /** Wohin der Fokus danach geht, etwa der ⋮-Knopf: Der Menüeintrag, der den Dialog öffnet, ist dann weg. */
  fokusZurueck?: HTMLElement | null,
): MatDialogRef<HinweisDialogComponent, HinweisErgebnis> {
  const ref = dialog.open<HinweisDialogComponent, HinweisDialogDaten, HinweisErgebnis>(HinweisDialogComponent, {
    width: '480px',
    maxWidth: '95vw',
    data: daten,
    restoreFocus: !fokusZurueck,
  });
  if (fokusZurueck) {
    // Als Erstes nach dem Schließen: Ein Melde-Dialog, der danach aufgeht, merkt sich so den richtigen Knopf
    ref.afterClosed().subscribe(() => fokusZurueck.focus());
  }
  return ref;
}
