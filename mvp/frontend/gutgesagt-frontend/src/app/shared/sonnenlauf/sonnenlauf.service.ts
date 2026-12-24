import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

import { FarbschemaService } from '../../services/farbschema.service';
import { ABEND_MS, Bild, Lage, MORGEN_MS, abend, morgen } from './sonnenlauf-bild';

/** So viele Millisekunden liegen höchstens zwischen zwei Stützstellen einer Bewegung. */
const TAKT = 40;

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
  uebergang?: ViewTransition;
  ab: AbortController;
}

/**
 * Der Wechsel hell/dunkel als Sonnenuntergang bzw. Sonnenaufgang (23.12.2026): Die Sonne
 * verlässt den Umschalter und geht hinter dem gelben Band unter, der Mond kommt von dort; um die
 * Sonne zieht sich die Nacht zusammen bzw. breitet sich der Tag aus, danach zünden die Röhren
 * des Nachtbilds. Nur beim Tippen auf den Umschalter, nicht beim Laden, nicht beim Wechsel durch
 * das Gerät.
 *
 * Die Seite bleibt dabei bedienbar: Die View Transition nimmt nur das alte Bild des Inhalts auf
 * (ohne Grund), die neue Ansicht ist die lebende Seite darunter; Sonne und Mond ziehen im Grund
 * (HimmelComponent) und damit hinter allem (styles/sonne.css). Jedes Tippen, Rollen oder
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
  /** Der Grund der Seite (HimmelComponent): Dort ziehen die Gestirne. */
  himmel: HTMLElement | null = null;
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
    for (const name of ['vor', 'nach', 'weich', 'oben-rand', 'hoch']) this.html.style.removeProperty(`--gg-${name}`);
    this.ziel.set(null);
  }

  private get html(): HTMLElement {
    return this.dokument.documentElement;
  }

  private kann(): boolean {
    const fenster = this.dokument.defaultView;
    return (
      !!fenster &&
      !!this.himmel &&
      // In der Verwaltung gibt es keinen Grund, in dem die Sonne ziehen könnte
      !this.dokument.querySelector('app-admin-layout') &&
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
    const startDunkel = this.farbschema.dunkel();
    const lauf: Lauf = {
      startDunkel,
      zurueck: false,
      beendet: false,
      gewechselt: false,
      animationen: [],
      ebenen: [],
      ab: new AbortController(),
    };
    this.lauf = lauf;
    this.ziel.set(!startDunkel);

    const lage = this.messen(knopf);
    const masse = {
      // So weit reichen die Farben der Welle zu beiden Seiten, so breit ist der Tausch
      vor: 0.42 * lage.hoehe,
      nach: 0.38 * lage.hoehe,
      weich: 0.17 * lage.hoehe,
      'oben-rand': lage.oben,
      hoch: lage.horizont - 40 - lage.oben,
    };
    for (const [name, wert] of Object.entries(masse)) this.html.style.setProperty(`--gg-${name}`, `${wert.toFixed(1)}px`);

    this.unterbrechbar(lauf, knopf);
    // Ins alte Bild kommt nur der Inhalt, ohne den Umschalter: Er lebt während des Laufs
    this.html.classList.add('gg-vorher');
    lauf.uebergang = this.dokument.startViewTransition(() => {
      // Läuft auch nach einem frühen Abbruch: Dann hat beenden() das Schema schon gesetzt
      if (lauf.beendet) return;
      if (this.farbschema.dunkel() === startDunkel) this.farbschema.umschalten();
      lauf.gewechselt = true;
      this.html.classList.remove('gg-vorher');
      this.html.classList.add('gg-lauf', startDunkel ? 'gg-morgen' : 'gg-abend');
      // Die Farben der Welle je Seite der Kante; die der alten Seite liegen über dem alten Bild
      for (const seite of ['tag', 'nacht']) {
        const ebene = this.dokument.createElement('div');
        ebene.className = `gg-welle gg-welle--${seite}`;
        ebene.setAttribute('aria-hidden', 'true');
        this.dokument.body.appendChild(ebene);
        lauf.ebenen.push(ebene);
      }
    });
    lauf.uebergang.ready.then(() => this.bewegen(lauf, knopf, lage)).catch(() => this.beendenWenn(lauf));
    // Von außen abgebrochen, etwa durch den Übergang einer Navigation
    lauf.uebergang.finished.catch(() => undefined).then(() => this.beendenWenn(lauf));
  }

  private messen(knopf: HTMLElement): Lage {
    const fenster = this.dokument.defaultView!;
    const mitte = (e: Element): { x: number; y: number } => {
      const r = e.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    const [sonne, mond] = Array.from(knopf.querySelectorAll('.zeichen'));
    const hoehe = fenster.innerHeight;
    const kopf = this.dokument.querySelector('.mobile-header, .kopf-box');
    const oben = Math.max(0, kopf?.getBoundingClientRect().bottom ?? 0);
    // Ungerollt gerechnet: Heruntergescrollt läuft der Wechsel genauso
    const band = this.dokument.querySelector('app-start-einfach .suche');
    const horizont = band ? band.getBoundingClientRect().top + fenster.scrollY + 40 : 0.42 * hoehe;
    return {
      breite: fenster.innerWidth,
      hoehe,
      sonne: mitte(sonne ?? knopf),
      mond: mitte(mond ?? knopf),
      horizont: Math.min(Math.max(horizont, oben + 140), hoehe),
      oben,
    };
  }

  private beendenWenn(lauf: Lauf): void {
    if (this.lauf === lauf) this.beenden();
  }

  private bewegen(lauf: Lauf, knopf: HTMLElement, lage: Lage): void {
    if (this.lauf !== lauf) return;
    const nachts = !lauf.startDunkel;
    const dauer = nachts ? ABEND_MS : MORGEN_MS;
    const schritte = Math.ceil(dauer / TAKT);
    const bilder: Bild[] = [];
    for (let i = 0; i <= schritte; i++) bilder.push((nachts ? abend : morgen)(lage, (dauer * i) / schritte));
    const zeit: KeyframeAnimationOptions = { duration: dauer, fill: 'both' };
    const px = (v: number): string => `${v.toFixed(1)}px`;
    const zahl = (v: number): string => v.toFixed(3);
    const bewege = (element: Element | null | undefined, bild: (b: Bild) => Keyframe, pseudo?: string): void => {
      if (!element) return;
      const reihe = bilder.map((b, i) => ({ offset: i / schritte, ...bild(b) }));
      lauf.animationen.push(element.animate(reihe, pseudo ? { ...zeit, pseudoElement: pseudo } : zeit));
    };
    const teil = (klasse: string): Element | null => this.himmel!.querySelector(klasse);
    const ring = (b: Bild): Keyframe => ({ '--gg-x': px(b.ring.x), '--gg-y': px(b.ring.y), '--gg-r': px(b.ring.r) });

    bewege(this.html, ring, '::view-transition');
    bewege(teil(nachts ? '.grund--tag' : '.grund--nacht'), ring);
    lauf.ebenen.forEach((e) => bewege(e, ring));
    bewege(teil('.horizont'), (b) => ({
      opacity: zahl(b.glut.deckung),
      '--gg-hx': px(b.glut.x),
      '--gg-hb': px(b.glut.breite),
      '--gg-hh': px(b.glut.hoehe),
    }));
    bewege(teil('.horizont i + i'), (b) => ({ opacity: zahl(b.glut.rot) }));
    bewege(teil('.ball'), (b) => ({
      opacity: zahl(b.sonne.deckung),
      transform: `translate(${px(b.sonne.x - 48)}, ${px(b.sonne.y - 48)}) scale(${zahl(b.sonne.groesse)})`,
    }));
    bewege(teil('.ball i + i'), (b) => ({ opacity: zahl(b.sonne.rot) }));
    bewege(teil('.ball img'), (b) => ({
      filter: `hue-rotate(${(-28 * b.sonne.rot).toFixed(1)}deg) saturate(${zahl(1 + 0.5 * b.sonne.rot)})`,
    }));
    bewege(teil('.gg-mond'), (b) => ({
      opacity: zahl(b.mond.deckung),
      transform: `translate(${px(b.mond.x - 22)}, ${px(b.mond.y - 22)}) scale(${zahl(b.mond.groesse)})`,
    }));
    // Die Scheine gelten nur auf ihrer Seite der Kante und brauchen sie deshalb selbst
    const beiSonne = (b: Bild): Keyframe => ({ ...ring(b), '--gg-kx': px(b.sonne.x), '--gg-ky': px(b.sonne.y) });
    bewege(teil('.strahlen'), (b) => ({ ...beiSonne(b), opacity: zahl(b.strahlen.tag) }));
    bewege(teil('.abendrot'), (b) => ({ ...beiSonne(b), opacity: zahl(b.strahlen.abendrot) }));
    bewege(teil('.mondschein'), (b) => ({
      ...ring(b),
      '--gg-kx': px(b.mond.x),
      '--gg-ky': px(b.mond.y),
      opacity: zahl(b.strahlen.mond),
    }));
    bewege(teil('.funkel'), (b) => ({ ...ring(b), opacity: zahl(b.strahlen.sterne) }));

    const [sonne, mond] = Array.from(knopf.querySelectorAll('.zeichen'));
    bewege(sonne, (b) => ({ opacity: zahl(b.zeichen.sonne) }));
    bewege(mond, (b) => ({ opacity: zahl(b.zeichen.mond) }));
    const knauf = knopf.querySelector('.knauf');
    if (knauf) {
      const leuchtet = getComputedStyle(knauf).boxShadow;
      bewege(knauf, (b) => ({ boxShadow: b.knaufLeuchtet ? leuchtet : 'none' }));
    }
    // Die Röhren des Nachtbilds gibt es nur auf der neuen, lebenden Seite
    if (nachts) {
      const blase = this.dokument.querySelector('app-start-blase .form');
      bewege(blase, (b) => ({ '--gg-blase': zahl(b.neon.blase) }));
      bewege(blase?.querySelector('.zuendet'), (b) => ({ opacity: zahl(b.neon.blase ? 1 - b.neon.segment : 0) }));
      bewege(this.dokument.querySelector('app-start-einfach .suche'), (b) => ({
        '--gg-oben': zahl(b.neon.oben),
        '--gg-unten': zahl(b.neon.unten),
      }));
      this.dokument
        .querySelectorAll('app-hauptnavigation .ziel--aktiv .perle')
        .forEach((perle) => bewege(perle, (b) => ({ '--gg-ring': zahl(b.neon.ring) })));
      const anmelden = this.dokument.querySelector('app-hauptnavigation .anmelden-knopf');
      if (anmelden) {
        const rand = getComputedStyle(anmelden).borderColor;
        bewege(anmelden, (b) => ({ borderColor: b.neon.anmelden ? rand : '#4a4e36' }));
      }
    }
    const maske = lauf.animationen[0];
    if (maske) maske.onfinish = () => this.beendenWenn(lauf);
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
