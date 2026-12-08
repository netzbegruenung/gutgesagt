import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';

import { HaeppchenGeraet } from './haeppchen-geraet';
import { SPICKZETTEL_LEER, SPICKZETTEL_OEFFNEN } from './haeppchen-texte';

let laufendeNummer = 0;

/**
 * Der Spickzettel zum Aufklappen (UX-Rundgang 08.12.2026): die Zeile ist ein Knopf, darunter
 * die geübten Regeln aus dem Browser-Stand. Nichts davon geht an einen Server.
 */
@Component({
  selector: 'app-spickzettel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="zeile" data-testid="spickzettel" [attr.aria-expanded]="offen()" [attr.aria-controls]="id"
            (click)="umschalten()">
      <span aria-hidden="true">📌</span> {{ zeile() || oeffnen }}<span class="pfeil" aria-hidden="true">{{ offen() ? '▴' : '▾' }}</span>
    </button>
    <div [id]="id" [hidden]="!offen()">
      @if (regeln().length) {
        <ul class="regeln" data-testid="spickzettel-liste" aria-label="Spickzettel">
          @for (r of regeln(); track r) {
            <li>{{ r }}</li>
          }
        </ul>
      } @else {
        <p class="leer">{{ leer }}</p>
      }
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .zeile {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-height: 44px;
        padding: 0;
        border: 0;
        background: none;
        color: inherit;
        font: inherit;
        text-align: left;
        text-decoration: underline;
        text-underline-offset: 3px;
        cursor: pointer;
      }
      .pfeil { margin-left: 2px; }
      .regeln {
        margin: 4px 0 8px;
        padding-left: 20px;
        line-height: 1.5;
      }
      .leer { margin: 4px 0 8px; color: var(--text-leise); }
    `,
  ],
})
export class SpickzettelComponent {
  private readonly geraet = inject(HaeppchenGeraet);

  /** Text der Zeile, etwa „Neu im Spickzettel · 1 von 6“; leer: „Spickzettel ansehen“. */
  readonly zeile = input('');
  readonly oeffnen = SPICKZETTEL_OEFFNEN;
  readonly leer = SPICKZETTEL_LEER;
  readonly id = `spickzettel-${++laufendeNummer}`;
  readonly offen = signal(false);
  readonly regeln = signal<string[]>([]);

  umschalten(): void {
    if (!this.offen()) {
      this.regeln.set(this.geraet.regeln());
    }
    this.offen.update((o) => !o);
  }
}
