import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let naechsteNummer = 0;

/** Die Typen, die ein gemaltes Icon haben; alle anderen bleiben beim Emoji der Registry. */
export type TypIconArt =
  'commentary' | 'generictext' | 'image' | 'post' | 'statement' | 'source';

/** Inhaltstypen mit gemaltem Icon; 'source' (Herkunft) ist kein Inhaltstyp und steht nur in der Quellenzeile. */
export const TYP_ICON_ARTEN: readonly string[] = [
  'commentary',
  'generictext',
  'image',
  'post',
  'statement',
];

/**
 * Das Icon eines Inhaltstyps auf dem Kopfband der Karte, kantig und facettiert wie das Gold-Nugget
 * (Sebastian 19.12.2026: Stil Facette, Mischung der Paletten Werkzeuge und Klassisch). Eigene
 * Zeichnungen wie das Fund-Icon, keine Lizenzfrage. Reine Zierde, für Screenreader stumm: Der
 * Typname steht am Kopf der Karte.
 */
@Component({
  selector: 'app-typ-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      class="sym"
      [attr.width]="breite()"
      [attr.height]="(breite() * 52) / 64"
      viewBox="0 0 64 52"
      aria-hidden="true"
      focusable="false"
    >
      @switch (art()) {
        @case ('commentary') {
          <defs>
            <linearGradient
              [attr.id]="id('f-green')"
              x1="0"
              y1="0"
              x2="1"
              y2="1"
            >
              <stop offset="0" stop-color="#c9f7d8" />
              <stop offset=".3" stop-color="#5fd08f" />
              <stop offset=".7" stop-color="#2a9a5c" />
              <stop offset="1" stop-color="#156b3c" />
            </linearGradient>
            <linearGradient
              [attr.id]="id('f-teal')"
              x1="0"
              y1="0"
              x2="1"
              y2="1"
            >
              <stop offset="0" stop-color="#ecfffb" />
              <stop offset=".3" stop-color="#9fe6dc" />
              <stop offset=".7" stop-color="#4fb5aa" />
              <stop offset="1" stop-color="#2a7f77" />
            </linearGradient>
          </defs>
          <path
            d="M24.0 3.0 L58.0 1.0 L60.0 21.0 L50.0 22.0 L53.0 30.0 L43.0 22.0 L26.0 23.0Z"
            [attr.fill]="url('f-teal')"
            stroke="#16494a"
            stroke-width="2"
            stroke-linejoin="round"
          />
          <path
            d="M44.9 17.4L24.0 3.0M44.9 17.4L58.0 1.0M44.9 17.4L60.0 21.0M44.9 17.4L50.0 22.0M44.9 17.4L53.0 30.0M44.9 17.4L43.0 22.0M44.9 17.4L26.0 23.0"
            stroke="#2a7f77"
            stroke-width="1.1"
            fill="none"
            opacity=".45"
          />
          <path
            d="M33.5 6.8L50.6 5.8"
            stroke="#fff"
            stroke-width="2.6"
            stroke-linecap="round"
            opacity=".9"
          />
          <path
            d="M4.0 15.0 L40.0 13.0 L42.0 35.0 L20.0 36.0 L11.0 46.0 L13.0 36.0 L6.0 35.0Z"
            [attr.fill]="url('f-green')"
            stroke="#0f4a2c"
            stroke-width="2"
            stroke-linejoin="round"
          />
          <path
            d="M19.4 30.9L4.0 15.0M19.4 30.9L40.0 13.0M19.4 30.9L42.0 35.0M19.4 30.9L20.0 36.0M19.4 30.9L11.0 46.0M19.4 30.9L13.0 36.0M19.4 30.9L6.0 35.0"
            stroke="#156b3c"
            stroke-width="1.1"
            fill="none"
            opacity=".45"
          />
          <path
            d="M12.2 19.2L30.4 18.2"
            stroke="#fff"
            stroke-width="2.6"
            stroke-linecap="round"
            opacity=".9"
          />
          <path
            d="M11 22L32 21"
            stroke="#fff"
            stroke-width="2.6"
            stroke-linecap="round"
            stroke-linejoin="round"
            fill="none"
            opacity="1"
          />
          <path
            d="M11 29L25 28.5"
            stroke="#fff"
            stroke-width="2.6"
            stroke-linecap="round"
            stroke-linejoin="round"
            fill="none"
            opacity="0.85"
          />
        }
        @case ('statement') {
          <defs>
            <linearGradient [attr.id]="id('gs')" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#fff6d6" />
              <stop offset="0.35" stop-color="#ffd37a" />
              <stop offset="0.75" stop-color="#f0a640" />
              <stop offset="1" stop-color="#c27418" />
            </linearGradient>
          </defs>
          <g transform="rotate(6 32 26)">
            <path
              d="M32.0 1.8 L40.3 9.1 L52.6 8.6 L52.0 18.4 L61.2 25.0 L52.0 31.6 L52.6 41.4 L40.3 40.9 L32.0 48.2 L23.7 40.9 L11.4 41.4 L12.0 31.6 L2.8 25.0 L12.0 18.4 L11.4 8.6 L23.7 9.1 Z"
              [attr.fill]="url('gs')"
              stroke="#5a3a0a"
              stroke-width="2"
              stroke-linejoin="round"
            />
            <path
              d="M14 14 L22 10"
              stroke="#fff"
              stroke-width="3"
              stroke-linecap="round"
            />
            <text
              x="32"
              y="34"
              text-anchor="middle"
              font-family="Impact,36aettenschweiler,'Arial Black',sans-serif"
              font-size="25"
              fill="#2b1a05"
              stroke="#fff8e8"
              stroke-width=".8"
              paint-order="stroke"
            >
              ?!
            </text>
          </g>
        }
        @case ('generictext') {
          <defs>
            <linearGradient
              [attr.id]="id('f-paper')"
              x1="0"
              y1="0"
              x2="1"
              y2="1"
            >
              <stop offset="0" stop-color="#ffffff" />
              <stop offset=".3" stop-color="#f7f3e8" />
              <stop offset=".7" stop-color="#e4dccb" />
              <stop offset="1" stop-color="#cfc4ad" />
            </linearGradient>
            <linearGradient
              [attr.id]="id('f-teal')"
              x1="0"
              y1="0"
              x2="1"
              y2="1"
            >
              <stop offset="0" stop-color="#ecfffb" />
              <stop offset=".3" stop-color="#9fe6dc" />
              <stop offset=".7" stop-color="#4fb5aa" />
              <stop offset="1" stop-color="#2a7f77" />
            </linearGradient>
          </defs>
          <path
            d="M2.0 12.0 L32.0 16.0 L62.0 12.0 L62.0 47.0 L32.0 51.0 L2.0 47.0Z"
            [attr.fill]="url('f-teal')"
            stroke="#16494a"
            stroke-width="2"
            stroke-linejoin="round"
          />
          <path
            d="M5.0 9.0 L31.0 13.0 L31.0 45.0 L5.0 41.0Z"
            [attr.fill]="url('f-paper')"
            stroke="#4a4030"
            stroke-width="2"
            stroke-linejoin="round"
          />
          <path
            d="M18.0 27.0L5.0 9.0M18.0 27.0L31.0 13.0M18.0 27.0L31.0 45.0M18.0 27.0L5.0 41.0"
            stroke="#cfc4ad"
            stroke-width="1.1"
            fill="none"
            opacity=".45"
          />
          <path
            d="M11.4 14.5L24.6 16.5"
            stroke="#fff"
            stroke-width="2.6"
            stroke-linecap="round"
            opacity=".9"
          />
          <path
            d="M33.0 13.0 L59.0 9.0 L59.0 41.0 L33.0 45.0Z"
            [attr.fill]="url('f-paper')"
            stroke="#4a4030"
            stroke-width="2"
            stroke-linejoin="round"
          />
          <path
            d="M46.0 27.0L33.0 13.0M46.0 27.0L59.0 9.0M46.0 27.0L59.0 41.0M46.0 27.0L33.0 45.0"
            stroke="#cfc4ad"
            stroke-width="1.1"
            fill="none"
            opacity=".45"
          />
          <path
            d="M39.4 16.5L52.6 14.5"
            stroke="#fff"
            stroke-width="2.6"
            stroke-linecap="round"
            opacity=".9"
          />
          <path
            d="M9 19L27 21M9 26L27 28M9 33L22 34.5M37 21L55 19M37 28L55 26"
            stroke="#2a7f77"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            fill="none"
            opacity="0.8"
          />
        }
        @case ('image') {
          <defs>
            <linearGradient [attr.id]="id('gb')" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#d7c6ff" />
              <stop offset="1" stop-color="#8c6be0" />
            </linearGradient>
            <linearGradient [attr.id]="id('gm')" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#8fe0b0" />
              <stop offset="1" stop-color="#2f9a5c" />
            </linearGradient>
          </defs>
          <g transform="rotate(-9 32 26)">
            <path
              d="M8 6 L56 6 L56 48 L8 48 Z"
              fill="#fffdf6"
              stroke="#33206b"
              stroke-width="2"
              stroke-linejoin="round"
            />
            <path
              d="M13 11 L51 11 L51 37 L13 37 Z"
              [attr.fill]="url('gb')"
              stroke="#33206b"
              stroke-width="1.6"
            />
            <path
              d="M13 37 L24 24 L31 31 L38 22 L51 37 Z"
              [attr.fill]="url('gm')"
              stroke="#33206b"
              stroke-width="1.6"
              stroke-linejoin="round"
            />
            <path
              d="M24 24 L27 37 M38 22 L41 37"
              stroke="#1f6b45"
              stroke-width="1"
              opacity=".5"
            />
            <circle
              cx="21"
              cy="18"
              r="4"
              fill="#fff36b"
              stroke="#33206b"
              stroke-width="1.4"
            />
            <path
              d="M15 14 L22 13"
              stroke="#fff"
              stroke-width="2"
              stroke-linecap="round"
              opacity=".8"
            />
          </g>
          <path
            d="M24 0 L40 2 L39 9 L23 7 Z"
            fill="#f6ff7c"
            fill-opacity=".85"
            stroke="#8a8a2a"
            stroke-width=".8"
          />
        }
        @case ('post') {
          <defs>
            <linearGradient
              [attr.id]="id('f-orange')"
              x1="0"
              y1="0"
              x2="1"
              y2="1"
            >
              <stop offset="0" stop-color="#ffe7d2" />
              <stop offset=".3" stop-color="#ffb27a" />
              <stop offset=".7" stop-color="#e8783a" />
              <stop offset="1" stop-color="#b04f14" />
            </linearGradient>
            <linearGradient
              [attr.id]="id('f-paper')"
              x1="0"
              y1="0"
              x2="1"
              y2="1"
            >
              <stop offset="0" stop-color="#ffffff" />
              <stop offset=".3" stop-color="#f7f3e8" />
              <stop offset=".7" stop-color="#e4dccb" />
              <stop offset="1" stop-color="#cfc4ad" />
            </linearGradient>
            <linearGradient [attr.id]="id('f-red')" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#ffd6d0" />
              <stop offset=".3" stop-color="#ff7a66" />
              <stop offset=".7" stop-color="#e0402a" />
              <stop offset="1" stop-color="#a82410" />
            </linearGradient>
          </defs>
          <g transform="rotate(8 32 26)">
            <path
              d="M18.0 1.0 L46.0 1.0 L48.0 51.0 L16.0 51.0Z"
              [attr.fill]="url('f-orange')"
              stroke="#6b2c08"
              stroke-width="2"
              stroke-linejoin="round"
            />
            <path
              d="M32.0 26.0L18.0 1.0M32.0 26.0L46.0 1.0M32.0 26.0L48.0 51.0M32.0 26.0L16.0 51.0"
              stroke="#b04f14"
              stroke-width="1.1"
              fill="none"
              opacity=".45"
            />
            <path
              d="M21.0 6.0 L43.0 6.0 L44.0 43.0 L20.0 43.0Z"
              [attr.fill]="url('f-paper')"
              stroke="#4a4030"
              stroke-width="2"
              stroke-linejoin="round"
            />
            <path
              d="M32.0 36.0 L22.0 25.0 L24.0 18.0 L29.0 17.0 L32.0 21.0 L35.0 17.0 L40.0 18.0 L42.0 25.0Z"
              [attr.fill]="url('f-red')"
              stroke="#5a1006"
              stroke-width="2"
              stroke-linejoin="round"
            />
            <path
              d="M32.0 24.0L32.0 36.0M32.0 24.0L22.0 25.0M32.0 24.0L24.0 18.0M32.0 24.0L29.0 17.0M32.0 24.0L32.0 21.0M32.0 24.0L35.0 17.0M32.0 24.0L40.0 18.0M32.0 24.0L42.0 25.0"
              stroke="#a82410"
              stroke-width="1.1"
              fill="none"
              opacity=".45"
            />
            <path
              d="M30.9 31.5L25.9 25.9"
              stroke="#fff"
              stroke-width="2.6"
              stroke-linecap="round"
              opacity=".9"
            />
            <path
              d="M30 47L34 47"
              stroke="#6b2c08"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              fill="none"
              opacity="1"
            />
          </g>
        }
        @case ('source') {
          <defs>
            <linearGradient [attr.id]="id('gk')" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#fbf6ec" />
              <stop offset="0.5" stop-color="#d8c9a8" />
              <stop offset="1" stop-color="#9c8866" />
            </linearGradient>
          </defs>
          <g transform="rotate(-30 32 26)">
            <path
              d="M4 18 L24 18 L30 26 L24 34 L4 34 L-2 26 Z"
              fill="none"
              stroke="#4a3d27"
              stroke-width="9"
              stroke-linejoin="round"
            />
            <path
              d="M4 18 L24 18 L30 26 L24 34 L4 34 L-2 26 Z"
              fill="none"
              [attr.stroke]="url('gk')"
              stroke-width="5"
              stroke-linejoin="round"
            />
            <path
              d="M36 18 L56 18 L62 26 L56 34 L36 34 L30 26 Z"
              fill="none"
              stroke="#4a3d27"
              stroke-width="9"
              stroke-linejoin="round"
            />
            <path
              d="M36 18 L56 18 L62 26 L56 34 L36 34 L30 26 Z"
              fill="none"
              [attr.stroke]="url('gk')"
              stroke-width="5"
              stroke-linejoin="round"
            />
            <path
              d="M18 26 L44 26"
              stroke="#4a3d27"
              stroke-width="9"
              stroke-linecap="round"
            />
            <path
              d="M18 26 L44 26"
              [attr.stroke]="url('gk')"
              stroke-width="5"
              stroke-linecap="round"
            />
            <path
              d="M6 17 L20 17 M38 17 L50 17"
              stroke="#fff"
              stroke-width="1.6"
              stroke-linecap="round"
              opacity=".9"
            />
          </g>
        }
      }
    </svg>
  `,
  styles: [
    `
      :host {
        display: inline-block;
        line-height: 0;
      }

      .sym {
        display: block;
        overflow: visible;
      }
    `,
  ],
})
export class TypIconComponent {
  readonly art = input.required<TypIconArt>();
  readonly breite = input(40);
  private readonly nummer = naechsteNummer++;

  /** Verlauf-IDs je Instanz eindeutig, sonst greifen mehrere Karten auf einer Seite auf denselben Verlauf zu. */
  protected id(name: string): string {
    return `typ-icon-${this.nummer}-${name}`;
  }

  protected url(name: string): string {
    return `url(#${this.id(name)})`;
  }
}
