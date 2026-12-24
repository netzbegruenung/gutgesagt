import { ChangeDetectionStrategy, Component, DestroyRef, NgZone, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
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

/** So lange dauert ein Gestöber, das Ausblenden in der letzten Sekunde eingerechnet. */
export const GESTOEBER_MS = 4500;

/**
 * Fest statt zufällig. Der negative Vorlauf verteilt die Flocken schon beim Start über die oberen
 * drei Viertel; so ist keine vor Ende des Gestöbers unten angekommen.
 */
const FLOCKEN: Flocke[] = Array.from({ length: 22 }, (_, i) => {
  const dauer = 20 + ((i * 11) % 17);
  return {
    // Goldener Schnitt: gleichmäßig über die Breite, ohne Reihen
    links: Math.round(((i * 0.618) % 1) * 1000) / 10,
    groesse: FERN.includes(i) ? 12 + (i % 5) : 4 + ((i * 7) % 6),
    dauer,
    vorlauf: -(((i * 13) % 37) / 37) * 0.75 * dauer,
    drift: ((i * 29) % 61) - 30,
    fern: FERN.includes(i),
  };
});

/**
 * Schnee zwischen den Jahren: reine Zierde über der Seite, ohne Bedienung und ohne Daten. Nur im
 * Zeitfenster aus winterzeit.ts und nur, wenn Bewegung erwünscht ist. Der warme Schein steht still
 * und bleibt; die Flocken sind nur ein kurzes Gestöber beim Start und nach jedem Seitenwechsel
 * (WCAG 2.2.2: unter fünf Sekunden, dann Stillstand, ohne Knopf zum Anhalten).
 *
 * Liegt unter dem Kopf am Handy, der unteren Leiste, Overlays und Dialogen; am Desktop auch über
 * Kopf und klebenden Leisten, rein optisch.
 */
@Component({
  selector: 'app-winter-schnee',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (aktiv()) {
      <div class="winter schein" aria-hidden="true" data-testid="winter-schein"></div>
    }
    @if (gestoeber()) {
      <div class="winter gestoeber" aria-hidden="true" data-testid="winter-gestoeber"
           [style.animation-delay.ms]="ausblendenAb">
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
    }

    /* Kerzenwarmer Schein aus der oberen Ecke; mehr als 0.06 nähme leiser Schrift im Hellen den Kontrast */
    .schein {
      background: radial-gradient(120% 45% at 85% 0%, rgba(255, 176, 84, 0.06), transparent 70%);
    }

    /* Die letzte Sekunde; ab wann, setzt die Vorlage aus GESTOEBER_MS */
    .gestoeber {
      animation: ausblenden 1s linear forwards;
    }

    .flocke {
      position: absolute;
      top: 0;
      border-radius: 50%;
      /* Weißer Kern mit bläulichem, auslaufendem Rand: auch auf hellem Grund als Schnee lesbar */
      background: radial-gradient(closest-side, #fff 35%, rgba(236, 243, 251, 0.95) 52%, rgba(122, 158, 200, 0.55) 72%, rgba(122, 158, 200, 0));
      opacity: 0.75;
      animation: fallen linear;
    }

    .flocke--fern {
      background: radial-gradient(closest-side, #fff 20%, rgba(196, 214, 236, 0.8) 50%, rgba(122, 158, 200, 0));
      opacity: 0.55;
    }

    :host-context(html[data-theme='dark']) .flocke {
      background: radial-gradient(closest-side, #fff 45%, rgba(255, 255, 255, 0));
      opacity: 0.55;
    }

    :host-context(html[data-theme='dark']) .flocke--fern {
      background: radial-gradient(closest-side, #fff, rgba(255, 255, 255, 0));
      opacity: 0.3;
    }

    :host-context(html[data-theme='dark']) .schein {
      background: radial-gradient(120% 45% at 85% 0%, rgba(255, 168, 76, 0.12), transparent 70%);
    }

    /* Am Handy weniger */
    @media (max-width: 599px) {
      .flocke:nth-child(n + 15) {
        display: none;
      }
    }

    @keyframes fallen {
      from { transform: translate3d(0, -20px, 0); }
      50% { transform: translate3d(var(--drift), 50vh, 0); }
      to { transform: translate3d(0, 102vh, 0); }
    }

    @keyframes ausblenden {
      to { opacity: 0; }
    }

    @media (prefers-reduced-motion: reduce), (forced-colors: active), print {
      .winter {
        display: none;
      }
    }
  `,
})
export class WinterSchneeComponent {
  protected readonly aktiv = signal(false);
  protected readonly gestoeber = signal(false);
  protected readonly flocken = FLOCKEN;
  protected readonly ausblendenAb = GESTOEBER_MS - 1000;
  private readonly zone = inject(NgZone);
  private ende?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(Router)
      .events.pipe(
        filter((ereignis) => ereignis instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.schneien());
    inject(DestroyRef).onDestroy(() => clearTimeout(this.ende));
    this.schneien();
  }

  /**
   * Das Zeitfenster jedes Mal neu: Eine offen gelassene App hört am 2.1. auf. Läuft schon ein
   * Gestöber, bleibt es bei dessen Ende, sonst reihten sich Wechsel zu Dauerschnee.
   */
  private schneien(): void {
    this.aktiv.set(istWinterzeit(new Date()));
    if (!this.aktiv() || this.gestoeber()) {
      return;
    }
    this.gestoeber.set(true);
    // Außerhalb der Zone: Die Zierde soll die App nicht als beschäftigt gelten lassen
    this.zone.runOutsideAngular(() => {
      this.ende = setTimeout(() => {
        this.ende = undefined;
        this.gestoeber.set(false);
      }, GESTOEBER_MS);
    });
  }
}
