import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Subscription } from 'rxjs';

import { ROUTES } from '../shared/constants/app.constants';
import { FunktionenService } from '../services/funktionen.service';
import { Anregung, AnregungenService } from '../services/anregungen.service';
import { KNIFFE, KniffWert } from '../shared/kniffe';
import { AnregungKachelComponent } from './anregung-kachel.component';

export type Zustand = 'laedt' | 'aus' | 'fehler' | 'leer' | 'liste';

export const ANREGUNGEN_TEXTE = {
  titel: 'Anregungen',
  einleitung:
    'Posts, die funktionieren – zum Selbstposten. Schau dir den Kniff an, nimm die Lernpunkte mit und schreib deinen eigenen Post.',
  filter: 'Nach Kniff filtern',
  alle: 'Alle',
  aus: 'Anregungen gibt es hier noch nicht.',
  leer: 'Noch keine Anregungen.',
  leerMitKniff: 'Noch keine Anregungen mit diesem Kniff.',
  ladeFehler: 'Die Anregungen ließen sich gerade nicht laden.',
  erneutVersuchen: 'Erneut versuchen',
  zurStartseite: 'Zur Startseite',
  postEinstellen: 'Post vorschlagen',
} as const;

/**
 * Seite „Anregungen“ (#804, Stufe 1, Schalter `anregungen`): sichtbare Posts als Kacheln,
 * neueste zuerst, Filter nach Kniff. Am Handy eine Spalte, ab 600 px ein Raster.
 *
 * Meldet `FunktionenService` den Schalter aus, fragt die Seite den Endpunkt nicht. Der
 * Filter steht nur in der Seite, nicht in der Adresse und nicht im Browser; gezählt wird
 * nichts. Ein Fehler zeigt „Erneut versuchen“, die Liste lädt beim Filterwechsel selbst.
 */
@Component({
  selector: 'app-anregungen',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButtonModule, MatIconModule, MatProgressSpinnerModule, AnregungKachelComponent],
  templateUrl: './anregungen.component.html',
  styleUrls: ['./anregungen.component.scss'],
})
export class AnregungenComponent implements OnInit {
  private readonly dienst = inject(AnregungenService);
  private readonly funktionen = inject(FunktionenService);
  private readonly destroyRef = inject(DestroyRef);

  readonly texte = ANREGUNGEN_TEXTE;
  readonly kniffe = KNIFFE;
  readonly start = ROUTES.SEARCH;
  readonly postFormular = '/workflow/add-post';

  readonly zustand = signal<Zustand>('laedt');
  readonly anregungen = signal<Anregung[]>([]);
  readonly kniff = signal<KniffWert | null>(null);
  private abruf?: Subscription;

  ngOnInit(): void {
    this.funktionen
      .frisch('anregungen')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((an) => (an ? this.laden() : this.zustand.set('aus')));
  }

  waehlen(kniff: KniffWert | null): void {
    if (this.kniff() === kniff) {
      return;
    }
    this.kniff.set(kniff);
    this.laden();
  }

  laden(): void {
    this.abruf?.unsubscribe();
    this.zustand.set('laedt');
    this.abruf = this.dienst
      .liste(this.kniff())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (liste) => {
          if (liste === null) {
            this.zustand.set('aus');
            return;
          }
          this.anregungen.set(liste);
          this.zustand.set(liste.length ? 'liste' : 'leer');
        },
        error: (fehler) => this.zustand.set(fehler?.status === 404 ? 'aus' : 'fehler'),
      });
  }
}
