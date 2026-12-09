import { Injectable } from '@angular/core';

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
