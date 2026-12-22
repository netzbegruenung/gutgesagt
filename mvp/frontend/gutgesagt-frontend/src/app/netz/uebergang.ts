import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, NavigationStart, Router, Scroll, ViewTransitionInfo } from '@angular/router';

import type { KartenDaten } from '../beitragskarte/karten-daten';
import type { AussageKurz } from '../services/content.service';
import { PFEIL_ZURUECK } from '../services/navigation.service';

/**
 * Womit jemand die Beitragsseite geoeffnet hat. Der Fokus kehrt in beiden Faellen auf den
 * Titel zurueck (eingeklappt auf den Aufklapp-Knopf); der Wert bleibt fuer die Specs lesbar.
 */
export type Ausloeser = 'titel' | 'satz';

/** So lange nach dem Antippen gilt eine Navigation noch als Einstieg von dieser Karte. */
export const EINSTIEG_FRISCH_MS = 3000;
/** So lange wartet der Rueckweg auf die Karte, die den Fokus zurueckbekommt (die Suche laedt neu). */
export const RUECKFOKUS_WARTEN_MS = 15000;
/**
 * So lange faengt die Drehung Tipps ab (der zweite eines Doppeltipps; die volle Karte ist erst ab
 * der Kante zu sehen); danach beendet ein Tipp sie (tippenErlauben).
 */
export const DREHUNG_SCHUTZ_MS = 350;
/** Name der Karte im Uebergang; immer nur an einer Karte zugleich. */
export const KARTEN_NAME = 'karte';

const KLASSEN = ['vt-aktiv', 'vt-vor', 'vt-zurueck', 'vt-weniger', 'vt-drehen', 'vt-alt'];
const BEITRAG_PFAD = 'beitrag/:id';

/** Nur bei einer Kachel, die sich zur Karte umdreht. */
export interface Drehung {
  /** Worauf der Beitrag antwortet: Steht es gleich da, rutscht die Karte beim Nachladen nicht. */
  aussage: AussageKurz | null;
}

interface Herkunft {
  id: string;
  von: Ausloeser;
  daten: KartenDaten;
  /** Die angetippte Karte (article), fuer den Namen im Uebergang. */
  karte: HTMLElement | null;
  /** Die Adresse der Seite mit der Karte: Nur der Weg dorthin ist der Rueckweg. */
  url: string;
  um: number;
  /** Gesetzt: Die Kachel dreht sich um, statt zu gleiten; mit ihrer Scrollposition. */
  drehung?: Drehung & { y: number };
  /** Die Beitragsseite ist erreicht (fuer den Rueckweg ohne View Transitions). */
  angekommen?: boolean;
}

