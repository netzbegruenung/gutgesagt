import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let naechsteNummer = 0;

/**
 * Das Nugget im Goldband eines Fundstücks (Entwurf „Fundstücke als Fundgold“, Wahl Sebastian
 * 17.12.2026): ein Goldklumpen mit einem Funkeln, eigene Zeichnung, keine Lizenzfrage. Reine
 * Zierde: Für Screenreader stumm, der Text im Band sagt, was es ist. Die Farben sind fest und in
 * beiden Modi gleich: Gold auf hellem Gold bzw. auf dunklem Braun, der dunkle Umriss hält es auf
 * beiden Gründen zusammen.
 */
@Component({
  selector: 'app-fund-nugget',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg class="nugget" [attr.width]="breite()" [attr.height]="breite() * 0.8" viewBox="0 0 40 32" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient [attr.id]="verlauf" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#FFF3A0" />
          <stop offset=".45" stop-color="#F7C948" />
          <stop offset="1" stop-color="#C98A12" />
        </linearGradient>
      </defs>
      <path d="M5 20 L9 10 L18 6 L28 8 L34 16 L31 25 L19 28 L9 27 Z" [attr.fill]="'url(#' + verlauf + ')'"
            stroke="#8a5a00" stroke-width="1.6" stroke-linejoin="round" />
      <path d="M9 10 L16 15 L28 8 M16 15 L19 28 M16 15 L5 20" stroke="#B57A0C" stroke-width="1.1" fill="none" opacity=".55" />
      <path d="M34 1 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2z" fill="#F7C948" stroke="#B57A0C" stroke-width=".6" />
    </svg>
  `,
  styles: [':host { display: inline-flex; flex: none; } .nugget { display: block; }'],
})
export class FundNuggetComponent {
  /** Breite in Pixeln; die Höhe folgt im Verhältnis 5:4. */
  readonly breite = input(34);

  /** Eigene Kennung je Nugget: Zwei Verläufe mit gleicher id malten sonst beide mit dem ersten. */
  readonly verlauf = `fund-nugget-${++naechsteNummer}`;
}
