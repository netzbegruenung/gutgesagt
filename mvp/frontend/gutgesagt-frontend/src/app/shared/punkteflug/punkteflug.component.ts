import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { FEIER_BEWEGUNG } from '../feier/feier-keim.component';
import { ROUTES } from '../constants/app.constants';
import { PunkteflugService } from './punkteflug.service';
import { Flug, Levelstand, anteil, blueten, flugAnsage, setzlingLabel, sternAnzahl } from './punkteflug';

/** Pfad des Sternchens wie stern_pfad() im BDK-Set (werbematerial/bau.py), Maß 32. */
function sternPfad(cx: number, cy: number, aussen: number, innen: number): string {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const winkel = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? innen : aussen;
    d += `${i ? ' L' : 'M'}${(cx + r * Math.cos(winkel)).toFixed(2)} ${(cy + r * Math.sin(winkel)).toFixed(2)}`;
  }
  return `${d}Z`;
}
export const STERN_PFAD = sternPfad(16, 17.2, 13.4, 6.9);
/** Funkeln am Sternchen (BDK-Set) */
const FUNKELN = 'M24 3.5 Q24 6.5 27 6.5 Q24 6.5 24 9.5 Q24 6.5 21 6.5 Q24 6.5 24 3.5Z';

/** Blätter am Stiel: ab welchem Anteil, Seite, Höhe (Bildsprache wie feier-keim). */
const BLAETTER: ReadonlyArray<readonly [number, 'links' | 'rechts', number]> = [
  [0.2, 'links', 118],
  [0.4, 'rechts', 106],
  [0.6, 'links', 96],
  [0.8, 'rechts', 82],
];

/** Sechs Blütenblätter um (cx|cy) im Abstand r, Maß wie im Klickdummy. */
function bluetenblaetter(cx: number, cy: number, r: number) {
  return Array.from({ length: 6 }, (_, i) => {
    const w = (i * Math.PI) / 3;
    return { cx: +(cx + Math.cos(w) * r).toFixed(1), cy: +(cy + Math.sin(w) * r).toFixed(1), dreh: i * 60 };
  });
}

function blattPfad(seite: 'links' | 'rechts', y: number): string {
  return seite === 'links'
    ? `M60 ${y} C49 ${y} 40 ${y - 7} 37 ${y - 18} C49 ${y - 19} 58 ${y - 11} 60 ${y} Z`
    : `M60 ${y} C71 ${y - 1} 81 ${y - 9} 84 ${y - 21} C71 ${y - 21} 62 ${y - 13} 60 ${y} Z`;
}

/** Pause vor dem Abflug, damit der Chip erst zu sehen ist; Flugdauer und Abstand der Sterne. */
const VOR_FLUG_MS = 350;
const FLUG_MS = 900;
const ABSTAND_MS = 140;
/** So lange blüht der Setzling, bevor das Level-up aufgeht. */
const BLUEHEN_MS = 700;

/**
 * Der Setzling (Punkteflug, Variante B, #564): am Desktop ein Topf am rechten Rand, schmaler
 * eine Pille unten rechts. Nach einer Aktion mit Punkten fliegen Sternchen vom Ort der
 * Aktion in den Topf, der Stiel wächst, Blätter kommen, die Knospe schwillt; ist er voll,
 * blüht die Knospe, „Level N!“ geht auf, danach steht die Blüte im Beet und ein neuer Keim
 * beginnt. Mit „Bewegung reduzieren“ fliegt nichts, der Setzling steht sofort auf dem neuen
 * Stand. Die Zahlen stehen nur im zugänglichen Namen und in der Ansage; sichtbar ist nur
 * das Level. Ein Klick führt zum Fortschritt.
 */
@Component({
  selector: 'app-punkteflug',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './punkteflug.component.html',
  styleUrls: ['./punkteflug.component.css'],
  host: { '[class.bewegt]': 'bewegt' },
})
export class PunkteflugComponent {
  private readonly dienst = inject(PunkteflugService);
  private readonly injector = inject(Injector);
  readonly bewegt = inject(FEIER_BEWEGUNG);
  readonly fortschritt = ROUTES.FORTSCHRITT;
  readonly sternPfad = STERN_PFAD;
  readonly funkeln = FUNKELN;
  readonly bluetenblaetter = bluetenblaetter(60, 56, 8.75);
  readonly miniBlaetter = bluetenblaetter(20, 16, 6.3);
  /** Die volle Pflanze im Level-up */
  readonly blaetterVoll = BLAETTER.map(([, seite, y]) => ({ seite, d: blattPfad(seite, y) }));

