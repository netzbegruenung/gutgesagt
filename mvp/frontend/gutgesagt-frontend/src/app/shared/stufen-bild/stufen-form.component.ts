import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { FormZustand, FundArt, Stufe } from './stufen-bild';

/**
 * Eine Form des Stufen-Bilds, klein (GLOSSARY.md „Stufen-Bild“): Mini-Fund-Karte (Fund), Sprechblase
 * (Satz) oder Karte mit Siegel (Antwort). Für die Bildzeile im Seitenkopf und die Liste der
 * Fundstücke. Reine Zierde, für Screenreader stumm: Das Wort und der Zustand stehen immer als
 * Text daneben (sichtbar oder versteckt), nie nur die Form oder die Farbe.
 *
 * `zustand`: `offen` zeichnet nur den gestrichelten Umriss („fehlt noch“), `fertig` setzt einen
 * Haken an die Form. `art` gilt nur für den Fund: die Mini-Fund-Karte mit getöntem Band und
 * kleinem Icon (Nugget bzw. Häufchen), als Klasse am Bild (GLOSSARY.md „Fund-Karte“).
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
          <rect class="umriss fundkarte" x="3" y="1" width="26" height="29" rx="3.5" />
          <path class="band" d="M3 4.5A3.5 3.5 0 0 1 6.5 1h19A3.5 3.5 0 0 1 29 4.5V10H3Z" />
          <path class="bandlinie" d="M3 10h26" />
          @if (art() === 'braun') {
            <path class="sym" d="M19.6 10.6c-.4-1.6.8-2.6 2-2.4-.2-1.4 1-2.4 2.4-2.1 0-1.4 1.2-2.4 2.6-2.8-.2 1.2.8 1.8.4 2.9 1.4.2 2.2 1.4 1.4 2.4 1.6.2 2.2 1.8 1.2 3-.4.6-1.4.8-2.4.8h-6c-.8 0-1.4-.4-1.6-1.8z" />
          } @else {
            <path class="sym" d="M19.5 8.6 L21 4.4 L24.6 2.6 L28.4 3.4 L30.6 6.6 L29.4 10 L24.8 11.2 L21 10.8Z" />
            <path class="glanz" d="M22 5 L24 4" />
            <path class="funke" d="M31 .4l.5 1.2 1.2.5-1.2.5-.5 1.2-.5-1.2-1.2-.5 1.2-.5z" />
          }
          <path class="zeile" d="M7.5 16h15M7.5 20.5h17M7.5 25h10" />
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
