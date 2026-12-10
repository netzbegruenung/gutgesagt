import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';

import { EINWILLIGUNG_PFAD } from '../../services/art9-einwilligung.service';
import { ROUTES } from '../constants/app.constants';
import { RanglisteEinladungService } from './rangliste-einladung.service';

/** Anker der Spielgefühl-Wahl auf „Fortschritt“ (fortschritt.component.html). */
export const WAHL_ANKER_FORTSCHRITT = 'spielgefuehl-wahl';
/** Anker der gewählten Stufe in den Datenschutz-Einstellungen (einwilligung.component.html). */
export const WAHL_ANKER_EINSTELLUNGEN = 'spielgefuehl';

/**
 * Die Einladungskarte zur Rangliste (RanglisteEinladungService): unten am Rand, ohne den
 * Fokus zu nehmen, ein Ziel. Die Zahl steht im Text, die Leiste ist Zugabe (WCAG 1.4.1);
 * zwei gleich gewichtete Knöpfe, nichts vorbelegt, kein Rot, kein Countdown.
 */
@Component({
  selector: 'app-rangliste-einladung',
  standalone: true,
  imports: [RouterModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Immer da, damit Screenreader die Karte ansagen, sobald sie erscheint -->
    <div aria-live="polite">
      @if (karte(); as k) {
        <section class="einladung" aria-labelledby="einladung-titel" data-testid="rangliste-einladung"
                 (keydown.escape)="schliessen()">
          <h2 id="einladung-titel" class="einladung-titel">Saison-Rangliste</h2>
          @if (zahl() !== null) {
            <p class="einladung-zahl" data-testid="einladung-zahl">{{ zahl() }} von {{ k.min_teilnehmende }} machen schon mit</p>
            <div class="einladung-leiste" role="progressbar" aria-label="Mitspielende bis zum Start der Rangliste"
                 aria-valuemin="0" [attr.aria-valuemax]="k.min_teilnehmende" [attr.aria-valuenow]="zahl()"
                 [attr.aria-valuetext]="zahl() + ' von ' + k.min_teilnehmende">
              <span class="einladung-fuellung" [style.width.%]="prozent()"></span>
            </div>
          } @else if (k.fortschritt) {
            <p class="einladung-zahl" data-testid="einladung-start">Startet ab {{ k.min_teilnehmende }}</p>
          }
          <p class="einladung-text">Mach mit, wenn du magst.</p>
          <div class="einladung-knoepfe">
            <a mat-stroked-button [routerLink]="wahlPfad()" [fragment]="wahlAnker()" (click)="schliessen()"
               data-testid="einladung-wahl">Zur Spielgefühl-Wahl</a>
            <button mat-stroked-button type="button" (click)="schliessen()" data-testid="einladung-spaeter">Später</button>
          </div>
        </section>
      }
    </div>
  `,
  styleUrls: ['./rangliste-einladung.component.css'],
})
export class RanglisteEinladungComponent {
  private readonly dienst = inject(RanglisteEinladungService);
  readonly karte = this.dienst.karte;

  readonly zahl = computed(() => this.karte()?.fortschritt?.teilnehmende ?? null);
  readonly prozent = computed(() => {
    const k = this.karte();
    if (!k) return 0;
    return Math.min(100, Math.round(((this.zahl() ?? 0) / Math.max(1, k.min_teilnehmende)) * 100));
  });
  /**
   * Ohne Wahl und bei „Aus“ steht die Wahl auf „Fortschritt“; bei „Nur für mich“ steht sie
   * dort nicht mehr, sondern in den Datenschutz-Einstellungen.
   */
  readonly wahlPfad = computed(() => (this.karte()?.stufe === 'fuer_mich' ? EINWILLIGUNG_PFAD : ROUTES.FORTSCHRITT));
  readonly wahlAnker = computed(() =>
    this.karte()?.stufe === 'fuer_mich' ? WAHL_ANKER_EINSTELLUNGEN : WAHL_ANKER_FORTSCHRITT,
  );

  schliessen(): void {
    this.dienst.schliessen();
  }
}
