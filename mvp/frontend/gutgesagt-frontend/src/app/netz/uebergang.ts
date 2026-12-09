import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, Router, ViewTransitionInfo } from '@angular/router';

import type { KartenDaten } from '../beitragskarte/karten-daten';

/** Womit jemand die Beitragsseite geoeffnet hat; dorthin kehrt der Fokus zurueck. */
export type Ausloeser = 'titel' | 'keimling' | 'satz';

/** So lange nach dem Antippen gilt eine Navigation noch als Einstieg von dieser Karte. */
export const EINSTIEG_FRISCH_MS = 3000;
/** So lange wartet der Rueckweg auf die Karte, die den Fokus zurueckbekommt (die Suche laedt neu). */
export const RUECKFOKUS_WARTEN_MS = 15000;
/** Name der Karte im Uebergang; immer nur an einer Karte zugleich. */
export const KARTEN_NAME = 'karte';

/** Danach vergisst der Tab, welche Keimlinge schon gepulst haben. */
const GEZEIGT_HOECHSTENS = 2000;
const KLASSEN = ['vt-aktiv', 'vt-vor', 'vt-zurueck', 'vt-weniger'];
const BEITRAG_PFAD = 'beitrag/:id';

interface Herkunft {
  id: string;
  von: Ausloeser;
  daten: KartenDaten;
  /** Die angetippte Karte (article), fuer den Namen im Uebergang. */
  karte: HTMLElement | null;
  /** Die Adresse der Seite mit der Karte: Nur der Weg dorthin ist der Rueckweg. */
  url: string;
  um: number;
  /** Die Beitragsseite ist erreicht (fuer den Rueckweg ohne View Transitions). */
  angekommen?: boolean;
}

/** Die tiefste aktive Route und, wenn sie die Beitragsseite ist, ihre ID. */
function beitragId(snapshot: ActivatedRouteSnapshot | null | undefined): string | null {
  let route = snapshot;
  while (route?.firstChild) {
    route = route.firstChild;
  }
  return route?.routeConfig?.path === BEITRAG_PFAD ? (route.paramMap.get('id') ?? null) : null;
}

/**
 * Der Uebergang Trefferkarte ↔ Beitragsseite (Variante A „Ranken“, Klickdummy 09.12.,
 * Schalter detail_netz): Die angetippte Karte gleitet an ihren Platz auf /beitrag/:id,
 * danach rankt das Netz (netz.component). Zurueck, auch mit Browser-Zurueck, gleitet sie
 * wieder heraus, und der Fokus kehrt auf den Ausloeser zurueck.
 *
 * Die Karte merkt sich hier, dass sie angetippt wurde (starten). Der Router meldet jeden
 * View Transition an `erstellt`; nur Wechsel zwischen dieser Karte und ihrer Seite laufen,
 * alle anderen werden uebersprungen. `view-transition-name` traegt immer nur eine Karte:
 * die angetippte (hier gesetzt) bzw. die auf der Beitragsseite (styles.css). Bei
 * reduzierter Bewegung traegt keine einen Namen, es bleibt eine kurze Ueberblendung.
 */
@Injectable({ providedIn: 'root' })
export class UebergangService {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private herkunft: Herkunft | null = null;
  private rueckFokus: { id: string; von: Ausloeser; bis: number } | null = null;
  private zurueckLaeuft = false;
  private benannt: HTMLElement[] = [];
  /** Zaehlt die Uebergaenge: Das Ende eines alten raeumt einen neueren nicht ab. */
  private lauf = 0;
  /** Karten, deren Keimling schon gepulst hat (nur im Speicher des Tabs). */
  private gezeigt = new Set<string>();

  constructor() {
    // Ohne View Transitions ruft der Router `erstellt` nie auf: Den Rueckweg erkennt dann
    // das Ende der Navigation, damit der Fokus trotzdem zur Karte zurueckkehrt.
    // `?.`: Router-Attrappen in Specs anderer Seiten haben oft keine events.
    this.router.events?.subscribe((e) => {
      if (e instanceof NavigationEnd && !this.mitViewTransitions) {
        this.navigiert(e.urlAfterRedirects);
      }
    });
  }

  /** Ob der Keimling dieser Karte zum ersten Mal im Tab erscheint (dann pulsiert er). */
  erstesZeigen(id: string): boolean {
    if (this.gezeigt.has(id)) {
      return false;
    }
    if (this.gezeigt.size >= GEZEIGT_HOECHSTENS) {
      this.gezeigt.clear();
    }
    this.gezeigt.add(id);
    return true;
  }

