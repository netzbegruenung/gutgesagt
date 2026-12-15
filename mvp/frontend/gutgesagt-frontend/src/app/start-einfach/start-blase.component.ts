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
/**
 * Mit Konto nur der Daumen, ab sofort und schneller: mit den Funken (0,8 s) zusammen 1,2 s. Die Hand
 * zieht mit 0,6 s Übergang nach, es wirkt als eine Drehung; die Funken beginnen, während sie ausschwingt.
 */
export const KONTO_SCHRITT_MS = 40;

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
 * der Slogan steht da, der Daumen dreht in zehn Schritten nach oben, am Ende Funken. Mit Konto steht
 * der Gruß sofort da, nur der Daumen dreht, einmal je App-Start und schneller. Sonst und bei
 * `prefers-reduced-motion` gleich das Endbild; An- oder Abmelden auf der offenen Seite startet nichts.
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
  /** Solange die Seite die Blase noch unsichtbar hält: Sonst drehte der Daumen ungesehen. */
  readonly wartet = input(false);

  readonly HOECHSTE_GUETE = HOECHSTE_GUETE;
  readonly ZIPFEL = ZIPFEL;
  private readonly stand = inject(StartBlaseStand);
  private readonly farbschema = inject(FarbschemaService);
  readonly farbe = computed(() => (this.farbschema.dunkel() ? KLEE_FLAECHE : siegelFarbe(HOECHSTE_GUETE)));
  readonly rand = computed(() => (this.farbschema.dunkel() ? 'transparent' : siegelRand(HOECHSTE_GUETE)));

  /** Ob es beim Endbild bleibt: schon gelaufen, reduzierte Bewegung oder seit dem Öffnen an- oder abgemeldet. */
  readonly fertig = signal(
    this.stand.gelaufen || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true,
  );

  readonly punkte = signal<'aus' | 'laufen' | 'stocken'>('aus');
  private readonly textAn = signal(false);
  readonly schritt = signal<number | null>(null);
  readonly textDa = computed(() => this.fertig() || this.angemeldet() === true || this.textAn());
  /** Das kleine Nachfedern der Blase am Ende der ganzen Ankunft; mit Konto bewegt sich nur der Daumen. */
  readonly federt = computed(() => this.textAn() && this.schritt() === HOECHSTE_GUETE);

  private timer: ReturnType<typeof setTimeout>[] = [];
  /** Wie die Seite geöffnet wurde; undefined, bis es feststeht. */
  private mitKonto?: boolean;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timer.forEach(clearTimeout));
    effect(() => {
      const an = this.angemeldet();
      if (an === undefined) return;
      this.mitKonto ??= an;
      if (an !== this.mitKonto) {
        // Auch mitten in der Ankunft: gleich das Endbild, und dabei bleibt es
        this.timer.forEach(clearTimeout);
        this.punkte.set('aus');
        this.fertig.set(true);
      } else if (!this.fertig() && !this.wartet() && this.timer.length === 0) {
        this.stand.gelaufen = true;
        if (an) this.daumenDrehen(KONTO_SCHRITT_MS, KONTO_SCHRITT_MS);
        else this.ankommen();
      }
    });
  }

  private ankommen(): void {
    this.punkte.set('laufen');
    this.nach(STOCKEN_MS, () => this.punkte.set('stocken'));
    this.nach(WEITER_MS, () => this.punkte.set('laufen'));
    this.nach(PUNKTE_WEG_MS, () => this.punkte.set('aus'));
    this.nach(TEXT_MS, () => this.textAn.set(true));
    this.daumenDrehen(DAUMEN_MS, DAUMEN_SCHRITT_MS);
  }

  private daumenDrehen(abMs: number, schrittMs: number): void {
    for (let g = 1; g <= HOECHSTE_GUETE; g++) {
      this.nach(abMs + (g - 1) * schrittMs, () => this.schritt.set(g));
    }
  }

  private nach(ms: number, tun: () => void): void {
    this.timer.push(setTimeout(tun, ms));
  }
}
