import { ChangeDetectionStrategy, Component } from '@angular/core';
import { istWinterzeit } from './winterzeit';

/** Eine Flocke: Platz (% der Breite), Größe (px), Falldauer und Vorlauf (s), Abdrift (px). */
interface Flocke {
  links: number;
  groesse: number;
  dauer: number;
  vorlauf: number;
  drift: number;
  /** Groß und unscharf, für Tiefe. */
  fern: boolean;
}

/** Welche Flocken groß und unscharf sind; drei davon unter den ersten 14, die auch am Handy fallen. */
const FERN = [2, 7, 12, 18];

/** Fest statt zufällig. Der negative Vorlauf verteilt die Flocken schon beim Laden über die Höhe. */
const FLOCKEN: Flocke[] = Array.from({ length: 22 }, (_, i) => ({
  // Goldener Schnitt: gleichmäßig über die Breite, ohne Reihen
  links: Math.round(((i * 0.618) % 1) * 1000) / 10,
  groesse: FERN.includes(i) ? 12 + (i % 5) : 4 + ((i * 7) % 6),
  dauer: 20 + ((i * 11) % 17),
  vorlauf: -((i * 13) % 37),
  drift: ((i * 29) % 61) - 30,
  fern: FERN.includes(i),
}));

/**
 * Schnee zwischen den Jahren: reine Zierde über der Seite, ohne Bedienung und ohne Daten. Nur im
 * Zeitfenster aus winterzeit.ts und nur, wenn Bewegung erwünscht ist. Liegt unter Kopf, unterer
 * Leiste und Dialogen.
 */
@Component({
  selector: 'app-winter-schnee',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (aktiv) {
      <div class="winter" aria-hidden="true" data-testid="winter-schnee">
        @for (f of flocken; track $index) {
          <span class="flocke" [class.flocke--fern]="f.fern" [style.left.%]="f.links" [style.width.px]="f.groesse" [style.height.px]="f.groesse"
                [style.animation-duration.s]="f.dauer" [style.animation-delay.s]="f.vorlauf"
                [style.--drift.px]="f.drift"></span>
        }
      </div>
    }
  `,
  styles: `
    .winter {
      position: fixed;
      inset: 0;
      overflow: hidden;
      pointer-events: none;
      z-index: 5;
      /* Kerzenwarmer Schein aus der oberen Ecke */
      background: radial-gradient(120% 45% at 85% 0%, rgba(255, 176, 84, 0.16), transparent 70%);
    }

    .flocke {
      position: absolute;
      top: 0;
      border-radius: 50%;
      /* Weißer Kern mit bläulichem, auslaufendem Rand: auch auf hellem Grund als Schnee lesbar */
      background: radial-gradient(closest-side, #fff 35%, rgba(236, 243, 251, 0.95) 52%, rgba(122, 158, 200, 0.55) 72%, rgba(122, 158, 200, 0));
      opacity: 0.95;
      animation: fallen linear infinite;
    }

    .flocke--fern {
      background: radial-gradient(closest-side, #fff 20%, rgba(196, 214, 236, 0.8) 50%, rgba(122, 158, 200, 0));
      opacity: 0.85;
    }

    :host-context(html[data-theme='dark']) .flocke {
      background: radial-gradient(closest-side, #fff 45%, rgba(255, 255, 255, 0));
      opacity: 0.55;
    }

    :host-context(html[data-theme='dark']) .flocke--fern {
      background: radial-gradient(closest-side, #fff, rgba(255, 255, 255, 0));
      opacity: 0.3;
    }

    :host-context(html[data-theme='dark']) .winter {
      background: radial-gradient(120% 45% at 85% 0%, rgba(255, 168, 76, 0.12), transparent 70%);
    }

    /* Am Handy weniger */
    @media (max-width: 599px) {
      .flocke:nth-child(n + 15) {
        display: none;
      }
    }

    @keyframes fallen {
      from { transform: translate3d(0, -2vh, 0); }
      50% { transform: translate3d(var(--drift), 50vh, 0); }
      to { transform: translate3d(0, 102vh, 0); }
    }

    @media (prefers-reduced-motion: reduce), (forced-colors: active), print {
      .winter {
        display: none;
      }
    }
  `,
})
export class WinterSchneeComponent {
  protected readonly aktiv = istWinterzeit(new Date());
  protected readonly flocken = FLOCKEN;
}
