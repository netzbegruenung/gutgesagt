import { Injectable, inject, signal } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, Scroll } from '@angular/router';
import { Subject } from 'rxjs';

import type { AussageNetz, NetzAntwort, NetzNachbar, NetzPaar } from './netz';
import type { NetzZentrum } from './netz.component';

/** So lange nach dem Klick gilt die gemerkte Lage des Netzes im Fenster noch als Anschluss. */
export const STAND_FRISCH_MS = 5000;

/** Was die Seite im Netz zeigt: die Mitte, ihre Nachbarn und was Enter auf der Mitte tut. */
export interface NetzInhalt {
  zentrum: NetzZentrum;
  nachbarn: NetzNachbar[];
  paare: NetzPaar[];
  /** Auf einer Aussage: alle ihre Antworten mit Nutzung (das Sternbild waehlt daraus). */
  antworten?: NetzAntwort[];
  /** Beitrag auf mehrere Aussagen: je Aussage ein Sternbild, der Beitrag in der Mitte als Bruecke. */
  sternbilder?: AussageNetz[];
  /** Der Inhalt der Seite, wenn er nicht in der Mitte steht (Beitragsseite im Sternbild seiner Aussage). */
  hier?: string | null;
  /** Nach dem Einstieg von einer Karte rankt das Netz herein (nur beim ersten Zeichnen). */
  ranken: boolean;
  zumKopf: () => void;
}

