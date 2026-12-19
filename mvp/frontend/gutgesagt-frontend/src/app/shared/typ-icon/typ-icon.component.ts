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
          <stop offset=".55" [attr.stop-color]="farben().mitte" />
          <stop offset="1" [attr.stop-color]="farben().unten" />
        </linearGradient>
      </defs>
      <!-- Schatten am Boden wie bei Gold und Mist -->
      <ellipse cx="32" cy="60" rx="21" ry="3.2" [attr.fill]="farben().rand" opacity=".28" />
      @switch (art()) {
        @case ('commentary') {
          <path d="M15 8h34c6.5 0 11 4.5 11 11v17c0 6.5-4.5 11-11 11H33l-11 9c-1.6 1.3-3.8.1-3.3-1.9L20 47h-5C8.5 47 4 42.5 4 36V19C4 12.5 8.5 8 15 8z"
                [attr.fill]="'url(#' + verlauf + ')'" [attr.stroke]="farben().rand" stroke-width="2.6" stroke-linejoin="round" />
          <path d="M15 22h32M15 31h20" stroke="#fff" stroke-width="4.2" stroke-linecap="round" />
          <path d="M10 18c1-4 4-6 8-6h10" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none" opacity=".75" />
          <circle cx="52" cy="40" r="2" fill="#fff" opacity=".55" />
        }
        @case ('statement') {
          <path d="M15 8h34c6.5 0 11 4.5 11 11v17c0 6.5-4.5 11-11 11H33l-11 9c-1.6 1.3-3.8.1-3.3-1.9L20 47h-5C8.5 47 4 42.5 4 36V19C4 12.5 8.5 8 15 8z"
                [attr.fill]="'url(#' + verlauf + ')'" [attr.stroke]="farben().rand" stroke-width="2.6" stroke-linejoin="round" />
          <path d="M25 22c0-5 3.5-8 7.5-8s7.5 3 7.5 7.5c0 4-3 5.2-5 7-1.4 1.2-2 2.3-2 4" fill="none" [attr.stroke]="farben().rand" stroke-width="4.4" stroke-linecap="round" />
          <circle cx="33" cy="39.5" r="3" [attr.fill]="farben().rand" />
          <path d="M10 18c1-4 4-6 8-6h7" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none" opacity=".75" />
        }
        @case ('generictext') {
          <path d="M16 4h22l15 15v36c0 3.3-2.2 5.5-5.5 5.5h-32C12.2 60.5 10 58.3 10 55V9.5C10 6.2 12.2 4 16 4z"
                [attr.fill]="'url(#' + verlauf + ')'" [attr.stroke]="farben().rand" stroke-width="2.6" stroke-linejoin="round" />
          <path d="M38 4v10c0 2.8 2.2 5 5 5h10" fill="#fff" [attr.stroke]="farben().rand" stroke-width="2.4" stroke-linejoin="round" />
          <path d="M18 30h25M18 38h25M18 46h15" [attr.stroke]="farben().rand" stroke-width="3.4" stroke-linecap="round" />
          <path d="M15 12v10" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".75" />
        }
        @case ('image') {
          <rect x="4" y="9" width="56" height="46" rx="11" [attr.fill]="'url(#' + verlauf + ')'" [attr.stroke]="farben().rand" stroke-width="2.6" />
          <path d="M6 47l14-14c1.6-1.6 4-1.6 5.6 0L33 40l6-6c1.6-1.6 4-1.6 5.6 0L58 47v-1c0 5-3.5 8-8 8H14c-4.5 0-8-3-8-8z" fill="#5cbf86" [attr.stroke]="farben().rand" stroke-width="2.4" stroke-linejoin="round" />
          <circle cx="21" cy="24" r="6.5" fill="#fff36b" [attr.stroke]="farben().rand" stroke-width="2.2" />
          <circle cx="19" cy="22" r="2" fill="#fff" opacity=".85" />
          <path d="M10 16c1.5-2 3.5-3 6-3h8" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none" opacity=".75" />
        }
        @case ('post') {
          <path d="M9 26c0-2.2 1.8-4 4-4h6l21-11c2.4-1.2 5 .4 5 3v36c0 2.6-2.6 4.2-5 3L19 42h-6c-2.2 0-4-1.8-4-4z"
                [attr.fill]="'url(#' + verlauf + ')'" [attr.stroke]="farben().rand" stroke-width="2.6" stroke-linejoin="round" />
          <path d="M19 42l3 10c.6 2-1 4-3 4h-1c-1.6 0-3-1-3.4-2.6L12 42" fill="#fff" [attr.stroke]="farben().rand" stroke-width="2.4" stroke-linejoin="round" />
          <path d="M51 23c4 5 4 13 0 18M56 17c7 8 7 22 0 30" [attr.stroke]="farben().rand" stroke-width="3.2" fill="none" stroke-linecap="round" />
          <path d="M22 22l15-8" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".75" />
        }
        @case ('source') {
          <rect x="3" y="29" width="32" height="17" rx="8.5" transform="rotate(-40 19 37.5)" [attr.fill]="'url(#' + verlauf + ')'" [attr.stroke]="farben().rand" stroke-width="2.6" />
          <rect x="29" y="17" width="32" height="17" rx="8.5" transform="rotate(-40 45 25.5)" [attr.fill]="'url(#' + verlauf + ')'" [attr.stroke]="farben().rand" stroke-width="2.6" />
          <path d="M26 38l12-12" [attr.stroke]="farben().rand" stroke-width="3.4" stroke-linecap="round" />
          <path d="M37 21l6-5M11 37l5-4" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".8" />
        }
      }
    </svg>
  `,
})
export class TypIconComponent {
  readonly art = input.required<TypIconArt>();
  readonly breite = input(40);
  protected readonly verlauf = `typ-icon-${naechsteNummer++}`;
  /** Drei Töne je Typ wie beim Gold: hell oben, satt, dunkel unten; der Rand ist ein dunkler Ton der Typfarbe. */
  protected readonly farben = computed(() => {
    switch (this.art()) {
      case 'commentary':
        return { oben: '#b5ecc8', mitte: '#5fc28b', unten: '#2f8f5c', rand: '#0f4a2c' };
      case 'generictext':
        return { oben: '#e6fbf8', mitte: '#a6ddd7', unten: '#64b3ab', rand: '#16494a' };
      case 'image':
        return { oben: '#ece2fd', mitte: '#b9a2ee', unten: '#8366cf', rand: '#33206b' };
      case 'statement':
        return { oben: '#fff6e2', mitte: '#f3d9a6', unten: '#d9ae66', rand: '#5a3f12' };
      case 'source':
        return { oben: '#f4efe6', mitte: '#d3c7b2', unten: '#a8977a', rand: '#4a3d27' };
      default:
        return { oben: '#ffdcc0', mitte: '#f8a066', unten: '#e0702e', rand: '#6b2c08' };
    }
  });
}
