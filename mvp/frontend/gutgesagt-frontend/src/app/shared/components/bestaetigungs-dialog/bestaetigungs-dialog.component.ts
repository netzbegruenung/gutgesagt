import { Component, Inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';

export interface BestaetigungsDialogDaten {
  titel: string;
  text: string;
  ja: string;
  nein: string;
  /** Endgueltige Folgen (etwa Entfernen): "ja" im Warnstil (Material warn, #c62828 mit Weiss, 5,6:1). */
  warnung?: boolean;
  /** Ein Link unter dem Text, öffnet in neuem Tab (die Rückfrage bleibt offen). */
  link?: { text: string; pfad: string; fragment?: string };
}

/** Eine Rueckfrage mit zwei Knoepfen; schliesst mit true nur bei "ja". */
@Component({
  standalone: true,
  selector: 'app-bestaetigungs-dialog',
  imports: [MatDialogModule, MatButtonModule, RouterLink],
  template: `
    <h2 mat-dialog-title>{{ daten.titel }}</h2>
    <mat-dialog-content>
      <p>{{ daten.text }}</p>
      @if (daten.link; as link) {
        <p><a [routerLink]="link.pfad" [fragment]="link.fragment" target="_blank" rel="noopener"
              data-testid="bestaetigung-link">{{ link.text }}<span class="visually-hidden"> (öffnet in neuem Tab)</span></a></p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [mat-dialog-close]="false">{{ daten.nein }}</button>
      <button mat-flat-button type="button" class="bestaetigen" [class.bestaetigen--warnung]="daten.warnung"
              [color]="daten.warnung ? 'warn' : undefined" [mat-dialog-close]="true">{{ daten.ja }}</button>
    </mat-dialog-actions>
  `,
  styles: [`
    .bestaetigen:not(.bestaetigen--warnung) {
      background-color: var(--primaer);
      color: white;
    }
  `],
})
export class BestaetigungsDialogComponent {
  constructor(@Inject(MAT_DIALOG_DATA) public daten: BestaetigungsDialogDaten) {}
}
