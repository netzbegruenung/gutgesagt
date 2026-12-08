import { Injectable, signal } from '@angular/core';

export interface VerlaufEintrag {
  id: string;
  /** 'aussage' oder der Beitragstyp. */
  art: string;
  text: string;
}

const HOECHSTENS = 12;

/**
 * Der Weg durch das Netz in diesem Tab, nur im Speicher (nicht im Browser gespeichert,
 * nicht an den Server): So findet man zurueck, auch wenn man mehrere Knoten weit
 * gesprungen ist. Kommt man auf einen Knoten zurueck, der schon im Weg steht, endet der
 * Weg dort.
 */
@Injectable({ providedIn: 'root' })
export class VerlaufService {
  private readonly weg = signal<VerlaufEintrag[]>([]);
  readonly eintraege = this.weg.asReadonly();

  private imNetz = false;

  /** Vor einem Sprung aus dem Netz (Knoten, Liste, Weg): Der Weg geht weiter. */
  sprungAusDemNetz(): void {
    this.imNetz = true;
  }

  /**
   * Den Knoten in der Mitte merken. Kam man nicht aus dem Netz (Suche, Link, anderer
   * Weg), beginnt der Weg neu: sonst stuende dort ein alter, fremder Weg.
   */
  merken(eintrag: VerlaufEintrag): void {
    const bisher = this.imNetz ? this.weg() : [];
    this.imNetz = false;
    const stelle = bisher.findIndex((e) => e.id === eintrag.id);
    if (stelle >= 0) {
      this.weg.set([...bisher.slice(0, stelle), eintrag]);
      return;
    }
    this.weg.set([...bisher, eintrag].slice(-HOECHSTENS));
  }

  /** Der Knoten vor dem aktuellen; null am Anfang des Wegs. */
  vorheriger(): VerlaufEintrag | null {
    const weg = this.weg();
    return weg.length > 1 ? weg[weg.length - 2] : null;
  }
}