  /** Ob der Browser View Transitions kann; sonst spielt die Seite nur ihre eigenen Animationen. */
  get mitViewTransitions(): boolean {
    return typeof this.document.startViewTransition === 'function';
  }

  /** Ob der Mensch weniger Bewegung wuenscht (prefers-reduced-motion). */
  get weniger(): boolean {
    return !!this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }

  /** Eine Karte wurde angetippt (Titel, Satz oder Keimling); gleich folgt die Navigation. */
  starten(daten: KartenDaten, von: Ausloeser, karte: HTMLElement | null): void {
    this.herkunft = { id: daten.id, von, daten, karte, url: this.router.url, um: Date.now() };
    this.rueckFokus = null;
  }

  /** Ob /beitrag/:id gerade ueber den Einstieg an einer Karte geoeffnet wird. */
  kamUeberEinstieg(id: string): boolean {
    return !!this.herkunft && this.herkunft.id === id && Date.now() - this.herkunft.um < EINSTIEG_FRISCH_MS;
  }

  /**
   * Die Daten der angetippten Karte, solange die Seite den Beitrag noch laedt: So steht die
   * Karte schon beim ersten Bild da und kann an ihren Platz gleiten.
   */
  vorlaeufig(id: string): KartenDaten | null {
    return this.kamUeberEinstieg(id) ? this.herkunft!.daten : null;
  }

  /**
   * Fuer die Karte nach dem Rueckweg: womit sie geoeffnet wurde, einmal. Die erste Karte
   * mit dieser ID nimmt den Fokus und, solange der Uebergang laeuft, den Namen.
   */
  rueckFokusNehmen(id: string, karte: HTMLElement | null): Ausloeser | null {
    const r = this.rueckFokus;
    if (!r || r.id !== id || Date.now() > r.bis) {
      return null;
    }
    this.rueckFokus = null;
    if (this.zurueckLaeuft && karte && !this.weniger) {
      this.benennen(karte);
    }
    return r.von;
  }

  /** onViewTransitionCreated des Routers (app.config.ts). */
  erstellt({ transition, from, to }: ViewTransitionInfo): void {
    const zu = beitragId(to);
    const von = beitragId(from);
    const h = this.herkunft;
    const ziel = this.router.getCurrentNavigation()?.finalUrl;
    let richtung: 'vor' | 'zurueck' | null = null;
    if (h && zu === h.id && !von && Date.now() - h.um < EINSTIEG_FRISCH_MS) {
      richtung = 'vor';
    } else if (h && von === h.id && !zu && (!ziel || this.router.serializeUrl(ziel) === h.url)) {
      richtung = 'zurueck';
    }
    if (!richtung) {
      transition.skipTransition();
      return;
    }

    const html = this.document.documentElement;
    const weniger = this.weniger;
    this.aufraeumen();
    const lauf = ++this.lauf;
    html.classList.add('vt-aktiv', weniger ? 'vt-weniger' : `vt-${richtung}`);
    if (richtung === 'vor' && !weniger && h!.karte?.isConnected) {
      this.benennen(h!.karte);
    }
    if (richtung === 'zurueck') {
      this.rueckFokus = { id: h!.id, von: h!.von, bis: Date.now() + RUECKFOKUS_WARTEN_MS };
      this.herkunft = null;
      this.zurueckLaeuft = true;
    }
    const ende = () => {
      if (lauf === this.lauf) {
        this.zurueckLaeuft = false;
        this.aufraeumen();
      }
    };
    transition.finished.then(ende, ende);
  }

  private navigiert(url: string): void {
    const h = this.herkunft;
    if (!h) {
      return;
    }
    if (beitragId(this.router.routerState.snapshot.root) === h.id) {
      h.angekommen = true;
    } else if (h.angekommen && url === h.url) {
      this.rueckFokus = { id: h.id, von: h.von, bis: Date.now() + RUECKFOKUS_WARTEN_MS };
      this.herkunft = null;
    } else if (h.angekommen) {
      this.herkunft = null;
    }
  }

  private benennen(karte: HTMLElement): void {
    karte.style.setProperty('view-transition-name', KARTEN_NAME);
    this.benannt.push(karte);
  }

  private aufraeumen(): void {
    this.document.documentElement.classList.remove(...KLASSEN);
    for (const karte of this.benannt) {
      karte.style.removeProperty('view-transition-name');
    }
    this.benannt = [];
  }
}

/** Fuer withViewTransitions: laeuft im Injektionskontext des Routers. */
export function uebergangErstellt(info: ViewTransitionInfo): void {
  inject(UebergangService).erstellt(info);
}
