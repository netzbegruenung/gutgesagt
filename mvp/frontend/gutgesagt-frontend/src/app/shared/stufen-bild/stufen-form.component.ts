import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { FormZustand, FundArt, Stufe } from './stufen-bild';

/**
 * Eine Form des Stufen-Bilds, klein (GLOSSARY.md „Stufen-Bild“): Zettel (Fund), Sprechblase
 * (Satz) oder Karte mit Siegel (Antwort). Für die Bildzeile im Seitenkopf und die Liste der
 * Fundstücke. Reine Zierde, für Screenreader stumm: Das Wort und der Zustand stehen immer als
 * Text daneben (sichtbar oder versteckt), nie nur die Form oder die Farbe.
 *
 * `zustand`: `offen` zeichnet nur den gestrichelten Umriss („fehlt noch“), `fertig` setzt einen
 * Haken an die Form. `art` gilt nur für den Fund (Zettel) und steht als Klasse am Bild, damit
 * eine zweite Art später nur eine Variante im CSS ist.
 */
@Component({
  selector: 'app-stufen-form',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg [class]="klassen()"
         [attr.width]="groesse()" [attr.height]="groesse()" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      @switch (stufe()) {
        @case ('fund') {
          <path class="umriss zettel" d="M7 4H25V26.5l-2.25 1.8-2.25-1.8-2.25 1.8-2.25-1.8-2.25 1.8-2.25-1.8-2.25 1.8L7 26.5Z" />
          <rect class="band" x="11.5" y="1.5" width="9" height="5" rx="1" transform="rotate(-8 16 4)" />
          <path class="zeile" d="M11 12h10M11 16.5h10M11 21h6" />
        }
        @case ('satz') {
          <path class="umriss blase" d="M6 5h20a4 4 0 0 1 4 4v11a4 4 0 0 1-4 4H14l-8 5.5V24a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4z" />
          <path class="zeile" d="M8.5 12h15M8.5 17h10" />
        }
        @default {
          <rect class="umriss karte" x="2.5" y="6" width="25" height="22" rx="3.5" />
          <path class="zeile" d="M6.5 13h10M6.5 18h14M6.5 22.5h9" />
          <image class="siegel" href="marke/logo-v2.svg" x="18" y="0" width="14" height="14" />
        }
      }
    </svg>
    @if (zustand() === 'fertig') {
      <span class="haken" aria-hidden="true">✓</span>
    }
  `,
  styleUrls: ['./stufen-form.component.css'],
})
export class StufenFormComponent {
  readonly stufe = input.required<Stufe>();
  readonly zustand = input<FormZustand>('da');
  /** Kantenlänge in Pixeln. */
  readonly groesse = input(28);
  readonly art = input<FundArt>('gold');

  protected readonly klassen = computed(() => {
    const art = this.stufe() === 'fund' ? ` art-${this.art()}` : '';
    return `form stufe-${this.stufe()}${art}${this.zustand() === 'offen' ? ' offen' : ''}`;
  });
}
