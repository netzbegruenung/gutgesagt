import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

import { KontoAngaben } from '../../../auth/konto-angaben';

/**
 * „Angemeldet als <Name> · <E-Mail>“ und darunter klein der Anmeldeweg, falls sicher
 * erkennbar, und die Kennung, wie die Moderation sie kurz zeigt (Maintainer 13.12.2026). Der
 * Punkt als Trenner ist für Screenreader versteckt und durch ein Komma ersetzt; Leerzeichen
 * zwischen Elementen entfernt Angular. Stiller Inhalt, kein Rufer (Bühnenregel): keine Farbe,
 * kein Knopf. Die Mail bricht um statt überzulaufen, der volle Wert steht im Tooltip.
 */
@Component({
  selector: 'app-konto-zeile',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (angaben; as a) {
      <p class="konto-zeile-wer" data-testid="konto-zeile">
        <span class="konto-zeile-vorsatz">Angemeldet als</span>
        @if (a.name) {
          <span class="konto-zeile-name">{{ a.name }}</span>
        }
        @if (a.name && a.mail) {
          <span aria-hidden="true"> · </span><span class="cdk-visually-hidden">, </span>
        }
        @if (a.mail) {
          <span class="konto-zeile-mail" [title]="a.mail" data-testid="konto-zeile-mail">{{ a.mail }}</span>
        }
      </p>
      <p class="konto-zeile-kennung">
        @if (a.anmeldeweg) {
          <span data-testid="konto-zeile-anmeldeweg">{{ a.anmeldeweg }}</span>
          @if (mitKennung) {
            <span aria-hidden="true"> · </span><span class="cdk-visually-hidden">, </span>
          }
        }
        @if (mitKennung) {
        <span class="konto-zeile-kurz" [title]="'Deine Kennung: ' + a.kennung" data-testid="konto-zeile-kennung">Kennung {{ a.kennungKurz }}</span>
        }
      </p>
    }
  `,
  styles: [
    `
      :host {
        display: block;
        min-width: 0;
      }
      p {
        margin: 0;
        line-height: 1.4;
      }
      .konto-zeile-wer {
        font-size: 14px;
        color: var(--text);
        overflow-wrap: anywhere;
      }
      .konto-zeile-vorsatz {
        display: block;
        font-size: 13px;
        color: var(--text-leise, var(--text));
      }
      .konto-zeile-name {
        font-family: PTSans-bold, Roboto, sans-serif;
      }
      .konto-zeile-kurz {
        white-space: nowrap;
      }
      .konto-zeile-kennung {
        margin-top: 2px;
        font-size: 13px;
        color: var(--text-leise, var(--text));
      }
    `,
  ],
})
export class KontoZeileComponent {
  @Input() angaben: KontoAngaben | null = null;
  /** Im Profilmenü steht die Kennung unten bei der Version (Maintainer 22.12.2026). */
  @Input() mitKennung = true;
}