/** Ob der Punkt im Viereck liegt, dessen linke und rechte Kante senkrecht stehen (Drehung um die Senkrechte). */
function imViereck([ol, or, ur, ul]: DOMPoint[], x: number, y: number): boolean {
  const anteil = (x - ol.x) / (or.x - ol.x);
  return anteil >= 0 && anteil <= 1 && y >= ol.y + anteil * (or.y - ol.y) && y <= ul.y + anteil * (ur.y - ul.y);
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
 *
 * Eine Antwort-Kachel der Startseite (start-raster/) gleitet nicht, sie dreht sich um wie eine
 * Spielkarte (starten mit `drehung`, Klasse vt-drehen): vorn die Kachel, hinten die volle Karte.
 * Zurueck dreht sie sich an ihren Platz im Raster. Bei weniger Bewegung wechselt die Seite ohne alles.
 */
@Injectable({ providedIn: 'root' })
export class UebergangService {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private herkunft: Herkunft | null = null;
  /** Eine weitere Karte der Beitragsseite, die sich zu ihrem Beitrag umdreht. */
  private wechsel: { id: string; karte: HTMLElement; um: number } | null = null;
  private rueckFokus: { id: string; von: Ausloeser; bis: number } | null = null;
  private rueckY = 0;
  /** Auf dem Rueckweg: Der Router springt noch nach oben; danach gilt `nachSprung`. */
  private sprungOffen = false;
  private nachSprung: (() => void) | null = null;
  private zurueckLaeuft = false;
  private benannt: HTMLElement[] = [];
  /** Zaehlt die Uebergaenge: Das Ende eines alten raeumt einen neueren nicht ab. */
  private lauf = 0;

  /** Die laufende Navigation ist ein Zurueck (Browser oder Pfeil im Kopf), nicht ein Link. */
  private alsZurueck = false;
  /** Der Browser hat dieses Zurueck schon selbst bewegt (Wischen am Rand). */
  private schonBewegt = false;

  constructor() {
    this.document.defaultView?.addEventListener('popstate', (e) => (this.schonBewegt = e.hasUAVisualTransition === true));
    // Ohne View Transitions ruft der Router `erstellt` nie auf: Den Rueckweg erkennt dann
    // das Ende der Navigation, damit der Fokus trotzdem zur Karte zurueckkehrt.
    // `?.`: Router-Attrappen in Specs anderer Seiten haben oft keine events.
    this.router.events?.subscribe((e) => {
      if (e instanceof NavigationStart) {
        const verlauf = e.navigationTrigger === 'popstate';
        this.schonBewegt &&= verlauf;
        this.alsZurueck = verlauf || this.router.getCurrentNavigation()?.extras?.info === PFEIL_ZURUECK;
      }
      if (e instanceof NavigationEnd && !this.mitViewTransitions) {
        this.navigiert(e.urlAfterRedirects);
      }
      if (e instanceof Scroll) {
        this.sprungOffen = false;
        const danach = this.nachSprung;
        this.nachSprung = null;
        if (danach) {
          // Der Router springt erst nach diesem Ereignis nach oben, aber noch vor dem naechsten Bild
          queueMicrotask(danach);
        }
      }
    });
  }

  /** Ob der Browser View Transitions kann; sonst spielt die Seite nur ihre eigenen Animationen. */
  get mitViewTransitions(): boolean {
    return typeof this.document.startViewTransition === 'function';
  }

  /** Ob der Mensch weniger Bewegung wuenscht (prefers-reduced-motion). */
  get weniger(): boolean {
    return !!this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }

  /** Eine Karte wurde angetippt (Titel oder Satz); gleich folgt die Navigation. */
  starten(daten: KartenDaten, von: Ausloeser, karte: HTMLElement | null, drehung?: Drehung): void {
    this.herkunft = { id: daten.id, von, daten, karte, url: this.router.url, um: Date.now() };
    if (drehung) {
      this.herkunft.drehung = { ...drehung, y: this.document.defaultView?.scrollY ?? 0 };
    }
    this.rueckFokus = null;
  }

  /** Auf der Beitragsseite wurde eine der weiteren Karten angetippt; gleich folgt die Navigation. */
  wechselStarten(id: string, karte: HTMLElement): void {
    this.wechsel = { id, karte, um: Date.now() };
  }

  /**
   * Fuer die Beitragsseite: ob der Wechsel zu diesem Beitrag von einer weiteren Karte kommt. Das alte
   * Bild ist dann aufgenommen, und der Name geht von ihr auf die volle Karte ueber.
   */
  wechselZu(id: string): boolean {
    if (this.wechsel?.id !== id || Date.now() - this.wechsel.um >= EINSTIEG_FRISCH_MS) {
      return false;
    }
    this.wechsel = null;
    this.document.documentElement.classList.remove('vt-alt');
    this.namenFrei();
    return true;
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

  /** Wie `vorlaeufig`, nur nach dem Umdrehen einer Kachel: was sie ausser der Karte weiss. */
  drehungZu(id: string): Drehung | null {
    return this.kamUeberEinstieg(id) ? (this.herkunft!.drehung ?? null) : null;
  }

  /** Der Beitrag, von dessen Seite jemand gerade zu seiner Karte oder Kachel zurueckkehrt. */
  get rueckwegVon(): string | null {
    return this.rueckFokus && Date.now() <= this.rueckFokus.bis ? this.rueckFokus.id : null;
  }

  /**
   * Nach dem Rueckweg zu einer Kachel: die Seite dorthin, wo sie beim Tippen stand. Der Router
   * springt am Ende der Navigation selbst nach oben (app.config.ts); danach gilt es noch einmal.
   * Kam die Kachel erst spaeter und hat jemand schon gescrollt, bleibt es dabei.
   */
  standZurueck(kachel: HTMLElement): void {
    const fenster = this.document.defaultView;
    if (!fenster || (!this.sprungOffen && fenster.scrollY > 0)) {
      return;
    }
    const setzen = () => {
      fenster.scrollTo({ top: this.rueckY, behavior: 'instant' });
      const lage = kachel.getBoundingClientRect();
      if (lage.bottom < 0 || lage.top > fenster.innerHeight) {
        kachel.scrollIntoView({ block: 'center', behavior: 'instant' });
      }
    };
    setzen();
    this.nachSprung = this.sprungOffen ? setzen : null;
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
    const w = this.wechsel;
    if (von && zu && w?.id === zu && w.karte.isConnected && !this.weniger && Date.now() - w.um < EINSTIEG_FRISCH_MS) {
      this.laufen(transition, ['vt-vor', 'vt-drehen', 'vt-alt'], w.karte, true);
      return;
    }
    const ziel = this.router.getCurrentNavigation()?.finalUrl;
    let richtung: 'vor' | 'zurueck' | null = null;
    if (h && zu === h.id && !von && Date.now() - h.um < EINSTIEG_FRISCH_MS) {
      richtung = 'vor';
    } else if (h && von === h.id && !zu && (!ziel || this.router.serializeUrl(ziel) === h.url)) {
      richtung = 'zurueck';
    }
    if (h?.drehung && von && !zu && (richtung !== 'zurueck' || !this.alsZurueck)) {
      // Nur der direkte Rueckweg dreht zurueck: Wer einem Link folgt, bekommt die Startseite frisch
      this.herkunft = null;
      richtung = null;
    }
    if (!richtung) {
      transition.skipTransition();
      return;
    }

    const weniger = this.weniger;
    const drehung = h!.drehung;
    if (drehung && (weniger || (richtung === 'zurueck' && this.schonBewegt))) {
      // Der normale Wechsel ohne eigene Bewegung; nur Fokus und Scrollposition kehren zurueck
      transition.skipTransition();
      if (richtung === 'zurueck') {
        this.rueckwegMerken(h!);
      }
      return;
    }
    const vor = richtung === 'vor';
    if (!vor) {
      this.rueckwegMerken(h!);
    }
    this.laufen(
      transition,
      [weniger ? 'vt-weniger' : `vt-${richtung}`, ...(drehung ? ['vt-drehen'] : [])],
      vor && !weniger && h!.karte?.isConnected ? h!.karte : null,
      vor,
    );
    this.zurueckLaeuft = !vor;
  }

  /** Den Uebergang mit seinen Klassen an <html> spielen und danach aufraeumen. */
  private laufen(transition: ViewTransition, klassen: string[], karte: HTMLElement | null, hin: boolean): void {
    this.aufraeumen();
    const lauf = ++this.lauf;
    this.document.documentElement.classList.add('vt-aktiv', ...klassen);
    if (karte) {
      this.benennen(karte);
    }
    const tippenAus = klassen.includes('vt-drehen') ? this.tippenErlauben(transition, hin) : null;
    const ende = () => {
      tippenAus?.();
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
    } else if (h.angekommen && url === h.url && (!h.drehung || this.alsZurueck)) {
      this.rueckwegMerken(h);
    } else if (h.angekommen) {
      this.herkunft = null;
    }
  }

  /**
   * Waehrend eines View Transitions treffen Tipps nur <html>, nie die Knoepfe der neuen Seite.
   * Damit niemand auf das Ende der Drehung wartet, beendet ein Tipp in ihrer zweiten Haelfte sie.
   * Weitergereicht wird er nur an „Kopieren“, und nur, wo der Knopf gerade zu sehen ist: Die Karte
   * ist noch nicht an ihrem Platz, daneben stehen unsichtbare Links.
   */
  private tippenErlauben(transition: ViewTransition, hin: boolean): () => void {
    const html = this.document.documentElement;
    let ab = Infinity;
    transition.ready?.then(() => (ab = performance.now() + DREHUNG_SCHUTZ_MS), () => undefined);
    const tipp = (e: MouseEvent) => {
      if (e.target !== html || performance.now() < ab) {
        return;
      }
      const knopf = hin ? this.document.querySelector<HTMLElement>('app-beitrag-ansicht .karte .kopieren-knopf') : null;
      const karte = knopf?.closest<HTMLElement>('.karte');
      const lage = knopf && karte ? this.lageImBild(knopf, karte) : null;
      const mitTaste = e.ctrlKey || e.metaKey || e.shiftKey || e.altKey;
      // Die untere Leiste liegt vor der Karte (styles.css, „leiste“): Dort ist der Knopf verdeckt
      const leiste = this.document.querySelector('.hauptnavigation--leiste')?.getBoundingClientRect();
      const verdeckt = !!leiste?.height && e.clientY >= leiste.top;
      if (lage && !verdeckt && !mitTaste && imViereck(lage, e.clientX, e.clientY)) {
        // Gleich, nicht erst am Ende: Die Zwischenablage will den Tipp selbst
        knopf!.focus({ preventScroll: true });
        knopf!.click();
      }
      transition.skipTransition();
    };
    html.addEventListener('click', tipp);
    return () => html.removeEventListener('click', tipp);
  }

  /**
   * Wo ein Teil der Karte im drehenden Bild gerade zu sehen ist: seine Ecken (oben links, oben
   * rechts, unten rechts, unten links), durch Drehung und Gruppe gerechnet wie der Browser es tut.
   * null, solange die Rueckseite noch abgewandt ist oder der Browser die Lage nicht verraet.
   */
  private lageImBild(teil: HTMLElement, karte: HTMLElement): DOMPoint[] | null {
    const fenster = this.document.defaultView;
    const html = this.document.documentElement;
    const gruppe = fenster?.getComputedStyle(html, `::view-transition-group(${KARTEN_NAME})`);
    const bild = fenster?.getComputedStyle(html, `::view-transition-new(${KARTEN_NAME})`);
    const breite = parseFloat(gruppe?.width ?? '');
    const k = karte.getBoundingClientRect();
    if (!gruppe?.transform.startsWith('matrix') || !bild?.transform.startsWith('matrix') || !breite || !k.width) {
      return null;
    }
    const mass = breite / k.width;
    const ort = new DOMMatrix(gruppe.transform);
    const drehung = new DOMMatrix(bild.transform);
    const mitte = { x: breite / 2, y: (k.height * mass) / 2 };
    const ecke = (x: number, y: number) => {
      const p = drehung.transformPoint(new DOMPoint((x - k.left) * mass - mitte.x, (y - k.top) * mass - mitte.y));
      return ort.transformPoint(new DOMPoint(p.x / p.w + mitte.x, p.y / p.w + mitte.y));
    };
    const t = teil.getBoundingClientRect();
    const ecken = [ecke(t.left, t.top), ecke(t.right, t.top), ecke(t.right, t.bottom), ecke(t.left, t.bottom)];
    return ecken[0].x < ecken[1].x ? ecken : null;
  }

  private rueckwegMerken(h: Herkunft): void {
    this.rueckFokus = { id: h.id, von: h.von, bis: Date.now() + RUECKFOKUS_WARTEN_MS };
    this.rueckY = h.drehung?.y ?? 0;
    this.sprungOffen = true;
    this.nachSprung = null;
    this.herkunft = null;
  }

  private benennen(karte: HTMLElement): void {
    karte.style.setProperty('view-transition-name', KARTEN_NAME);
    this.benannt.push(karte);
  }

  private aufraeumen(): void {
    this.document.documentElement.classList.remove(...KLASSEN);
    this.namenFrei();
  }

  private namenFrei(): void {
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
