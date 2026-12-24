import { ChangeDetectionStrategy, Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AussageKurz } from '../services/content.service';
import { ROUTES } from '../shared/constants/app.constants';
import { AussageThemenComponent } from '../shared/themen/aussage-themen.component';
import { AussageMitThemenFeld } from '../services/themen.service';
import { AussageBlaseComponent } from '../shared/aussage-blase/aussage-blase.component';

export const ANTWORT_AUF = 'Antwort auf:';

/**
 * Auf /beitrag/:id (#603): die Aussage, auf die der Beitrag antwortet, als Link zur Suche, über der
 * Karte. Ohne Aussage zeigt die Komponente nichts. Die Daten liefert /beitrag/{id} mit.
 * Unter der Aussage ihre Themen; Angemeldete ordnen sie dort zu (app-aussage-themen).
 */
@Component({
  selector: 'app-beitrag-kontext',
  standalone: true,
  imports: [AussageBlaseComponent, CommonModule, RouterLink, AussageThemenComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section *ngIf="aussage" class="beitrag-kontext" aria-label="Aussage">
      <p class="antwort-auf">
        <span class="beschriftung">{{ antwortAuf }}</span>
        <a appAussageBlase class="aussage-link hover-karte" [routerLink]="ergebnisse" [queryParams]="{ searchQuery: aussage.text }">„{{ aussage.text }}“</a>
      </p>
      <app-aussage-themen *ngIf="mitThemen" [aussage]="mitThemen"></app-aussage-themen>
    </section>
  `,
  styles: [
    `
      .beitrag-kontext {
        display: flex;
        flex-direction: column;
        gap: 8px;
        width: 100%;
      }

      .antwort-auf {
        margin: 0;
        line-height: 1.4;
        overflow-wrap: anywhere;
      }

      .beschriftung {
        display: block;
        color: var(--text-leise);
        margin-bottom: 4px;
      }

      /* Antippbar: ohne Unterstreichung sieht die Blase wie ein Zitat ohne Ziel aus */
      .aussage-link {
        font-weight: 600;
        text-decoration: underline;
        text-underline-offset: 3px;
      }
    `,
  ],
})
export class BeitragKontextComponent implements OnChanges {
  @Input() aussage: AussageKurz | null = null;

  /**
   * Einmal je Aussage gebildet: app-aussage-themen aendert darin die Themen. null ohne
   * bekannte Themen (nicht nachschlagbar oder aelterer Dienst): kein Zuordnen, das die
   * vorhandenen ersetzte.
   */
  mitThemen: AussageMitThemenFeld | null = null;

  ngOnChanges(): void {
    const themen = this.aussage?.themen;
    if (!this.aussage || !Array.isArray(themen)) {
      this.mitThemen = null;
    } else if (this.aussage.id !== this.mitThemen?.statement_id) {
      this.mitThemen = { statement_id: this.aussage.id, themen: [...themen] };
    }
  }

  readonly antwortAuf = ANTWORT_AUF;
  readonly ergebnisse = ROUTES.RESULT;
}
