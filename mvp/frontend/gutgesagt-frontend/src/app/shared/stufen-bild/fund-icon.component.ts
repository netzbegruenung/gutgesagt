import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { FundArt } from './stufen-bild';

let naechsteNummer = 0;

/**
 * Das große Icon der Fund-Karte (GLOSSARY.md „Fund-Karte“, Entwurf zettel6, Sebastian 17.12.2026:
 * „nur Icon … Gold hat Glanz und Sparkle. Braun ist ‚matschig‘“). Eigene Zeichnungen, keine
 * Lizenzfrage, kein Emoji. Reine Zierde, für Screenreader stumm: Das Wort der Art steht daneben.
 *
 * - gold: Nugget mit Facetten, Glanzstrichen, Glanzpunkt, drei kräftigen Funken (1,4-fach, hell mit
 *   dunklem Rand), zwei vierzackigen Lichtpunkten daneben und goldenem Leuchten (Sebastian
 *   17.12.2026, Variante G3). Die Funken ploppen einmal nacheinander auf, nur ohne Wunsch nach
 *   weniger Bewegung; sonst stehen sie still da.
 * - braun: weich gewundenes, nass glänzendes Häufchen, das unten in eine kleine Pfütze zerläuft,
 *   mit großen Augen und offenem Lachen wie das Emoji (Maintainer 22.12.2026).
 *
 * `still` (verworfener Fund): das Nugget ohne Funken, Lichtpunkte und Leuchten.
 *
 * Die Farben sind fest und in beiden Modi gleich, der dunkle Umriss hält das Icon auf hellen und
 * dunklen Bändern zusammen. Nur das Goldleuchten (--fund-gold-leuchten) ist im Dunkeln schwächer.
 */
