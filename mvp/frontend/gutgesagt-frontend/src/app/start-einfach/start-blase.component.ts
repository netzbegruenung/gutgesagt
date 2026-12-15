import { ChangeDetectionStrategy, Component, DestroyRef, Injectable, computed, effect, inject, input, signal } from '@angular/core';

import { FarbschemaService } from '../services/farbschema.service';
import { SiegelComponent } from '../shared/components/siegel/siegel.component';
import { HOECHSTE_GUETE, ZIPFEL, siegelFarbe, siegelRand } from '../shared/components/siegel/siegel-zeichnung';

/** Ab Beginn: Die Punkte stocken, laufen noch einmal an, gehen weg; dann steht der Text da. */
export const STOCKEN_MS = 300;
export const WEITER_MS = 450;
export const PUNKTE_WEG_MS = 700;
export const TEXT_MS = 880;
/** Der Daumen: zehn Schritte, der erste so lange nach dem Beginn. */
export const DAUMEN_MS = 960;
export const DAUMEN_SCHRITT_MS = 110;

/** Im Dunkeln dunkler als das Klee des Siegels: Weiß darauf erreicht 5,4:1. */
const KLEE_FLAECHE = 'hsl(145 100% 24%)';

/** Ob die Sprechblase in diesem App-Start schon lief; nur im Arbeitsspeicher. */
@Injectable({ providedIn: 'root' })
export class StartBlaseStand {
  gelaufen = false;
}

/**
 * Die Öffnung der einfachen Startseite: das Logo in groß (Entscheidung Maintainer 15.12.2026, „R1:
 * immer dunkelgrün“). Ohne Konto einmal je App-Start: Tipp-Punkte laufen, stocken und gehen weg,
 * der Slogan steht da, der Daumen dreht in zehn Schritten nach oben, am Ende Funken. Sonst, mit
 * Konto und bei `prefers-reduced-motion` gleich das Endbild.
 *
 * Die Blase ist so hoch wie ihr Text, den Platz nimmt sie von Anfang an ein. Der Text steht sofort
 * im DOM und ist nur durchsichtig; alles andere ist Zierde. Die Hand ist `app-siegel`.
 */
@Component({
  selector: 'app-start-blase',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SiegelComponent],
  templateUrl: './start-blase.component.html',
  styleUrls: ['./start-blase.component.css'],
  host: {
    '[class.da]': 'textDa()',
    '[style.--blase]': 'farbe()',
    '[style.--blase-rand]': 'rand()',
  },
})
export class StartBlaseComponent {
  readonly titel = input.required<string>();
  readonly saetze = input.required<readonly string[]>();
  /** undefined, solange es nicht feststeht; so lange hält die Seite die Blase unsichtbar. */
  readonly angemeldet = input<boolean>();

  readonly ZIPFEL = ZIPFEL;
  private readonly stand = inject(StartBlaseStand);
  private readonly farbschema = inject(FarbschemaService);
  readonly farbe = computed(() => (this.farbschema.dunkel() ? KLEE_FLAECHE : siegelFarbe(HOECHSTE_GUETE)));
  readonly rand = computed(() => (this.farbschema.dunkel() ? 'transparent' : siegelRand(HOECHSTE_GUETE)));

  /** Ob es beim Endbild bleibt: schon gelaufen, reduzierte Bewegung oder seit dem Öffnen einmal angemeldet. */
  private readonly fertig = signal(
    this.stand.gelaufen || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true,
  );
  private readonly endbild = computed(() => this.fertig() || this.angemeldet() === true);

  readonly punkte = signal<'aus' | 'laufen' | 'stocken'>('aus');
  private readonly textAn = signal(false);
  private readonly schritt = signal<number | null>(null);
  readonly textDa = computed(() => this.endbild() || this.textAn());
  readonly daumen = computed(() => (this.endbild() ? HOECHSTE_GUETE : this.schritt()));
  /** Das kleine Nachfedern am Ende, nur nach der Ankunft. */
  readonly federt = computed(() => this.schritt() === HOECHSTE_GUETE);

  private timer: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timer.forEach(clearTimeout));
    effect(() => {
      if (this.angemeldet() === true) {
        // Auch mitten in der Ankunft; nach dem Abmelden auf der offenen Seite beginnt sie nicht
        this.timer.forEach(clearTimeout);
        this.punkte.set('aus');
        this.fertig.set(true);
      } else if (this.angemeldet() === false && !this.fertig() && this.timer.length === 0) {
        this.stand.gelaufen = true;
        this.ankommen();
      }
    });
  }

  private ankommen(): void {
    const nach = (ms: number, tun: () => void) => this.timer.push(setTimeout(tun, ms));
    this.punkte.set('laufen');
    nach(STOCKEN_MS, () => this.punkte.set('stocken'));
    nach(WEITER_MS, () => this.punkte.set('laufen'));
    nach(PUNKTE_WEG_MS, () => this.punkte.set('aus'));
    nach(TEXT_MS, () => this.textAn.set(true));
    for (let g = 1; g <= HOECHSTE_GUETE; g++) {
      nach(DAUMEN_MS + (g - 1) * DAUMEN_SCHRITT_MS, () => this.schritt.set(g));
    }
  }
}
