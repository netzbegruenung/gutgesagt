import { Injectable } from '@angular/core';
import { Observable, Subject } from 'rxjs';

import { PunkteflugAntwort } from './punkteflug';

/**
 * Briefkasten für `punkteflug` aus den Antworten der Punkte-Aktionen (Häppchen, Stimme,
 * Beitrag). Ohne Abhängigkeiten, damit die Dienste der Aktionen nichts vom Setzling wissen
 * müssen; PunkteflugService liest ihn.

 */
@Injectable({ providedIn: 'root' })
export class PunkteflugMeldungService {
  private readonly meldungen = new Subject<PunkteflugAntwort>();
  readonly gemeldet$: Observable<PunkteflugAntwort> = this.meldungen.asObservable();

  melden(antwort: PunkteflugAntwort | null | undefined): void {
    if (antwort) {
      this.meldungen.next(antwort);
    }
  }
}