@Component({
  selector: 'app-fund-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (art() === 'braun') {
      <svg class="sym icon-braun" [attr.width]="breite()" [attr.height]="breite()" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient [attr.id]="verlauf" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#9a5526" />
            <stop offset=".6" stop-color="#6e3611" />
            <stop offset="1" stop-color="#4f240a" />
          </linearGradient>
        </defs>
        <ellipse cx="32" cy="58.5" rx="25" ry="4" fill="#5e2d0d" opacity=".55" />
        <path d="M8 50 C6 42 14 38 20 39 C18 32 24 27 30 28 C29 21 34 16 38 18 C36 12 40 8 45 6 C43 12 49 14 46 20 C52 21 55 28 50 32 C58 33 61 42 56 48 C55 52 52 54 48 54 L47 60 C46 62.5 42.5 62.5 42.5 59.5 L42 55 L23 55 L22 58 C21 61 17.5 61 17.5 58 L17 55 C11 55 9 53 8 50 Z"
              [attr.fill]="'url(#' + verlauf + ')'" stroke="#3a1804" stroke-width="1.6" stroke-linejoin="round" />
        <path d="M14 43 C23 47 41 47 52 42 M21 34 C29 37 40 36 47 31 M31 24 C35 25 39 24 42 21" stroke="#3f1c06" stroke-width="1.4" fill="none" opacity=".55" stroke-linecap="round" />
        <g fill="#fff" opacity=".6">
          <ellipse cx="19" cy="44.5" rx="5" ry="1.6" transform="rotate(-14 19 44.5)" />
          <ellipse cx="27" cy="31.5" rx="4" ry="1.3" transform="rotate(-18 27 31.5)" />
          <ellipse cx="37" cy="21" rx="2.4" ry="1" transform="rotate(-25 37 21)" />
          <circle cx="51" cy="44" r="1.1" />
          <circle cx="45" cy="59" r=".9" />
        </g>
        <circle cx="26.5" cy="43" r="4.6" fill="#fff" />
        <circle cx="39" cy="43" r="4.6" fill="#fff" />
        <circle cx="27.4" cy="43.8" r="2.3" fill="#1a0a00" />
        <circle cx="39.9" cy="43.8" r="2.3" fill="#1a0a00" />
        <path d="M25.5 49.5 Q32.8 59 40 49.5 Z" fill="#fff" stroke="#1a0a00" stroke-width="1.5" stroke-linejoin="round" />
      </svg>
    } @else {
      <svg class="sym icon-gold" [attr.width]="breite()" [attr.height]="hoehe()" viewBox="0 0 64 52" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient [attr.id]="verlauf" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#fff7c0" />
            <stop offset=".3" stop-color="#ffd52e" />
            <stop offset=".7" stop-color="#e8a800" />
            <stop offset="1" stop-color="#a86f00" />
          </linearGradient>
        </defs>
        <path d="M8 32 L13 17 L27 10 L43 12 L53 24 L49 38 L31 44 L15 42 Z" [attr.fill]="'url(#' + verlauf + ')'" stroke="#7a5000" stroke-width="2" stroke-linejoin="round" />
        <path d="M13 17 L25 25 L43 12 M25 25 L31 44 M25 25 L8 32 M25 25 L49 38" stroke="#b57a0c" stroke-width="1.3" fill="none" opacity=".55" />
        <path d="M15 19 L24 14" stroke="#fffdf0" stroke-width="3" stroke-linecap="round" />
        <path d="M29 15 L38 14" stroke="#fffdf0" stroke-width="2" stroke-linecap="round" opacity=".8" />
        <circle cx="44" cy="22" r="2" fill="#fffdf0" />
        @if (!still()) {
          <g class="funken" fill="#fffbe0" stroke="#b07800" stroke-width=".8" stroke-linejoin="round">
            <path class="funke f1" d="M55 2 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" />
            <path class="funke f2" d="M5 8 l1.4 3.6 3.6 1.4 -3.6 1.4 -1.4 3.6 -1.4 -3.6 -3.6 -1.4 3.6 -1.4z" />
            <path class="funke f3" d="M58 36 l1.2 3 3 1.2 -3 1.2 -1.2 3 -1.2 -3 -3 -1.2 3 -1.2z" />
          </g>
        }
      </svg>
    }
  `,
  styles: [
    `
      :host {
        display: inline-block;
        flex: none;
        line-height: 0;
        filter: drop-shadow(0 3px 3px rgba(46, 36, 20, 0.35));
      }

      .sym {
        display: block;
        overflow: visible;
        width: var(--fund-icon-breite);
        height: auto;
      }

      /* Am Handy die kleinere Breite (Entwurf: groß 56 px, Liste 40 px) */
      @media (max-width: 700px) {
        .sym {
          width: var(--fund-icon-handy, var(--fund-icon-breite));
        }
      }

      .funke {
        transform-box: fill-box;
        transform-origin: center;
      }

      /* Gold: goldenes Leuchten, Funken größer und heller (Rand 5,9:1 zum Funken) */
      /* Bezug für die Lichtpunkte; ohne Gewicht, damit ein position: absolute der Karte gewinnt */
      :host(:where(.art-gold)) {
        position: relative;
      }

      :host(.art-gold) {
        filter: drop-shadow(0 3px 3px rgba(46, 36, 20, 0.35)) drop-shadow(0 0 5px var(--fund-gold-leuchten, transparent));
      }

      :host(.art-gold) .funke {
        scale: 1.4;
        fill: var(--fund-gold-funke, #fffef6);
        stroke: var(--fund-gold-funke-rand, #8a5a00);
        stroke-width: 1;
      }

      /* Zwei Lichtpunkte neben dem Nugget, vierzackig */
      :host(.art-gold)::before,
      :host(.art-gold)::after {
        content: '';
        position: absolute;
        width: 14px;
        height: 14px;
        background: radial-gradient(circle, #ffffff 0 22%, #ffe9a0 45%, rgba(255, 200, 60, 0) 72%);
        clip-path: polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%);
        pointer-events: none;
      }

      :host(.art-gold)::before {
        top: 6%;
        left: 18%;
      }

      :host(.art-gold)::after {
        width: 10px;
        height: 10px;
        bottom: 4%;
        left: 6%;
      }

      :host(.still) {
        filter: none;
      }

      :host(.still)::before,
      :host(.still)::after {
        display: none;
      }

      @keyframes fund-funkeln {
        0% {
          transform: scale(0) rotate(-45deg);
          opacity: 0;
        }
        50% {
          transform: scale(1.5) rotate(10deg);
          opacity: 1;
        }
        100% {
          transform: scale(1) rotate(0);
          opacity: 1;
        }
      }

      /* Einmal nacheinander aufploppen (0,8 s), nur ohne Wunsch nach weniger Bewegung */
      @media (prefers-reduced-motion: no-preference) {
        .funke {
          animation: fund-funkeln 800ms cubic-bezier(0.3, 1.4, 0.5, 1) both;
        }

        .funke.f1 {
          animation-delay: 200ms;
        }

        .funke.f2 {
          animation-delay: 420ms;
        }

        .funke.f3 {
          animation-delay: 640ms;
        }
      }

      @media (forced-colors: active) {
        :host,
        :host(.art-gold) {
          filter: none;
        }

        :host(.art-gold)::before,
        :host(.art-gold)::after {
          display: none;
        }
      }
    `,
  ],
  host: {
    '[class]': "'fund-icon art-' + art() + (still() ? ' still' : '')",
    '[style.--fund-icon-breite]': "breite() + 'px'",
    '[style.--fund-icon-handy]': "handy() ? handy() + 'px' : null",
  },
})
export class FundIconComponent {
  readonly art = input<FundArt>('gold');
  /** Breite in Pixeln (Desktop 84, kompakte Karte 70, Liste 48). */
  readonly breite = input(84);
  /** Breite am Handy (bis 700 px); ohne Angabe wie `breite`. */
  readonly handy = input<number | null>(null);

  readonly still = input(false);

  /** Das Nugget ist 64 × 52 gezeichnet. */
  protected readonly hoehe = computed(() => Math.round((this.breite() * 52) / 64));
  /** Eigene Kennung je Icon: Zwei Verläufe mit gleicher id malten sonst beide mit dem ersten. */
  protected readonly verlauf = `fund-icon-${++naechsteNummer}`;
}
