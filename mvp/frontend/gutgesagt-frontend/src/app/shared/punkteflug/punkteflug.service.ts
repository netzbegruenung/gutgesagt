import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { FortschrittStandService } from '../../fortschritt/fortschritt-navigation';
import { FunktionenService } from '../../services/funktionen.service';
import { Flug, Levelstand, PunkteflugAntwort, flugAus, levelAus } from './punkteflug';
import { PunkteflugMeldungService } from './punkteflug-meldung.service';
import { BuehneService } from '../buehne/buehne.service';

/**
 * Stand des Setzlings und die Flüge nach Punkte-Aktionen (Punkteflug, #564). Dauerhaft steht
 * der Setzling auf der Seite Fortschritt; nur bei einem Level-Aufstieg fährt er kurz am Rand
 * herein (Erfolg als Moment, Sebastian 13.12.2026), Punkte ohne neues Level zählen still.
 *
 * Den Grundstand liefert FortschrittStandService aus `GET /users/me/punkte` (nur mit
 * Spielgefühl ab „Nur für mich“ und Punkten); Häppchen, Stimme und Beitrag melden ihre
 * Antwort mit `melden()`. Gefeiert wird ein Level-up genau einmal, aus Level vorher und
 * nachher in der Antwort; gespeichert wird nichts, auch nicht im Browser. Ohne Schalter,
 * ohne Konto oder bei Spielgefühl „Aus“ gibt es keinen Stand und keinen Setzling.
 */
@Injectable({ providedIn: 'root' })
export class PunkteflugService {
  private readonly an = inject(FunktionenService).an('punkteflug');
  private readonly grund = signal<Levelstand | null>(null);
  private readonly gemeldet = signal<Levelstand | null>(null);
  private naechsteId = 1;
  private readonly buehne = inject(BuehneService);

  /** Der laufende Flug; die Komponente zeigt ihn und ruft danach `angekommen()`. */
  readonly flug = signal<Flug | null>(null);

  /**
   * Wie viele Setzlinge gerade dauerhaft auf einer Seite stehen (Fortschritt). Steht einer da,
   * fliegen die Sterne zu ihm, und der am Rand fährt nicht herein.
   */
  private readonly seiten = signal(0);
  readonly aufSeite = computed(() => this.seiten() > 0);

  seiteAn(): void {
    this.seiten.update((n) => n + 1);
  }

  seiteAus(): void {
    this.seiten.update((n) => Math.max(0, n - 1));
  }

  /**
   * Was der Setzling gerade zeigt: der zuletzt gemeldete Stand, sonst der vom Server. Ohne
   * Grundstand (abgemeldet, Spielgefühl „Aus“) nichts, auch nicht der zuletzt gemeldete.
   */
  readonly stand = computed<Levelstand | null>(() =>
    this.an() && this.grund() ? (this.gemeldet() ?? this.grund()) : null,
  );

  constructor() {
    const ende = inject(DestroyRef);
    inject(PunkteflugMeldungService)
      .gemeldet$.pipe(takeUntilDestroyed(ende))
      .subscribe((antwort) => this.melden(antwort));
    inject(FortschrittStandService)
      .level$.pipe(takeUntilDestroyed(ende))
      .subscribe((level) => {
        // Ein neuer Grundstand vom Server ersetzt die gemeldeten. Während eines Flugs nicht
        // dazwischen; fällt er weg (abgemeldet, Spielgefühl „Aus“), endet auch der Flug.
        this.grund.set(level);
        if (!level) {
          this.flug.set(null);
        }
        if (!this.flug()) {
          this.gemeldet.set(null);
        }
      });
  }

  /** Antwort einer Punkte-Aktion; ohne `punkteflug` (null) passiert nichts. */
  melden(antwort: PunkteflugAntwort | null | undefined): void {
    if (!antwort || !this.an() || !this.grund()) {
      return;
    }
    // Zwei Aktionen kurz nacheinander können beide denselben Stand vorher gelesen haben:
    // gefeiert wird nur ein Level, das über allem liegt, was die App schon kennt.
    const laufend = this.flug();
    const bekannt = Math.max(antwort.level_vorher, this.stand()?.level ?? 0, laufend?.nachher.level ?? 0);
    const flug = flugAus({ ...antwort, level_vorher: bekannt }, this.stand(), this.naechsteId++);
    if (!flug) {
      // Kein Level-up: nur still den neuen Stand übernehmen (Punkte dazu, etwa gesunken). Läuft
      // gerade ein Flug, landet er auf diesem Stand, sonst überschriebe seine Landung ihn; eine
      // verspätete Antwort mit tieferem Level stuft den gefeierten Aufstieg aber nicht zurück.
      const stand = levelAus(antwort);
      if (stand && laufend) {
        if (stand.level >= laufend.nachher.level) {
          laufend.nachher = stand;
        }
      } else if (stand) {
        this.gemeldet.set(stand);
      }
      return;
    }
    // Der Setzling am Rand ist eine Rückmeldung auf der Bühne (Einführung A+): Hat gerade eine
    // andere das Wort (Kopiert-Kasten, Dank, ein Rundgang), fliegt er nicht, der Stand stimmt still.
    // Auf der Seite Fortschritt steht er ohnehin, da braucht er das Wort nicht.
    if (!laufend && !this.aufSeite() && !this.buehne.einmalig('punkteflug', 'rueckmeldung')) {
      this.gemeldet.set(flug.nachher);
      return;
    }
    // Ein Flug, der noch läuft, landet sofort; der neue beginnt von dort und bündelt die
    // Punkte beider (Sternchen und Ansage zählen alles, was dazukam)
    if (laufend) {
      this.gemeldet.set(laufend.nachher);
      flug.vorher = laufend.nachher;
      flug.dazu += laufend.dazu;
    }
    this.flug.set(flug);
  }

  /** Die Komponente meldet: Sterne gelandet (oder ohne Bewegung sofort). */
  angekommen(flug: Flug): void {
    if (this.flug()?.id !== flug.id) {
      return;
    }
    this.gemeldet.set(flug.nachher);
    this.flug.set(null);
  }
}