/** Die Adresse einer Seite mit Netz: /aussage/:id oder /beitrag/:id, sonst null. */
export function netzAdresse(url: string): { art: 'aussage' | 'beitrag'; id: string } | null {
  const pfad = url.split(/[?#]/)[0];
  const treffer = /^\/(aussage|beitrag)\/([^/]+)$/.exec(pfad);
  return treffer ? { art: treffer[1] as 'aussage' | 'beitrag', id: decodeURIComponent(treffer[2]) } : null;
}

/**
 * Das Netz ueber den Seitenwechsel hinweg (GLOSSARY.md "Netz"). Aussage- und Beitragsseite
 * haengen unter einem gemeinsamen Rahmen (NetzRahmenComponent), der das Netz zeichnet: Die
 * Seiten legen hier ab, was es zeigt, der Rahmen und mit ihm das Netz bleiben bei jedem Wechsel
 * zwischen ihnen stehen und gleiten nur um.
 *
 * Dazu die Lage im Fenster: Nach einem Sprung im Netz oder Zurueck/Vor zwischen zwei Seiten
 * mit Netz bleibt das Netz an seiner Stelle im Fenster, auch wenn der Inhalt darueber hoeher
 * oder niedriger wird, und Zurueck/Vor stellt die Rollposition des Eintrags wieder her.
 * Nur im Speicher.
 */
@Injectable({ providedIn: 'root' })
export class NetzStandService {
  /** Was das Netz gerade zeigt; null: kein Netz (aus, ohne Nachbarn, Seite nicht da). */
  readonly inhalt = signal<NetzInhalt | null>(null);
  /** Ein Wechsel zwischen zwei Seiten mit Netz laeuft (alter Inhalt steht noch). */
  readonly wechselt = signal(false);
  /** Zurueck/Vor zu dieser Mitte: Das Netz rueckt sie sofort in die Mitte, wie beim Klick. */
  readonly vorruecken = new Subject<{ id: string; fokus: boolean }>();
  /**
   * Zeiger oder Fokus auf einer Zeile der Liste „Weitere Antworten“ der Seite: Das Netz hebt den
   * Punkt dazu hervor, solange er dort steht. Mit jedem Seitenwechsel wieder leer.
   */
  readonly markiert = signal<string | null>(null);

  /** Wo das Netz im Fenster stand, als der Wechsel begann. */
  private anker: { top: number; um: number } | null = null;
  /** Zurueck/Vor zwischen Seiten mit Netz: Die Rollposition des Eintrags kommt mit Scroll. */
  private zurueckVor = false;

  constructor() {
    const router = inject(Router);
    router.events.subscribe((e) => {
      if (e instanceof NavigationStart) {
        this.markiert.set(null);
        const von = netzAdresse(router.url);
        const nach = netzAdresse(e.url);
        this.wechselt.set(!!von && !!nach);
        this.zurueckVor = !!von && !!nach && e.navigationTrigger === 'popstate';
        if (this.zurueckVor && nach) {
          const netz = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('app-netz') : null;
          if (netz) {
            this.halten(netz);
          }
          const fokus = typeof document !== 'undefined' && !!document.activeElement?.closest('app-netz');
          this.vorruecken.next({ id: nach.id, fokus });
        }
      } else if (e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError) {
        this.wechselt.set(false);
      } else if (e instanceof Scroll) {
        // Der Router rollt nach jedem Wechsel nach oben (scrollPositionRestoration 'top'). Er
        // rollt im selben Ereignis (eigener Zuhoerer, Reihenfolge nicht zugesagt): erst danach,
        // als Mikroaufgabe noch vor dem naechsten Bild, die eigene Lage herstellen.
        const position = e.position;
        if (position && this.zurueckVor) {
          this.zurueckVor = false;
          this.anker = null;
          queueMicrotask(() => this.rollen(position[1]));
        } else if (position) {
          this.anker = null;
        } else {
          queueMicrotask(() => this.ausrichten(true));
        }
      }
    });
  }

  /** Die Seite zeigt dieses Netz; der Rahmen zeichnet es. */
  zeigen(inhalt: NetzInhalt): void {
    this.inhalt.set(inhalt);
  }

  /** Kein Netz (mehr) auf dieser Seite. */
  leeren(): void {
    this.inhalt.set(null);
  }

  /** Vor einem Sprung aus dem Netz: Lage im Fenster merken. */
  halten(netz: HTMLElement): void {
    this.anker = { top: netz.getBoundingClientRect().top, um: Date.now() };
  }

  /**
   * Das Netz wieder an seine Stelle im Fenster. Waehrend des Wechsels (Hoehe des Inhalts
   * darueber aendert sich) mehrfach, mit `zuletzt` nach dem Rollen des Routers ein letztes Mal.
   */
  ausrichten(zuletzt = false): void {
    const a = this.anker;
    if (!a || Date.now() - a.um > STAND_FRISCH_MS || typeof document === 'undefined') {
      this.anker = null;
      return;
    }
    const netz = document.querySelector('app-netz');
    if (!netz) {
      return;
    }
    if (zuletzt) {
      this.anker = null;
    }
    const versatz = netz.getBoundingClientRect().top - a.top;
    if (Math.abs(versatz) >= 1) {
      this.rollen(window.scrollY + versatz);
    }
  }

  /**
   * Unter dem Netz: Platz, den der Rahmen nach einem Wechsel kurz freihaelt. Ist der neue Inhalt
   * niedriger als der alte, liesse sich sonst nicht weit genug rollen, um das Netz an seiner
   * Stelle zu halten (der Browser kappt die Rollposition, das Netz springt).
   */
  luft: HTMLElement | null = null;

  /** Dorthin rollen; fehlt dafuer Hoehe, haelt der Rahmen sie unter dem Netz frei. */
  private rollen(top: number): void {
    const luft = this.luft;
    if (luft) {
      const fehlt = top - (document.documentElement.scrollHeight - window.innerHeight);
      if (fehlt > 0) {
        luft.style.height = `${(parseFloat(luft.style.height) || 0) + Math.ceil(fehlt)}px`;
      }
    }
    window.scrollTo({ top, behavior: 'instant' });
  }

  /**
   * Die freigehaltene Hoehe wieder abgeben, sobald sie nicht mehr im Blick ist (die Person
   * rollt nach oben); so verschwindet sie, ohne dass etwas springt. Vom Rahmen bei jedem Rollen.
   */
  luftAbgeben(): void {
    const luft = this.luft;
    const hoehe = luft ? parseFloat(luft.style.height) || 0 : 0;
    if (!luft || !hoehe || this.anker) {
      return;
    }
    const sichtbar = window.scrollY + window.innerHeight - (document.documentElement.scrollHeight - hoehe);
    const neu = Math.max(0, Math.ceil(sichtbar));
    if (neu < hoehe) {
      luft.style.height = neu ? `${neu}px` : '';
    }
  }
}
