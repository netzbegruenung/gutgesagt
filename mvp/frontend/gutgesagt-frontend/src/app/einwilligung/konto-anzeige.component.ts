import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { AuthService } from '../auth/auth.service';
import { kontoAngaben, kontoVerwaltenUrl } from '../auth/konto-angaben';
import { KontoZeileComponent } from '../shared/components/konto-zeile/konto-zeile.component';

/**
 * Das eigene Konto auf den Datenschutz-Einstellungen, über „Konto löschen“ (13.12.2026):
 * mit welchem Konto man angemeldet ist und, sofern der Anmeldedienst bekannt ist, der Weg zu
 * seiner Kontoverwaltung (Passwort, Mail-Adresse mit Bestätigung). Stiller Inhalt, meldet sich nicht auf der
 * Bühne an.
 */
@Component({
  selector: 'app-konto-anzeige',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, KontoZeileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (angaben(); as a) {
      <section class="konto-anzeige" aria-label="Dein Konto" data-testid="konto-anzeige">
        <mat-icon class="konto-anzeige-symbol" aria-hidden="true">account_circle</mat-icon>
        <app-konto-zeile [angaben]="a"></app-konto-zeile>
        @if (verwaltenUrl(); as url) {
          <a mat-stroked-button class="konto-anzeige-knopf" data-testid="konto-verwalten"
             [href]="url" target="_blank" rel="noopener">
            Konto verwalten
            <mat-icon iconPositionEnd aria-hidden="true">open_in_new</mat-icon>
            <span class="cdk-visually-hidden">(öffnet ein neues Fenster)</span>
          </a>
        }
      </section>
    }
  `,
  styles: [
    `
      :host {
        display: block;
        max-width: 640px;
        margin: 0 auto 16px;
      }
      .konto-anzeige {
        display: grid;
        grid-template-columns: 32px minmax(0, 1fr) auto;
        align-items: center;
        gap: 4px 12px;
        padding: var(--spacing-sm) var(--spacing-md);
        border: 1px solid var(--feldrand);
        border-radius: var(--border-radius-medium);
        background: var(--flaeche);
      }
      @media (max-width: 479px) {
        .konto-anzeige {
          grid-template-columns: 32px minmax(0, 1fr);
        }
        .konto-anzeige-knopf {
          grid-column: 2;
          justify-self: start;
        }
      }
      .konto-anzeige-symbol {
        width: 32px;
        height: 32px;
        font-size: 32px;
        color: var(--text-leise, var(--text));
      }
      .konto-anzeige-knopf {
        min-height: 44px;
      }
    `,
  ],
})
export class KontoAnzeigeComponent {
  private readonly auth = inject(AuthService);
  private readonly seite = inject(DOCUMENT);
  private readonly userInfo = toSignal(this.auth.userInfo$, { initialValue: null });
  readonly angaben = computed(() => kontoAngaben(this.userInfo()));
  readonly verwaltenUrl = computed(() => kontoVerwaltenUrl(this.seite, this.angaben()));
}
