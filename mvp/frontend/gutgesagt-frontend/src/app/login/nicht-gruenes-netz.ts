import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/**
 * Hinweis an den Stellen, an denen man sich anmeldet (01.12.2026): Viele Mitglieder versuchen es
 * hier mit dem Login des Grünen Netzes der Partei. Wortlaut Maintainer 22.12.2026; derselbe steht im
 * Login-Theme (`keycloak-theme/gutgesagt/login`, gutgesagtNichtGruenesNetz*). Nur hier ändern.
 */
export const NICHT_GRUENES_NETZ = {
  titel: 'Netzbegrünung ist nicht das Grüne Netz.',
  satz: 'Eigener Verein, eigenes Konto: Dein Grünes-Netz-Passwort gilt hier nicht.',
} as const;

/** Der Hinweis als ruhiger Kasten, hell und dunkel gleich. */
@Component({
  selector: 'app-nicht-gruenes-netz',
  standalone: true,
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="nicht-gruenes-netz" role="note" data-testid="nicht-gruenes-netz">
      <mat-icon class="nicht-gruenes-netz-icon" aria-hidden="true">info_outline</mat-icon>
      <div class="nicht-gruenes-netz-text">
        <strong class="nicht-gruenes-netz-titel">{{ T.titel }}</strong>
        <span class="nicht-gruenes-netz-satz">{{ T.satz }}</span>
      </div>
    </div>
  `,
  styles: [
    `
      :host { display: block; box-sizing: border-box; width: 100%; max-width: var(--breite-schmal, 720px); margin: 8px auto 0; }
      .nicht-gruenes-netz {
        display: flex; align-items: flex-start; gap: 12px; padding: 12px 16px;
        border: 1px solid var(--feldrand); border-radius: 12px; background: var(--flaeche);
        color: var(--text); font-size: 15px; line-height: 1.45; text-align: left;
      }
      .nicht-gruenes-netz-icon { flex: none; width: 22px; height: 22px; font-size: 22px; color: var(--text-leise); }
      .nicht-gruenes-netz-text { display: flex; flex-direction: column; gap: 2px; }
      .nicht-gruenes-netz-titel { font-weight: 700; }
    `,
  ],
})
export class NichtGruenesNetzComponent {
  readonly T = NICHT_GRUENES_NETZ;
}
