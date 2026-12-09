import { Injectable, inject } from '@angular/core';
import { Router, Scroll } from '@angular/router';

/** So lange nach dem Klick gilt ein gemerktes Bild noch als Anschluss. */
export const STAND_FRISCH_MS = 5000;

/** Ein Knoten im gemerkten Bild: Abstand zur Mitte der Buehne und Deckkraft. */
export interface StandPunkt {
  dx: number;
  dy: number;
  o: number;
}

export interface StandBild {
  /** Der Knoten, der in die Mitte rueckt (die neue Seite). */
  mitte: string;
  punkte: Record<string, StandPunkt>;
  /** Der Fokus stand im Netz: Das neue setzt ihn auf seine Mitte. */
  fokus?: boolean;
}

/**
 * Das letzte Bild des Netzes ueber einen Seitenwechsel hinweg. Aussage- und Beitragsseite sind
 * eigene Routen: Wechselt man im Netz von der einen auf die andere, baut Angular die Seite und
 * mit ihr das Netz neu. Das alte Netz merkt sich hier, wo seine Knoten gerade stehen; das neue
 * beginnt dort und gleitet weiter, statt neu aufzubauen. Nur im Speicher, nur einmal abholbar.
 */
@Injectable({ providedIn: 'root' })
export class NetzStandService {
  private bild: (StandBild & { um: number }) | null = null;
  /** Wo das Netz im Fenster stand, als im Netz geklickt wurde. */
  private anker: { top: number; um: number } | null = null;
  private sprung = false;

  constructor() {
    // Der Router rollt nach jedem Wechsel nach oben (scrollPositionRestoration 'top'). Nach einem
    // Sprung im Netz rollt dieser Teil danach zurueck, damit das Gleiten im Blick bleibt.
    // Der Router rollt im selben Ereignis (eigener Zuhoerer, Reihenfolge nicht zugesagt): erst
    // danach, als Mikroaufgabe noch vor dem naechsten Bild, zurueckrollen.
    inject(Router).events.subscribe((e) => {
      if (e instanceof Scroll) {
        if (e.position) {
          this.anker = null;
        } else {
          queueMicrotask(() => this.ausrichten());
        }
      }
    });
  }

  /** Vor einem Sprung aus dem Netz: Lage im Fenster merken. */
  halten(netz: HTMLElement): void {
    this.anker = { top: netz.getBoundingClientRect().top, um: Date.now() };
    this.sprung = true;
  }

  /** Fuer die Seite: Kam der Wechsel aus dem Netz? Nur einmal wahr. */
  sprungNehmen(): boolean {
    const war = this.sprung && !!this.anker && Date.now() - this.anker.um <= STAND_FRISCH_MS;
    this.sprung = false;
    return war;
  }

  /** Das Netz wieder an seine Stelle im Fenster; fehlt es noch (Seite laedt), spaeter erneut. */
  ausrichten(): void {
    const a = this.anker;
    if (!a || Date.now() - a.um > STAND_FRISCH_MS || typeof document === 'undefined') {
      this.anker = null;
      return;
    }
    const netz = document.querySelector('app-netz');
    if (!netz) {
      return;
    }
    this.anker = null;
    window.scrollTo({ top: window.scrollY + netz.getBoundingClientRect().top - a.top, behavior: 'instant' });
  }

  merken(bild: StandBild): void {
    this.bild = { ...bild, um: Date.now() };
  }

  /** Das Bild fuer diese Mitte, wenn es frisch ist; danach ist es weg. */
  nehmen(mitte: string): StandBild | null {
    const b = this.bild;
    this.bild = null;
    if (!b || b.mitte !== mitte || Date.now() - b.um > STAND_FRISCH_MS) {
      return null;
    }
    return { mitte: b.mitte, punkte: b.punkte, fokus: b.fokus };
  }
}