  private readonly topf = viewChild<ElementRef<HTMLElement>>('topf');
  private readonly weiter = viewChild<ElementRef<HTMLButtonElement>>('weiter');

  /** Während des Flugs: der Stand, der gerade zu sehen ist (wächst mit jedem Stern). */
  private readonly zwischen = signal<Levelstand | null>(null);
  /** Der Setzling blüht (voll, kurz vor dem Level-up). */
  readonly blueht = signal(false);
  /** Das offene Level-up; null: zu. */
  readonly feier = signal<Flug | null>(null);
  readonly ansage = signal('');
  readonly wackelt = signal(0);

  readonly stand = computed(() => this.zwischen() ?? this.dienst.stand());
  readonly anteil = computed(() => anteil(this.stand()));
  readonly label = computed(() => {
    const s = this.stand();
    return s ? setzlingLabel(s) : '';
  });
  readonly beet = computed(() => Array.from({ length: blueten(this.stand()?.level ?? 1) }, (_, i) => i));

  /** Wächst mit dem Anteil: Spitze des Stiels, Blätter, Größe der Knospe. */
  readonly spitze = computed(() => 110 - this.anteil() * 66);
  readonly stiel = computed(() => {
    const top = this.spitze();
    return `M60 156 C58 ${(150 - (150 - top) * 0.35).toFixed(1)} 62 ${(150 - (150 - top) * 0.7).toFixed(1)} 60 ${top.toFixed(1)}`;
  });
  readonly kopf = computed(() => `translate(0 ${(this.spitze() - 70).toFixed(1)})`);
  readonly knospe = computed(() => (0.55 + 0.45 * this.anteil()).toFixed(3));
  readonly blaetter = computed(() =>
    BLAETTER.map(([ab, seite, y]) => ({
      seite,
      da: this.anteil() >= ab,
      d: blattPfad(seite, y),
    })),
  );

  /** Wo zuletzt geklickt oder getippt wurde: Dort starten die Sterne, wenn die Aktion keine eigene Quelle zeigt. */
  private letzteQuelle: Element | null = null;
  private vorFeier: HTMLElement | null = null;
  private abbrechen = false;

  constructor() {
    const merken = (e: Event) => (this.letzteQuelle = e.target instanceof Element ? e.target : null);
    document.addEventListener('pointerdown', merken, true);
    inject(DestroyRef).onDestroy(() => {
      this.abbrechen = true;
      document.removeEventListener('pointerdown', merken, true);
    });
    effect(() => {
      const flug = this.dienst.flug();
      if (flug) {
        untracked(() => void this.fliegen(flug));
      }
    });
    // Kein Stand mehr (abgemeldet, Spielgefühl „Aus“, Schalter aus): auch kein Level-up und kein Zwischenstand
    effect(() => {
      if (!this.dienst.stand()) {
        untracked(() => {
          this.feier.set(null);
          this.blueht.set(false);
          this.zwischen.set(null);
          this.vorFeier = null;
        });
      }
    });
  }

  private warten(ms: number): Promise<void> {
    return new Promise((fertig) => setTimeout(fertig, ms));
  }

  private async fliegen(flug: Flug): Promise<void> {
    const vorher = flug.vorher;
    if (this.bewegt && vorher && flug.dazu > 0) {
      await this.warten(VOR_FLUG_MS);
      const anzahl = sternAnzahl(flug.dazu);
      // Bis zum Level-up füllt er sich ganz, sonst bis zum neuen Stand
      const ziel = flug.levelUp ? vorher.spanne : flug.nachher.punkte;
      let gelandet = 0;
      await Promise.all(
        Array.from({ length: anzahl }, (_, i) =>
          this.stern(i).then(() => {
            if (this.dienst.flug()?.id !== flug.id) {
              return;
            }
            gelandet++;
            const punkte = Math.round(vorher.punkte + ((ziel - vorher.punkte) * gelandet) / anzahl);
            this.zwischen.set({ level: vorher.level, punkte, spanne: vorher.spanne });
            this.wackelt.update((n) => n + 1);
          }),
        ),
      );
    }
    if (this.abbrechen || this.dienst.flug()?.id !== flug.id) {
      return;
    }
    this.ansage.set(flugAnsage(flug));
    if (!flug.levelUp) {
      this.zwischen.set(null);
      this.dienst.angekommen(flug);
      return;
    }
    // Voll: Die Knospe blüht, dann das Level-up
    this.zwischen.set(vorher ? { level: vorher.level, punkte: vorher.spanne, spanne: vorher.spanne } : null);
    this.blueht.set(true);
    if (this.bewegt) {
      await this.warten(BLUEHEN_MS);
      if (this.abbrechen || this.dienst.flug()?.id !== flug.id) {
        return;
      }
    }
    this.feierOeffnen(flug);
  }

