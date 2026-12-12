import { ChangeDetectionStrategy, Component, HostListener, computed, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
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
 *
 * Screenreader hören beim Erscheinen nur eine kurze Statuszeile (aria-live), die Karte steht
 * daneben als Region. Escape schließt sie überall, solange kein Dialog offen ist; stand der
 * Fokus in der Karte, geht er beim Schließen dorthin zurück, wo er vorher war (WCAG 2.4.3).
 */
@Component({
  selector: 'app-rangliste-einladung',
  standalone: true,
  imports: [RouterModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Immer da, damit Screenreader die Statuszeile ansagen, sobald die Karte erscheint -->
    <p class="cdk-visually-hidden" aria-live="polite" data-testid="einladung-ansage">{{ ansage() }}</p>
    @if (karte(); as k) {
      <section class="einladung" [class.oben]="oben()" aria-labelledby="einladung-titel" data-testid="rangliste-einladung"
               (focusin)="fokusRein($event)">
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
          <a mat-stroked-button [routerLink]="wahlPfad()" [fragment]="wahlAnker()" (click)="schliessen(false)"
             data-testid="einladung-wahl">Zur Spielgefühl-Wahl</a>
          <button mat-stroked-button type="button" (click)="schliessen()" data-testid="einladung-spaeter">Später</button>
        </div>
      </section>
    }
  `,
  styleUrls: ['./rangliste-einladung.component.css'],
})
export class RanglisteEinladungComponent {
  private readonly dienst = inject(RanglisteEinladungService);
  private readonly dokument = inject(DOCUMENT);
  readonly karte = this.dienst.sichtbar;
  readonly oben = this.dienst.oben;
  /** Wo der Fokus war, bevor er in die Karte kam. */
  private vorher: HTMLElement | null = null;
  private fokusInKarte = false;

  readonly zahl = computed(() => this.karte()?.fortschritt?.teilnehmende ?? null);
  readonly prozent = computed(() => {
    const k = this.karte();
    if (!k) return 0;
    return Math.min(100, Math.round(((this.zahl() ?? 0) / Math.max(1, k.min_teilnehmende)) * 100));
  });
  /** Kurz, für die Live-Region; leer ohne Karte. */
  readonly ansage = computed(() => {
    const k = this.karte();
    if (!k) return '';
    const zahl = this.zahl();
    return zahl !== null
      ? `Saison-Rangliste: ${zahl} von ${k.min_teilnehmende} machen schon mit.`
      : 'Saison-Rangliste: Mach mit, wenn du magst.';
  });
  /**
   * Ohne Wahl und bei „Aus“ steht die Wahl auf „Fortschritt“; bei „Nur für mich“ steht sie
   * dort nicht mehr, sondern in den Datenschutz-Einstellungen.
   */
  readonly wahlPfad = computed(() => (this.karte()?.stufe === 'fuer_mich' ? EINWILLIGUNG_PFAD : ROUTES.FORTSCHRITT));
  readonly wahlAnker = computed(() =>
    this.karte()?.stufe === 'fuer_mich' ? WAHL_ANKER_EINSTELLUNGEN : WAHL_ANKER_FORTSCHRITT,
  );

  fokusRein(ereignis: FocusEvent): void {
    if (!this.fokusInKarte) {
      this.fokusInKarte = true;
      const von = ereignis.relatedTarget;
      this.vorher = von instanceof HTMLElement ? von : null;
    }
  }

  /** Escape schließt die Karte überall, aber nicht, solange ein Dialog offen ist (der schließt selbst). */
  @HostListener('document:keydown.escape')
  escape(): void {
    if (this.karte() && !this.dokument.querySelector('.cdk-overlay-container .mat-mdc-dialog-container')) {
      this.schliessen();
    }
  }

  /**
   * „Später“ oder Escape (`fokusZurueck`): Stand der Fokus in der Karte, geht er zurück;
   * „Zur Spielgefühl-Wahl“ navigiert, dort setzt der Anker den Platz.
   */
  schliessen(fokusZurueck = true): void {
    const zurueck = fokusZurueck && this.fokusInKarte;
    const ziel = this.vorher?.isConnected ? this.vorher : this.dokument.getElementById('hauptinhalt');
    this.dienst.schliessen();
    this.fokusInKarte = false;
    this.vorher = null;
    if (zurueck && ziel) {
      if (!ziel.hasAttribute('tabindex') && ziel.id === 'hauptinhalt') ziel.setAttribute('tabindex', '-1');
      ziel.focus();
    }
  }
}
