import { Component, ViewChild, inject } from '@angular/core';
import { Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatMenu, MatMenuModule } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';

import { AuthService } from '../../../auth/auth.service';
import { EINWILLIGUNG_PFAD } from '../../../services/art9-einwilligung.service';
import { profilbildDialogOeffnen } from '../../profilbild/profilbild-dialog.component';
import { DATENSCHUTZ_EINSTELLUNGEN } from '../../fangkorb-texte';
import { KONTO_LOESCHEN_ANKER } from '../../../einwilligung/konto-loeschen.service';

/**
 * Das Profilmenü am Profilbild, Desktop und mobil (Navigation Variante 3, 22.11.2026):
 * nur noch das eigene Konto. Die Ziele (Einwerfen, Fangkorb, Meine Beiträge) stehen
 * sichtbar im Kopf bzw. in der unteren Leiste, Hilfe und Co. unter „Mehr“.
 *
 * Der Auslöser sitzt beim Aufrufer: `<app-konto-menue #konto>` und
 * `[matMenuTriggerFor]="konto.menue"`.
 */
@Component({
  selector: 'app-konto-menue',
  standalone: true,
  imports: [MatIconModule, MatMenuModule],
  template: `
    <mat-menu #menue="matMenu" xPosition="before" class="konto-menue">
      <button mat-menu-item type="button" class="profilmenue-eintrag" (click)="profilbild()">
        <mat-icon aria-hidden="true">face</mat-icon>
        <span>Profilbild wählen</span>
      </button>
      <button mat-menu-item type="button" class="profilmenue-eintrag" (click)="einwilligung()">
        <mat-icon aria-hidden="true">fact_check</mat-icon>
        <span>{{ datenschutzEinstellungen }}</span>
      </button>
      <!-- Konto löschen (App-Stores 09.12.2026): leicht zu finden, führt zur Karte mit Rückfrage -->
      <button mat-menu-item type="button" class="profilmenue-eintrag" data-testid="konto-loeschen-eintrag" (click)="kontoLoeschen()">
        <mat-icon aria-hidden="true">person_remove</mat-icon>
        <span>Konto löschen</span>
      </button>
      <button mat-menu-item type="button" class="profilmenue-eintrag" (click)="abmelden()">
        <mat-icon aria-hidden="true">logout</mat-icon>
        <span>Abmelden</span>
      </button>
    </mat-menu>
  `,
  styles: [
    `
      :host {
        display: contents;
      }
    `,
  ],
})
export class KontoMenueComponent {
  @ViewChild('menue', { static: true }) menue!: MatMenu;

  readonly datenschutzEinstellungen = DATENSCHUTZ_EINSTELLUNGEN;
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  profilbild(): void {
    profilbildDialogOeffnen(this.dialog);
  }

  einwilligung(): void {
    this.router.navigate([EINWILLIGUNG_PFAD]);
  }

  kontoLoeschen(): void {
    this.router.navigate([EINWILLIGUNG_PFAD], { fragment: KONTO_LOESCHEN_ANKER });
  }

  abmelden(): void {
    this.auth.logout();
  }
}
