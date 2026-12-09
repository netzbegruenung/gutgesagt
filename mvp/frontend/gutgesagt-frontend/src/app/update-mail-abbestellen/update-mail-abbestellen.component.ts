import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';

import { environment } from '../../environments/environment';
import { EINWILLIGUNG_PFAD } from '../services/art9-einwilligung.service';
import { DATENSCHUTZ_EINSTELLUNGEN } from '../shared/fangkorb-texte';

type Zustand = 'laeuft' | 'abbestellt' | 'ungueltig' | 'fehler';

/**
 * Ziel des Abmeldelinks jeder Update-Mail (Jura-Akte 09.12.2026): abbestellen mit einem
 * Klick, ohne Anmeldung. Das Token steht hinter „#t=“ und geht so in kein
 * Zugriffsprotokoll der App; die Seite schickt es per POST und nimmt es danach aus der
 * Adresse. Ein GET meldet nie ab (RFC 8058). Ein Linkscanner, der die Seite samt Skript
 * ausführt, kann abbestellen; das ist hingenommen (ein falsches Nein schadet niemandem,
 * eine Bestätigungs-Rückfrage wäre ein zweiter Klick).
 */
@Component({
  selector: 'app-update-mail-abbestellen',
  standalone: true,
  imports: [CommonModule, RouterLink, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Kein <main>: die App-Hülle hat schon eines -->
    <section class="abbestellen inhalt-spalte inhalt-spalte--lesen" aria-labelledby="abbestellen-titel" [ngSwitch]="zustand">
      <ng-container *ngSwitchCase="'laeuft'">
        <h1 id="abbestellen-titel">Abbestellen …</h1>
        <p role="status">Einen Moment.</p>
      </ng-container>
      <ng-container *ngSwitchCase="'abbestellt'">
        <h1 id="abbestellen-titel">Abbestellt</h1>
        <p role="status">Du bekommst keine Neuigkeiten per Mail mehr.</p>
        <p>
          Einschalten kannst du sie wieder unter
          <a [routerLink]="einstellungenPfad">{{ einstellungen }}</a>.
        </p>
      </ng-container>
      <ng-container *ngSwitchCase="'ungueltig'">
        <h1 id="abbestellen-titel">Link ungültig</h1>
        <p role="status">
          Dieser Link gilt nicht mehr. Abbestellen geht auch nach dem Anmelden unter
          <a [routerLink]="einstellungenPfad">{{ einstellungen }}</a>.
        </p>
      </ng-container>
      <ng-container *ngSwitchCase="'fehler'">
        <h1 id="abbestellen-titel">Abbestellen</h1>
        <p role="alert">Das hat nicht geklappt.</p>
        <button mat-flat-button color="primary" type="button" (click)="senden()">Noch einmal</button>
      </ng-container>
    </section>
  `,
  styles: [
    `
      .abbestellen {
        padding: var(--spacing-lg) var(--spacing-md) var(--spacing-xl);
      }
      h1 {
        font-size: 1.5rem;
        margin: 0 0 var(--spacing-md);
      }
    `,
  ],
})
export class UpdateMailAbbestellenComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly einstellungenPfad = EINWILLIGUNG_PFAD;
  readonly einstellungen = DATENSCHUTZ_EINSTELLUNGEN;
  zustand: Zustand = 'laeuft';
  private token: string | null = null;

  ngOnInit(): void {
    const fragment = this.route.snapshot.fragment ?? '';
    this.token = new URLSearchParams(fragment).get('t');
    if (!this.token) {
      this.zustand = 'ungueltig';
      return;
    }
    // Das Token nicht im Verlauf lassen.
    if (typeof history !== 'undefined' && typeof location !== 'undefined' && location.hash) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    this.senden();
  }

  senden(): void {
    if (!this.token) return;
    this.zustand = 'laeuft';
    this.http
      .post<{ abbestellt: boolean }>(`${environment.baseUrl}/api/v1/update-mail/abbestellen`, { token: this.token })
      .subscribe({
        next: (antwort) => {
          this.zustand = antwort?.abbestellt ? 'abbestellt' : 'ungueltig';
          this.cdr.markForCheck();
        },
        error: () => {
          this.zustand = 'fehler';
          this.cdr.markForCheck();
        },
      });
  }
}
