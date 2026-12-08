import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogModule, MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { SPERRGRUENDE, SperrgrundWert } from '../../shared/sperrgruende';

/** Der Satz, um den es geht, damit vor der Entscheidung gelesen werden kann. */
export interface AusDemFeedDialogDaten {
  satz: string;
}

/**
 * Satz-Feed: „Aus dem Feed nehmen“ fragt den Grund ab. Die Autorin liest ihn am Satz mit
 * ihren Rechtsbehelfen (Art. 17 DSA, Jura 08.12.2026); ohne Grund nimmt der Dialog nichts heraus.
 * Ergebnis: der Sperrgrund, beim Abbrechen undefined.
 */
@Component({
  selector: 'app-aus-dem-feed-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatSelectModule],
  template: `
    <h2 mat-dialog-title>Aus dem Feed nehmen</h2>
    <div mat-dialog-content>
      <p class="satz">„{{ daten.satz }}“</p>
      <p>
        Der Satz erscheint dann nie mehr auf der Startseite, auch nicht nach einer neuen Freigabe.
        Im Fangkorb bleibt er.
      </p>
      <p class="hinweis">Die Autorin liest den Grund an ihrem Satz, mit ihren Möglichkeiten, dagegen vorzugehen.</p>
      <mat-form-field appearance="outline" class="volle-breite">
        <mat-label>Grund</mat-label>
        <mat-select [(ngModel)]="grund" required data-testid="aus-dem-feed-grund">
          <mat-option *ngFor="let g of sperrgruende" [value]="g.value">{{ g.label }}</mat-option>
        </mat-select>
      </mat-form-field>
    </div>
    <div mat-dialog-actions align="end">
      <button mat-button type="button" (click)="abbrechen()">Abbrechen</button>
      <button mat-raised-button color="warn" type="button" [disabled]="!grund" (click)="bestaetigen()"
              data-testid="aus-dem-feed-bestaetigen">Aus dem Feed nehmen</button>
    </div>
  `,
  styles: [
    `
      .volle-breite { width: 100%; }
      .satz { font-weight: 500; overflow-wrap: anywhere; }
      .hinweis { color: var(--text-leise); }
    `,
  ],
})
export class AusDemFeedDialogComponent {
  readonly sperrgruende = SPERRGRUENDE;
  grund: SperrgrundWert | null = null;

  constructor(
    private dialogRef: MatDialogRef<AusDemFeedDialogComponent, SperrgrundWert>,
    @Inject(MAT_DIALOG_DATA) public daten: AusDemFeedDialogDaten,
  ) {}

  bestaetigen(): void {
    if (this.grund) {
      this.dialogRef.close(this.grund);
    }
  }

  abbrechen(): void {
    this.dialogRef.close();
  }
}