  /** Ein Sternchen von der Quelle zum Topf; ohne Ziel oder Animation sofort fertig. */
  private stern(i: number): Promise<void> {
    const ziel = this.topf()?.nativeElement.querySelector('svg') ?? this.topf()?.nativeElement;
    if (!ziel || typeof document.body.animate !== 'function') {
      return Promise.resolve();
    }
    const von = this.quelle();
    const nach = ziel.getBoundingClientRect();
    const x0 = von.x - 15 + (i - 1) * 18;
    const y0 = von.y - 15;
    const x1 = nach.left + nach.width / 2 - 15;
    const y1 = nach.top + nach.height * 0.45 - 15;
    const mx = (x0 + x1) / 2 + (i % 2 ? 40 : -30);
    const my = Math.max(8, Math.min(y0, y1) - 120 - i * 20);
    const flieger = document.createElement('div');
    flieger.className = 'punkteflug-stern';
    flieger.setAttribute('aria-hidden', 'true');
    // Am body, außerhalb der Komponente: Maße und Farben (Theme-Tokens) direkt am Element
    flieger.style.cssText =
      'position:fixed;left:0;top:0;width:30px;height:30px;z-index:1100;pointer-events:none;will-change:transform';
    flieger.innerHTML =
      `<svg viewBox="0 0 32 32" width="30" height="30" focusable="false">` +
      `<path d="${STERN_PFAD}" style="fill:var(--stern-grund);stroke:var(--stern-rand);stroke-width:2.6;stroke-linejoin:round"/>` +
      `<path d="${FUNKELN}" style="fill:var(--stern-rand)"/></svg>`;
    document.body.appendChild(flieger);
    const animation = flieger.animate(
      [
        { transform: `translate(${x0}px,${y0}px) scale(1) rotate(0deg)`, offset: 0 },
        { transform: `translate(${x0}px,${y0 - 30}px) scale(1.35) rotate(-20deg)`, offset: 0.15 },
        { transform: `translate(${mx}px,${my}px) scale(1.1) rotate(120deg)`, offset: 0.55 },
        { transform: `translate(${x1}px,${y1}px) scale(0.55) rotate(300deg)`, offset: 1 },
      ],
      { duration: FLUG_MS, delay: i * ABSTAND_MS, easing: 'cubic-bezier(.45,.05,.4,1)', fill: 'both' },
    );
    return animation.finished.then(
      () => flieger.remove(),
      () => flieger.remove(),
    );
  }

  /** Mitte der Quelle: ein Element mit `data-punkteflug-quelle`, sonst der letzte Klick, sonst die Bildmitte. */
  private quelle(): { x: number; y: number } {
    for (const kandidat of [document.querySelector('[data-punkteflug-quelle]'), this.letzteQuelle]) {
      if (kandidat?.isConnected) {
        const r = kandidat.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight) {
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
      }
    }
    return { x: innerWidth / 2, y: innerHeight / 2 };
  }

  private feierOeffnen(flug: Flug): void {
    // Ist schon ein Level-up offen, bleibt der Fokus-Rückweg der vom ersten
    if (!this.feier()) {
      const aktiv = document.activeElement;
      this.vorFeier = aktiv instanceof HTMLElement && aktiv !== document.body ? aktiv : null;
    }
    this.feier.set(flug);
    afterNextRender(() => this.weiter()?.nativeElement.focus(), { injector: this.injector });
  }

  /** „Weiter“ oder Escape: Die Blüte geht ins Beet, ein neuer Keim beginnt. */
  feierSchliessen(): void {
    const flug = this.feier();
    if (!flug) {
      return;
    }
    this.feier.set(null);
    this.blueht.set(false);
    this.zwischen.set(null);
    this.dienst.angekommen(flug);
    const zurueck = this.vorFeier?.isConnected ? this.vorFeier : null;
    this.vorFeier = null;
    zurueck?.focus();
  }

  /** Im Level-up bleibt der Fokus auf „Weiter“ (einziges Bedienelement). */
  feierTaste(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.feierSchliessen();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      this.weiter()?.nativeElement.focus();
    }
  }
}
