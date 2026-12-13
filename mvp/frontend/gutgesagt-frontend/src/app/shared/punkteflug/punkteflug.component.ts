import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';

import { FEIER_BEWEGUNG } from '../feier/feier-keim.component';
import { ROUTES } from '../constants/app.constants';
import { PunkteflugService } from './punkteflug.service';
import { BuehneService } from '../buehne/buehne.service';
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

/** Maße der Pille am schmalen Rand (punkteflug.component.css), großzügig für längere Level-Texte. */
const PILLE_BIS_PX = 1280;
const PILLE_HOEHE_PX = 56;
const PILLE_BREITE_PX = 180;

/** Bis der Setzling hereingefahren ist; Flugdauer und Abstand der Sterne. */
const VOR_FLUG_MS = 350;
const FLUG_MS = 900;
const ABSTAND_MS = 140;
/** So lange blüht er mit „Level N!“, bevor die Blüte ins Beet geht. */
export const LEVELUP_MS = 2000;
/** So lange bleibt er nach der Landung draußen; nach Hover oder Fokus etwas kürzer. */
export const DRAUSSEN_MS = 2500;
export const NACH_HALTEN_MS = 1500;

/**
 * Der Setzling (Punkteflug, Variante B, #564).
 *
 * `ort="seite"`: dauerhaft und groß oben auf der Seite Fortschritt.
 * `ort="rand"` (in der App einmal): sonst nicht zu sehen. Nach einer Aktion mit Punkten fährt er
 * vom rechten Rand herein (schmal: als Pille unten rechts), die Sternchen fliegen vom Ort der
 * Aktion hinein, er wächst, und nach DRAUSSEN_MS fährt er wieder hinaus. Hover oder Fokus halten
 * ihn draußen, Antippen führt zum Fortschritt. Mehrere Aktionen kurz hintereinander bündelt er:
 * Er bleibt draußen, der neue Flug setzt am Stand des vorigen an. Steht der Setzling auf der
 * Seite, fliegen die Sterne zu ihm, und der am Rand bleibt drin.
 *
 * Level-up ohne Dialog: Die Knospe blüht, „Level N!“ steht im Setzling, er bleibt länger draußen;
 * danach geht die Blüte ins Beet, ein neuer Keim beginnt. Die Ansage kommt über aria-live.
 * Den Fokus nimmt er nie. Mit „Bewegung reduzieren“ blendet er nur kurz ein, kein Flug.
 */
@Component({
  selector: 'app-punkteflug',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './punkteflug.component.html',
  styleUrls: ['./punkteflug.component.css'],
  host: {
    '[class.bewegt]': 'bewegt',
    '[class.seite]': "ort() === 'seite'",
    '[class.draussen]': 'sichtbar()',
    '[class.oben]': 'oben()',
  },
})
export class PunkteflugComponent {
  private readonly dienst = inject(PunkteflugService);
  readonly bewegt = inject(FEIER_BEWEGUNG);
  readonly ort = input<'rand' | 'seite'>('rand');
  readonly fortschritt = ROUTES.FORTSCHRITT;
  readonly sternPfad = STERN_PFAD;
  readonly funkeln = FUNKELN;
  readonly bluetenblaetter = bluetenblaetter(60, 56, 8.75);
  readonly miniBlaetter = bluetenblaetter(20, 16, 6.3);

  private readonly topf = viewChild<ElementRef<HTMLElement>>('topf');

  /** Während des Flugs: der Stand, der gerade zu sehen ist (wächst mit jedem Stern). */
  private readonly zwischen = signal<Levelstand | null>(null);
  /** Der Setzling blüht (voll, Level-up). */
  readonly blueht = signal(false);
  /** Gerade erreichtes Level: steht als „Level N!“ im Setzling, bis er hinausfährt. */
  readonly levelNeu = signal<number | null>(null);
  /** Nur am Rand: hereingefahren. */
  readonly draussen = signal(false);
  readonly ansage = signal('');
  readonly wackelt = signal(0);
  /** Kopieren bleibt frei: Unten läge die Pille über einem Kopieren-Knopf, also oben (Bühne). */
  readonly oben = signal(false);
  private readonly buehne = inject(BuehneService);

