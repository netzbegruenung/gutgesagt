import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let naechsteNummer = 0;

const FORM = 'M14 8Q14 4 18 4L46 4Q50 4 50 8L50 58Q50 62 46.5 60L32 49L17.5 60Q14 62 14 58Z';

/**
 * Das gezeichnete Lesezeichen für „Merken“ (Maintainer 23.12.2026: „A ⭐ Gezeichnet“): gefüllt heißt
 * gemerkt, nur Umriss nicht gemerkt. Reine Zierde, den Zustand sagt der Knopf (aria-pressed).
 */
@Component({
  selector: 'app-lesezeichen',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="-2 -2 68 68" [attr.width]="groesse()" [attr.height]="groesse()" aria-hidden="true" focusable="false">
      @if (gefuellt()) {
        <defs>
          <linearGradient [attr.id]="id" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#a8ecc0" />
            <stop offset=".45" stop-color="#3fae6a" />
            <stop offset="1" stop-color="#0d6b3c" />
          </linearGradient>
        </defs>
        <path [attr.d]="form" [attr.fill]="'url(#' + id + ')'" stroke="#05371f" stroke-width="3" stroke-linejoin="round" />
        <path d="M21 12h8M21 12v18" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" opacity=".85" />
      } @else {
        <path class="umriss" [attr.d]="form" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" />
      }
    </svg>
  `,
  styles: ':host { display: inline-flex; vertical-align: middle; line-height: 0; }',
})
export class LesezeichenComponent {
  readonly gefuellt = input(true);
  readonly groesse = input<number | string>('1.4em');
  protected readonly form = FORM;
  protected readonly id = `lesezeichen-${naechsteNummer++}`;
}
