import { Injectable, signal } from '@angular/core';

/**
 * Das kleine Signal vom Stapel zum Seitenkopf (Stufen-Bild V3, 17.12.2026): Auf /fangkorb folgt
 * der aktuelle Schritt der Bildzeile der obersten Karte. Der Stapel meldet den Index des Schritts,
 * der an ihr als Nächstes dran ist (1 = Satz, 2 = Antwort), und null, wenn keine Karte liegt oder
 * er weg ist; dann gilt der feste Wert der Seite (richtung.ts, SEITEN). Nur Arbeitsspeicher.
 */
@Injectable({ providedIn: 'root' })
export class StapelStufeService {
  private readonly stand = signal<number | null>(null);
  readonly hier = this.stand.asReadonly();

  melden(hier: number | null): void {
    this.stand.set(hier);
  }
}