  readonly stand = computed(() => this.zwischen() ?? this.dienst.stand());
  /**
   * Auf der Seite immer (mit Stand). Am Rand nur nach Punkten, und nie, solange der Setzling
   * auf der Seite steht (etwa nach Antippen der Pille auf Fortschritt).
   */
  readonly sichtbar = computed(
    () => !!this.stand() && (this.ort() === 'seite' || (this.draussen() && !this.dienst.aufSeite())),
  );
  readonly anteil = computed(() => anteil(this.stand()));
  readonly label = computed(() => {
    const s = this.stand();
    return s ? setzlingLabel(s, this.ort() === 'rand') : '';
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
  private abbrechen = false;
  /** Maus darüber und Fokus darin halten ihn draußen, getrennt: Das eine endet ohne das andere. */
  private hover = false;
  private fokus = false;
  private uhr: ReturnType<typeof setTimeout> | null = null;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private get gehalten(): boolean {
    return this.hover || this.fokus || this.host.nativeElement.contains(document.activeElement);
  }

  constructor() {
    const merken = (e: Event) => (this.letzteQuelle = e.target instanceof Element ? e.target : null);
    document.addEventListener('pointerdown', merken, true);
    const ende = inject(DestroyRef);
    ende.onDestroy(() => {
      this.abbrechen = true;
      this.uhrAus();
      document.removeEventListener('pointerdown', merken, true);
      if (this.ort() === 'seite') {
        this.dienst.seiteAus();
      }
    });
    // Auf der Seite meldet er sich an: Dann fliegen die Sterne zu ihm, nicht zum Rand
    effect(() => {
      if (this.ort() === 'seite') {
        untracked(() => this.dienst.seiteAn());
      }
    });
    // Jeden Flug zeigt genau ein Setzling: der, der ihn zuerst übernimmt (auf der Seite, wenn es
    // ihn gibt). Entsteht der auf der Seite mitten im Flug, fliegt der am Rand unsichtbar zu Ende.
    effect(() => {
      const flug = this.dienst.flug();
      if (flug && !flug.ziel && this.zustaendig()) {
        flug.ziel = this;
        untracked(() => void this.fliegen(flug));
      }
    });
    // Wieder drin: Die Rückmeldung ist vorbei, die Bühne frei für die nächste Stimme
    effect(() => {
      if (this.ort() === 'rand' && !this.draussen()) {
        untracked(() => this.buehne.abmelden('punkteflug'));
      }
    });
    // Kein Stand mehr (abgemeldet, Spielgefühl „Aus“, Schalter aus): drin, ohne Zwischenstand
    effect(() => {
      if (!this.dienst.stand()) {
        untracked(() => this.zuruecksetzen());
      }
    });
  }

  /** Den Flug zeigt der Setzling auf der Seite, wenn es ihn gibt, sonst der am Rand. */
  private zustaendig(): boolean {
    return this.ort() === 'seite' || !this.dienst.aufSeite();
  }

  private zuruecksetzen(): void {
    this.uhrAus();
    this.draussen.set(false);
    this.blueht.set(false);
    this.levelNeu.set(null);
    this.zwischen.set(null);
  }

  private warten(ms: number): Promise<void> {
    return new Promise((fertig) => setTimeout(fertig, ms));
  }

  private uhrAus(): void {
    if (this.uhr !== null) {
      clearTimeout(this.uhr);
      this.uhr = null;
    }
  }

  /** Nach `ms` wieder hinausfahren, außer er wird gehalten oder ein neuer Flug kommt. */
  private spaeterHinaus(ms: number): void {
    this.uhrAus();
    if (this.ort() === 'seite') {
      this.uhr = setTimeout(() => this.levelNeu.set(null), ms);
      return;
    }
    if (this.gehalten) {
      return;
    }
    this.uhr = setTimeout(() => {
      this.uhr = null;
      if (!this.gehalten && !this.eigenerFlug()) {
        this.draussen.set(false);
        this.levelNeu.set(null);
      }
    }, ms);
  }

  /** Läuft gerade ein Flug, den dieser Setzling zeigt? */
  private eigenerFlug(): boolean {
    return this.dienst.flug()?.ziel === this;
  }

  /** Hover oder Fokus: draußen bleiben; endet beides, etwas kürzer warten. */
  halten(art: 'hover' | 'fokus', an: boolean): void {
    this[art] = an;
    if (this.hover || this.fokus) {
      this.uhrAus();
    } else if (this.draussen() && !this.eigenerFlug()) {
      this.spaeterHinaus(NACH_HALTEN_MS);
    }
  }

  /** Angetippt: Es geht zum Fortschritt, dort steht er groß; der am Rand ist fertig. */
  angetippt(): void {
    this.hover = false;
    this.fokus = false;
    this.uhrAus();
    this.draussen.set(false);
    this.levelNeu.set(null);
  }

  /**
   * Der Flug ist nicht mehr der laufende. Zeigt dieser Setzling schon den neuen, macht der
   * weiter; sonst (anderer Setzling, kein Flug) eigene Zwischenzustände weg und später hinaus.
   */
  private abgeloest(): void {
    if (this.abbrechen || this.eigenerFlug()) {
      return;
    }
    this.zwischen.set(null);
    this.blueht.set(false);
    this.spaeterHinaus(DRAUSSEN_MS);
  }

  private async fliegen(flug: Flug): Promise<void> {
    this.uhrAus();
    this.blueht.set(false);
    // Schmal als Pille unten rechts (bis 1279 px): nach oben, wenn sie dort Kopieren verdeckte
    if (this.ort() === 'rand' && !this.draussen()) {
      this.oben.set(innerWidth < PILLE_BIS_PX && this.buehne.lage(PILLE_HOEHE_PX, PILLE_BREITE_PX) === 'oben');
    }
    this.draussen.set(true);
    const vorher = flug.vorher;
    if (this.bewegt && vorher && flug.dazu > 0) {
      // Erst hereinfahren, dann fliegen
      await this.warten(VOR_FLUG_MS);
      if (this.abbrechen || this.dienst.flug()?.id !== flug.id) {
        this.abgeloest();
        return;
      }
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
      this.abgeloest();
      return;
    }
    this.ansage.set(flugAnsage(flug));
    if (flug.levelUp) {
      // Voll: Die Knospe blüht, „Level N!“ steht im Setzling, er bleibt länger draußen
      this.zwischen.set(vorher ? { level: vorher.level, punkte: vorher.spanne, spanne: vorher.spanne } : null);
      this.blueht.set(true);
      this.levelNeu.set(flug.nachher.level);
      await this.warten(LEVELUP_MS);
      if (this.abbrechen || this.dienst.flug()?.id !== flug.id) {
        this.abgeloest();
        return;
      }
      this.blueht.set(false);
    }
    // Die Blüte geht ins Beet, ein neuer Keim beginnt (bzw. der neue Stand steht)
    this.zwischen.set(null);
    this.dienst.angekommen(flug);
    this.spaeterHinaus(DRAUSSEN_MS);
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
}
