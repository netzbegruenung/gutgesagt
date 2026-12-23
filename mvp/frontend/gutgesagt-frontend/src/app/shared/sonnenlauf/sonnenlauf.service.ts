import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

import { FarbschemaService } from '../../services/farbschema.service';

/** Dauer eines Sonnenuntergangs bzw. -aufgangs in Millisekunden. */
export const SONNENLAUF_MS = 2500;

/** So viele Stützstellen beschreiben eine Bewegung. */
const SCHRITTE = 60;
/** Wie tief Sonne und Mond unter den Rand der Bahn sinken (Bahnhöhe 38 px). */
const TIEF = 32;

/** Weiche Stufe von 0 bis 1 zwischen a und b. */
function stufe(a: number, b: number, p: number): number {
  const t = Math.min(1, Math.max(0, (p - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function reihe(bild: (p: number) => Keyframe): Keyframe[] {
  return Array.from({ length: SCHRITTE + 1 }, (_, i) => ({ offset: i / SCHRITTE, ...bild(i / SCHRITTE) }));
}

/** Das Gestirn, das untergeht, steht am Ende wieder an seinem Platz. */
const geht = (p: number): Keyframe => ({
  transform: `translateY(${p < 0.6 ? TIEF * stufe(0, 0.34, p) : 0}px)`,
  opacity: p < 0.6 ? 1 : stufe(0.84, 1, p),
});

const kommt = (p: number): Keyframe => ({
  transform: `translateY(${p < 0.25 ? 0 : TIEF * (1 - stufe(0.36, 0.74, p))}px)`,
  opacity: p < 0.25 ? 1 - stufe(0, 0.14, p) : 1,
});

/**
 * Unterwegs ist die Bahn durchscheinend und nimmt die Farbe der Umgebung an; vom Knauf bleibt
 * ein zarter Ring.
 */
const DURCHSCHEINEND = {
  bahn: { backgroundColor: 'rgba(255, 255, 255, 0.04)', borderColor: 'rgba(125, 125, 125, 0.25)' },
  knauf: { backgroundColor: 'rgba(255, 255, 255, 0)', borderColor: 'rgba(110, 120, 110, 0.7)' },
};

function farben(element: Element): Keyframe {
  const { backgroundColor, borderColor } = getComputedStyle(element);
  return { backgroundColor, borderColor };
}

/** Von den alten Farben über durchscheinend zu den neuen; bei 400 ms ist die Bahn schon durchsichtig. */
function ueberblenden(alt: Keyframe, unterwegs: Keyframe, neu: Keyframe): Keyframe[] {
  return [
    { offset: 0, ...alt },
    { offset: 0.14, ...unterwegs },
    { offset: 0.62, ...unterwegs },
    { offset: 1, ...neu },
  ];
}

interface Lauf {
  /** Schema vor dem Tippen. */
  readonly startDunkel: boolean;
  /** Erneut getippt: Die Welle läuft zum Anfang zurück, am Ende gilt wieder das alte Schema. */
  zurueck: boolean;
  beendet: boolean;
  /** Das Schema ist schon gewechselt (Rückruf der Transition gelaufen). */
  gewechselt: boolean;
  animationen: Animation[];
  ebenen: HTMLElement[];
  /** Bahn und Knauf des Umschalters mit ihren Farben vor dem Wechsel. */
  teile: { element: Element; alt: Keyframe; unterwegs: Keyframe }[];
  uebergang?: ViewTransition;
  ab: AbortController;
}

/**
 * Der Wechsel hell/dunkel als Sonnenuntergang bzw. Sonnenaufgang (23.12.2026): Vom Umschalter
 * breitet sich kreisförmig eine weiche Welle aus, im Umschalter sinkt das eine Gestirn und das
 * andere geht auf. Nur beim Tippen auf den Umschalter, nicht beim Laden, nicht beim Wechsel
 * durch das Gerät.
 *
 * Die Seite bleibt dabei bedienbar: Die View Transition nimmt nur das alte Bild auf, die neue
 * Ansicht ist die lebende Seite darunter (styles/sonne.css). Jedes Tippen, Rollen oder
 * Tastendrücken beendet den Lauf sofort und kommt bei der Seite an; nur der Umschalter selbst
 * kehrt ihn um.
 *
 * Ohne die nötigen Funktionen, bei „weniger Bewegung“ und im Kontrastmodus wechselt das Schema
 * sofort.
 */
@Injectable({ providedIn: 'root' })
export class SonnenlaufService {
  private readonly dokument = inject(DOCUMENT);
  private readonly farbschema = inject(FarbschemaService);
  private lauf: Lauf | null = null;
  /** Während eines Laufs das Ziel, sonst null. */
  private readonly ziel = signal<boolean | null>(null);

  /** Was der Umschalter anzeigt: schon während des Laufs das, worauf er zuläuft. */
  readonly dunkel = computed(() => this.ziel() ?? this.farbschema.dunkel());

  constructor() {
    inject(DestroyRef).onDestroy(() => this.beenden());
  }

  umschalten(knopf: HTMLElement): void {
    const lauf = this.lauf;
    if (lauf) {
      lauf.zurueck = !lauf.zurueck;
      this.ziel.set(lauf.startDunkel === lauf.zurueck);
      // playbackRate statt reverse(): reverse() spulte ganz am Anfang ans Ende und blitzte auf
      lauf.animationen.forEach((a) => (a.playbackRate = lauf.zurueck ? -1 : 1));
      // Noch kein Bild gezeigt: nichts zurückzuspielen
      if (lauf.zurueck && lauf.animationen.length && !lauf.animationen[0].currentTime) this.beenden();
      return;
    }
    if (!this.kann()) {
      this.farbschema.umschalten();
      return;
    }
    this.starten(knopf);
  }

  /** Beendet einen laufenden Wechsel sofort im gewählten Schema. */
  beenden(): void {
    const lauf = this.lauf;
    if (!lauf) return;
    this.lauf = null;
    lauf.beendet = true;
    // Vor dem Ende der Transition, sonst stünde für ein Bild das falsche Schema da. Auch vor dem
    // Rückruf sofort, damit ein gleich folgender Lauf vom richtigen Schema ausgeht. Ein Wechsel
    // durch das Gerät während des Laufs bleibt stehen.
    const soll = lauf.startDunkel === lauf.zurueck;
    if ((!lauf.gewechselt || lauf.zurueck) && this.farbschema.dunkel() !== soll) this.farbschema.umschalten();
    lauf.ab.abort();
    lauf.uebergang?.skipTransition();
    // Sonst sänken Sonne und Mond ohne die Bahn weiter, und die Maske gälte noch im nächsten Lauf
    lauf.animationen.forEach((a) => a.cancel());
    lauf.ebenen.forEach((e) => e.remove());
    this.html.classList.remove('gg-vorher', 'gg-lauf', 'gg-abend', 'gg-morgen');
    for (const name of ['x', 'y', 'vor', 'nach', 'weich']) this.html.style.removeProperty(`--gg-${name}`);
    this.ziel.set(null);
  }

  private get html(): HTMLElement {
    return this.dokument.documentElement;
  }

  private kann(): boolean {
    const fenster = this.dokument.defaultView;
    return (
      !!fenster &&
      typeof this.dokument.startViewTransition === 'function' &&
      // Gleichbedeutend mit @property: ohne das liefe der Radius nicht weich
      !!fenster.CSS &&
      'registerProperty' in fenster.CSS &&
      this.dokument.visibilityState === 'visible' &&
      !fenster.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      !fenster.matchMedia('(forced-colors: active)').matches
    );
  }

  private starten(knopf: HTMLElement): void {
    const fenster = this.dokument.defaultView!;
    const lauf: Lauf = {
      startDunkel: this.farbschema.dunkel(),
      zurueck: false,
      beendet: false,
      gewechselt: false,
      animationen: [],
      ebenen: [],
      teile: (['bahn', 'knauf'] as const).flatMap((teil) => {
        const element = knopf.querySelector(`.${teil}`);
        return element ? [{ element, alt: farben(element), unterwegs: DURCHSCHEINEND[teil] }] : [];
      }),
      ab: new AbortController(),
    };
    this.lauf = lauf;
    this.ziel.set(!lauf.startDunkel);

    const breite = fenster.innerWidth;
    const hoehe = fenster.innerHeight;
    const r = knopf.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const weg = Math.hypot(Math.max(x, breite - x), Math.max(y, hoehe - y));
    const vor = 0.85 * weg;
    const nach = 0.7 * weg;
    // Breite des Tauschs, mindestens gut die halbe Bildschirmhöhe
    const weich = Math.max(0.55 * hoehe, 0.4 * weg);
    for (const [name, wert] of Object.entries({ x, y, vor, nach, weich })) {
      this.html.style.setProperty(`--gg-${name}`, `${wert.toFixed(1)}px`);
    }

    this.unterbrechbar(lauf, knopf);
    // Im alten Bild fehlt die Bahn: Sonst schiene ihr stehender Stand durch die durchsichtige neue
    this.html.classList.add('gg-vorher');
    lauf.uebergang = this.dokument.startViewTransition(() => {
      // Läuft auch nach einem frühen Abbruch: Dann hat beenden() das Schema schon gesetzt
      if (lauf.beendet) return;
      if (this.farbschema.dunkel() === lauf.startDunkel) this.farbschema.umschalten();
      lauf.gewechselt = true;
      this.html.classList.remove('gg-vorher');
      this.html.classList.add('gg-lauf', lauf.startDunkel ? 'gg-morgen' : 'gg-abend');
      for (const art of ['alt', 'neu']) {
        const ebene = this.dokument.createElement('div');
        ebene.className = `gg-welle gg-welle--${art}`;
        ebene.setAttribute('aria-hidden', 'true');
        this.dokument.body.appendChild(ebene);
        lauf.ebenen.push(ebene);
      }
    });
    lauf.uebergang.ready
      .then(() => this.bewegen(lauf, knopf, weg, vor, nach))
      .catch(() => this.beendenWenn(lauf));
    // Von außen abgebrochen, etwa durch den Übergang einer Navigation
    lauf.uebergang.finished.catch(() => undefined).then(() => this.beendenWenn(lauf));
  }

  private beendenWenn(lauf: Lauf): void {
    if (this.lauf === lauf) this.beenden();
  }

  private bewegen(lauf: Lauf, knopf: HTMLElement, weg: number, vor: number, nach: number): void {
    if (this.lauf !== lauf) return;
    const radius = reihe((p) => ({ '--gg-r': `${(-vor + (weg + vor + nach) * (0.6 * p + 0.4 * stufe(0, 1, p))).toFixed(1)}px` }));
    const zeit: KeyframeAnimationOptions = { duration: SONNENLAUF_MS, fill: 'both' };
    const maske = this.html.animate(radius, { ...zeit, pseudoElement: '::view-transition-old(root)' });
    lauf.animationen = [maske, ...lauf.ebenen.map((e) => e.animate(radius, zeit))];
    const [sonne, mond] = Array.from(knopf.querySelectorAll('.zeichen'));
    if (sonne && mond) {
      lauf.animationen.push(sonne.animate(reihe(lauf.startDunkel ? kommt : geht), zeit));
      lauf.animationen.push(mond.animate(reihe(lauf.startDunkel ? geht : kommt), zeit));
    }
    for (const { element, alt, unterwegs } of lauf.teile) {
      lauf.animationen.push(element.animate(ueberblenden(alt, unterwegs, farben(element)), zeit));
    }
    maske.onfinish = () => this.beendenWenn(lauf);
    // Schon vor dem ersten Bild erneut getippt
    if (lauf.zurueck) this.beenden();
  }

  /** Jede Eingabe außer am Umschalter beendet den Lauf; die Seite bekommt sie wie immer. */
  private unterbrechbar(lauf: Lauf, knopf: HTMLElement): void {
    const fenster = this.dokument.defaultView!;
    const optionen = { capture: true, passive: true, signal: lauf.ab.signal };
    const aufhoeren = (): void => this.beendenWenn(lauf);
    const amKnopf = (e: Event): boolean => e.target instanceof Node && knopf.contains(e.target);
    fenster.addEventListener('pointerdown', (e) => !amKnopf(e) && aufhoeren(), optionen);
    fenster.addEventListener('keydown', (e) => !(amKnopf(e) && (e.key === 'Enter' || e.key === ' ')) && aufhoeren(), optionen);
    // Ein Finger, der auf dem Umschalter wackelt, soll noch umkehren
    fenster.addEventListener('touchmove', (e) => !amKnopf(e) && aufhoeren(), optionen);
    for (const art of ['wheel', 'resize', 'popstate']) fenster.addEventListener(art, aufhoeren, optionen);
    // Nur die Seite selbst, nicht Reihen, die von allein weiterrollen
    fenster.addEventListener('scroll', aufhoeren, { passive: true, signal: lauf.ab.signal });
    this.dokument.addEventListener('visibilitychange', aufhoeren, optionen);
  }
}
