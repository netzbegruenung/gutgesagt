import { DestroyRef, Injectable, Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { EMPTY } from 'rxjs';
import { filter, map } from 'rxjs/operators';

import { Rang, Rechteck, Wunsch, aufKernweg, freieLage, hatDasWort, sprechende } from './buehne-regel';

export type { Rang } from './buehne-regel';

/** Wie eine Stimme steht: fest (immer zu sehen) oder im Seitenfluss (buehne-regel.ts). */
export interface StimmArt {
  fest?: boolean;
  imInhalt?: boolean;
}

/** Abstand einer Meldung zum Rand, wie bei Snackbar und Setzling. */
const RAND_PX = 8;

/**
 * Die Bühne (Einführung A+, 12.12.2026): eine Stelle, die je Bildschirm genau einer Stimme das
 * Wort gibt. Bänder, Overlays, Meldungen und Karten mit neuer Richtung melden sich hier an und
 * lesen, ob sie zu sehen sind; die Regel steht in buehne-regel.ts. Gespeichert wird nichts, auch
 * nicht im Browser: Die Bühne lebt nur im Arbeitsspeicher dieses App-Starts.
 *
 * Zwei Arten sich anzumelden:
 * - `melden`: Die Stimme wartet, bis sie dran ist (Band, Karte, Einladung).
 * - `einmalig`: Eine Rückmeldung spricht jetzt oder gar nicht. Hat gerade eine andere das Wort
 *   (etwa der Setzling nach derselben Stimme), entfällt sie, statt später nachzukommen.
 */
@Injectable({ providedIn: 'root' })
export class BuehneService {
  private readonly wuensche = signal<readonly Wunsch[]>([]);
  private folge = 0;
  private readonly jeId = new Map<string, Signal<boolean>>();

  /** Die Stimmen, die gerade zu sehen sind. */
  readonly sprechend = computed(() => sprechende(this.wuensche()));

  private readonly router = inject(Router);
  /** Ob gerade eine Seite des Kernwegs offen ist (Treffer, Beitrag, Varianten); dort schweigt Leises. */
  private readonly kernwegOffen = toSignal(
    // Ohne Ereignisse (Router-Attrappe in Tests) bleibt es beim ersten Stand
    (this.router.events ?? EMPTY).pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => aufKernweg(e.urlAfterRedirects)),
    ),
    { initialValue: aufKernweg(this.router.url ?? '') },
  );

  /** Anmelden und warten, bis die Stimme dran ist. Wiederholt: Rang und Art ändern, Platz bleibt. */
  melden(id: string, rang: Rang, art: StimmArt = {}): void {
    const alle = this.wuensche();
    const da = alle.find((w) => w.id === id);
    if (da && da.rang === rang && !!da.fest === !!art.fest && !!da.imInhalt === !!art.imInhalt) {
      return;
    }
    const wunsch: Wunsch = { id, rang, folge: da?.folge ?? ++this.folge, ...art };
    this.wuensche.set([...alle.filter((w) => w.id !== id), wunsch]);
  }

  /** Ob die Stimme jetzt sprechen würde, ohne sie anzumelden; `ohne`: Stimmen, die sie ablösen würde. */
  frei(id: string, rang: Rang, art: StimmArt = {}, ohne: readonly string[] = []): boolean {
    const alle = this.wuensche().filter((w) => !ohne.includes(w.id));
    const da = alle.find((w) => w.id === id);
    const wunsch: Wunsch = { id, rang, folge: da?.folge ?? this.folge + 1, ...art };
    return hatDasWort(wunsch, [...alle.filter((w) => w.id !== id), wunsch]);
  }

  /** Jetzt oder gar nicht: angemeldet nur, wenn sie gleich das Wort hat. */
  einmalig(id: string, rang: Rang, art: StimmArt = {}): boolean {
    if (!this.frei(id, rang, art)) {
      return false;
    }
    this.melden(id, rang, art);
    return true;
  }

  abmelden(id: string): void {
    const alle = this.wuensche();
    if (alle.some((w) => w.id === id)) {
      this.wuensche.set(alle.filter((w) => w.id !== id));
    }
  }

  /**
   * Leise: zu sehen nur, solange sonst niemand spricht und kein Kernweg offen ist, ohne sich
   * anzumelden. Für Dauerndes wie den Neu-Punkt und die Zeichen an der Navigation, das sonst Karten
   * und Einladungen auf Dauer zurückhielte. Auf Treffern, Beitrag und Varianten hat die Antwort das Wort.
   */
  leise(wunsch: () => boolean): Signal<boolean> {
    return computed(() => wunsch() && this.sprechend().size === 0 && !this.kernwegOffen());
  }

  private readonly zeichenWuensche = signal<ReadonlyMap<string, number>>(new Map());
  /** Das eine leise Zeichen, das gerade dran ist (kleinster Rang unter den wartenden), sonst null. */
  private readonly zeichenDran = computed(() => {
    let dran: string | null = null;
    let rang = Infinity;
    this.zeichenWuensche().forEach((r, id) => {
      if (r < rang) {
        rang = r;
        dran = id;
      }
    });
    return dran;
  });

  /**
   * Leises Zeichen (Punkt, Zähler, Puls an der Navigation): höchstens eines zugleich, das mit dem
   * kleinsten `rang`; zu sehen nur, solange sonst niemand spricht und kein Kernweg offen ist.
   * Im Injektionskontext aufrufen; liefert, ob das Zeichen jetzt zu sehen ist.
   */
  leisesZeichen(id: string, rang: number, wunsch: () => boolean): Signal<boolean> {
    effect(() => {
      const will = wunsch();
      untracked(() => {
        const alle = this.zeichenWuensche();
        if (will && alle.get(id) !== rang) {
          this.zeichenWuensche.set(new Map(alle).set(id, rang));
        } else if (!will && alle.has(id)) {
          const rest = new Map(alle);
          rest.delete(id);
          this.zeichenWuensche.set(rest);
        }
      });
    });
    inject(DestroyRef).onDestroy(() => {
      const rest = new Map(this.zeichenWuensche());
      if (rest.delete(id)) this.zeichenWuensche.set(rest);
    });
    const leise = this.leise(() => true);
    return computed(() => wunsch() && leise() && this.zeichenDran() === id);
  }

  /** Ob die Stimme gerade zu sehen ist; nicht angemeldet: nein. */
  hatDasWort(id: string): Signal<boolean> {
    let wort = this.jeId.get(id);
    if (!wort) {
      wort = computed(() => this.sprechend().has(id));
      this.jeId.set(id, wort);
    }
    return wort;
  }

  /**
   * Kopieren bleibt frei: Wohin eine Meldung der Höhe `hoehe` gehört, die sonst unten steht,
   * über voller Breite oder rechts mit `breite`. Gemessen an den Kopieren-Knöpfen im Bild.
   */
  lage(hoehe: number, breite: number | 'voll' = 'voll'): 'unten' | 'oben' {
    if (typeof document === 'undefined') {
      return 'unten';
    }
    const kopieren: Rechteck[] = Array.from(document.querySelectorAll('.kopieren-knopf'))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight);
    const links = breite === 'voll' ? 0 : innerWidth - RAND_PX - breite;
    const rechts = breite === 'voll' ? innerWidth : innerWidth - RAND_PX;
    const unten = innerHeight - pixel('--unterleiste-sichtbar') - RAND_PX;
    const kopf = Math.max(0, document.querySelector('app-mobile-header')?.getBoundingClientRect().bottom ?? 0);
    return freieLage(
      kopieren,
      { top: unten - hoehe, bottom: unten, left: links, right: rechts },
      { top: kopf + RAND_PX, bottom: kopf + RAND_PX + hoehe, left: links, right: rechts },
    );
  }
}

function pixel(variable: string): number {
  const wert = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(variable));
  return Number.isFinite(wert) ? wert : 0;
}

/**
 * Eine wartende Stimme im Injektionskontext einer Komponente oder eines Dienstes: angemeldet,
 * solange `wunsch()` wahr ist, abgemeldet sonst und beim Zerstören. Liefert, ob sie zu sehen ist.
 */
export function stimme(id: string, rang: Rang | (() => Rang | null), wunsch: () => boolean, art: StimmArt = {}): Signal<boolean> {
  const buehne = inject(BuehneService);
  const rangJetzt = typeof rang === 'function' ? rang : () => rang;
  effect(() => {
    const r = rangJetzt();
    const will = wunsch() && r !== null;
    untracked(() => (will && r ? buehne.melden(id, r, art) : buehne.abmelden(id)));
  });
  inject(DestroyRef).onDestroy(() => buehne.abmelden(id));
  const wort = buehne.hatDasWort(id);
  return computed(() => wunsch() && wort());
}
