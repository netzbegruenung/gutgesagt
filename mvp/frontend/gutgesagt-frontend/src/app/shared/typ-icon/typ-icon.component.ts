import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

let naechsteNummer = 0;

/** Die Typen, die ein gemaltes Icon haben; alle anderen bleiben beim Emoji der Registry. */
export type TypIconArt = 'commentary' | 'generictext' | 'image' | 'post' | 'statement' | 'source';

/** Inhaltstypen mit gemaltem Icon; 'source' (Herkunft) ist kein Inhaltstyp und steht nur in der Quellenzeile. */
export const TYP_ICON_ARTEN: readonly string[] = ['commentary', 'generictext', 'image', 'post', 'statement'];

/**
 * Das Icon eines Inhaltstyps auf dem Kopfband der Karte (Entwurf Sebastian 19.12.2026: der gemalte
 * Stil der Fund-Karte für alle Inhaltstypen). Eigene Zeichnungen wie das Fund-Icon, keine Lizenzfrage.
 * Reine Zierde, für Screenreader stumm: Der Typname steht am Kopf der Karte.
 */
@Component({
  selector: 'app-typ-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg class="sym" [attr.width]="breite()" [attr.height]="breite()" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient [attr.id]="verlauf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" [attr.stop-color]="farben().oben" />
          <stop offset="1" [attr.stop-color]="farben().unten" />
        </linearGradient>
      </defs>
      @switch (art()) {
        @case ('commentary') {
          <path d="M8 10h48a5 5 0 0 1 5 5v26a5 5 0 0 1-5 5H31L18 58V46H8a5 5 0 0 1-5-5V15a5 5 0 0 1 5-5z" [attr.fill]="'url(#' + verlauf + ')'" stroke="#073d27" stroke-width="3.2" stroke-linejoin="round" />
          <path d="M14 22h36M14 31h24" stroke="#fff" stroke-width="3.6" stroke-linecap="round" />
          <path d="M11 15h20" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".6" />
        }
        @case ('generictext') {
          <path d="M14 5h26l12 12v40a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z" [attr.fill]="'url(#' + verlauf + ')'" stroke="#073d27" stroke-width="3.2" stroke-linejoin="round" />
          <path d="M40 5v12h12" fill="#fff" stroke="#073d27" stroke-width="3" stroke-linejoin="round" />
          <path d="M19 28h26M19 37h26M19 46h16" stroke="#073d27" stroke-width="3" stroke-linecap="round" />
        }
        @case ('image') {
          <rect x="5" y="9" width="54" height="46" rx="8" [attr.fill]="'url(#' + verlauf + ')'" stroke="#073d27" stroke-width="3.2" />
          <circle cx="22" cy="25" r="6" fill="#fff36b" stroke="#073d27" stroke-width="2.6" />
          <path d="M7 50l17-17 11 11 8-8 14 14z" fill="#4fae7a" stroke="#073d27" stroke-width="3" stroke-linejoin="round" />
        }
        @case ('statement') {
          <path d="M8 10h48a5 5 0 0 1 5 5v26a5 5 0 0 1-5 5H31L18 58V46H8a5 5 0 0 1-5-5V15a5 5 0 0 1 5-5z" [attr.fill]="'url(#' + verlauf + ')'" stroke="#073d27" stroke-width="3.2" stroke-linejoin="round" />
          <path d="M26 22c0-5 4-8 8-8s8 3 8 8c0 4-3 5-5 7-1.5 1.3-2 2.4-2 4" fill="none" stroke="#073d27" stroke-width="3.4" stroke-linecap="round" />
          <circle cx="35" cy="39" r="2.4" fill="#073d27" />
        }
        @case ('source') {
          <path d="M26 38l12-12" stroke="#073d27" stroke-width="3.2" stroke-linecap="round" />
          <rect x="4" y="30" width="30" height="16" rx="8" transform="rotate(-40 19 38)" [attr.fill]="'url(#' + verlauf + ')'" stroke="#073d27" stroke-width="3.2" />
          <rect x="30" y="18" width="30" height="16" rx="8" transform="rotate(-40 45 26)" [attr.fill]="'url(#' + verlauf + ')'" stroke="#073d27" stroke-width="3.2" />
        }
        @case ('post') {
          <path d="M8 24l30-14v44L8 40z" [attr.fill]="'url(#' + verlauf + ')'" stroke="#073d27" stroke-width="3.2" stroke-linejoin="round" />
          <rect x="3" y="24" width="10" height="16" rx="3" fill="#fff" stroke="#073d27" stroke-width="3" />
          <path d="M46 20c5 4 5 20 0 24M52 14c9 8 9 28 0 36" stroke="#073d27" stroke-width="3.2" fill="none" stroke-linecap="round" />
        }
      }
    </svg>
  `,
})
export class TypIconComponent {
  readonly art = input.required<TypIconArt>();
  readonly breite = input(40);
  protected readonly verlauf = `typ-icon-${naechsteNummer++}`;
  protected readonly farben = computed(() => {
    switch (this.art()) {
      case 'commentary':
        return { oben: '#8fd3a8', unten: '#3f9f6b' };
      case 'generictext':
        return { oben: '#e4f2ff', unten: '#9cc8ee' };
      case 'image':
        return { oben: '#d9c8f5', unten: '#9d82d6' };
      case 'statement':
        return { oben: '#dfe6f7', unten: '#8fa3d6' };
      case 'source':
        return { oben: '#e8e1d6', unten: '#b3a894' };
      default:
        return { oben: '#ffc9a1', unten: '#f08a4b' };
    }
  });
}
