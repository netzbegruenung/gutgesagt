import { Component, ViewChild, computed, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatMenu, MatMenuModule } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';

import { AuthService } from '../../../auth/auth.service';
import { EINWILLIGUNG_PFAD } from '../../../services/art9-einwilligung.service';
import { profilbildDialogOeffnen } from '../../profilbild/profilbild-dialog.component';
import { DATENSCHUTZ_EINSTELLUNGEN } from '../../fangkorb-texte';
import { KONTO_LOESCHEN_ANKER } from '../../../einwilligung/konto-loeschen.service';
import { kontoAngaben, kontoVerwaltenUrl } from '../../../auth/konto-angaben';
import { KontoZeileComponent } from '../konto-zeile/konto-zeile.component';

/**
 * Das Profilmenü am Profilbild, Desktop und mobil (Navigation Variante 3, 22.11.2026):
 * nur noch das eigene Konto. Oben steht, mit welchem Konto man angemeldet ist (13.12.2026). Die Ziele (Einwerfen, Fangkorb, Meine Beiträge) stehen
 * sichtbar im Kopf bzw. in der unteren Leiste, Hilfe und Co. unter „Mehr“.
 *
 * Der Auslöser sitzt beim Aufrufer: `<app-konto-menue #konto>` und
 * `[matMenuTriggerFor]="konto.menue"`.
 */
@Component({
  selector: 'app-konto-menue',
  standalone: true,
  imports: [MatIconModule, MatMenuModule, KontoZeileComponent],
  template: `
    <mat-menu #menue="matMenu" xPosition="before" class="konto-menue"
              [aria-describedby]="angaben() ? kopfId : ''">
      <!-- Wer angemeldet ist: Text, kein Eintrag; ein Klick darauf schließt das Menü nicht. Pfeiltasten
           springen nur zwischen Einträgen, deshalb beschreibt der Kopf das Menü (aria-describedby). -->
      @if (angaben(); as a) {
        <div class="konto-kopf" role="none" [id]="kopfId" data-testid="konto-kopf" (click)="$event.stopPropagation()">
          <app-konto-zeile [angaben]="a"></app-konto-zeile>
        </div>
      }
      @if (verwaltenUrl(); as url) {
        <a mat-menu-item class="profilmenue-eintrag" data-testid="konto-verwalten-eintrag"
           [href]="url" target="_blank" rel="noopener">
          <mat-icon aria-hidden="true">manage_accounts</mat-icon>
          <span>Konto verwalten<mat-icon class="neues-fenster" aria-hidden="true">open_in_new</mat-icon><span class="cdk-visually-hidden"> (öffnet ein neues Fenster)</span></span>
        </a>
      }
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
      .konto-kopf {
        max-width: 280px;
        padding: 12px 16px 10px;
        border-bottom: 1px solid var(--feldrand);
        margin-bottom: 4px;
        cursor: default;
      }
      .neues-fenster {
        width: 16px;
        height: 16px;
        font-size: 16px;
        margin: 0 0 0 6px;
        vertical-align: middle;
      }
    `,
  ],
})
export class KontoMenueComponent {
  @ViewChild('menue', { static: true }) menue!: MatMenu;

  readonly datenschutzEinstellungen = DATENSCHUTZ_EINSTELLUNGEN;
  readonly kopfId = 'konto-kopf';
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly seite = inject(DOCUMENT);
  private readonly userInfo = toSignal(this.auth.userInfo$, { initialValue: null });
  readonly angaben = computed(() => kontoAngaben(this.userInfo()));
  readonly verwaltenUrl = computed(() => kontoVerwaltenUrl(this.seite, this.angaben()));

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
