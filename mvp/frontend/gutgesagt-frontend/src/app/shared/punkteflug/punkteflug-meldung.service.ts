import { Injectable } from '@angular/core';
import { Observable, Subject } from 'rxjs';

import { PunkteflugAntwort } from './punkteflug';

/**
 * Briefkasten für `punkteflug` aus den Antworten der Punkte-Aktionen (Häppchen, Stimme,
 * Beitrag). Ohne Abhängigkeiten, damit die Dienste der Aktionen nichts vom Setzling wissen
 * müssen; PunkteflugService liest ihn.
 *
 * `aktion$` meldet jede gelungene Punkte-Aktion, auch ohne `punkteflug` (Schalter aus,
 * Spielgefühl „Aus“ oder noch keine Wahl): Daran hängt die Einladungskarte zur Rangliste
 * (RanglisteEinladungService), die gerade die erreichen soll, die noch nicht mitspielen.
 */
@Injectable({ providedIn: 'root' })
export class PunkteflugMeldungService {
  private readonly meldungen = new Subject<PunkteflugAntwort>();
  private readonly aktionen = new Subject<void>();
  readonly gemeldet$: Observable<PunkteflugAntwort> = this.meldungen.asObservable();
  readonly aktion$: Observable<void> = this.aktionen.asObservable();

  melden(antwort: PunkteflugAntwort | null | undefined): void {
    this.aktionen.next();
    if (antwort) {
      this.meldungen.next(antwort);
    }
  }
}
