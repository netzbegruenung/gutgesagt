import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { catchError, map, startWith, switchMap } from 'rxjs/operators';

import { PassendesThema } from '../services/dtos/searchDtos';
import { SearchService } from '../services/search.service';
import { ROUTES } from '../shared/constants/app.constants';

/**
 * Die Themenseite (/thema/:schluessel, 22.12.2026): Ziel der Themenkarten auf der Startseite.
 * Alle Aussagen des Themas mit Antwort, meistgenutzte zuerst, je eine Karte; der Tipp fuehrt zur
 * Aussage mit ihren Antworten. Keine Textsuche: Gezeigt wird, was dem Thema zugeordnet ist.
 */
@Component({
  selector: 'app-thema-seite',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './thema-seite.component.html',
  styleUrls: ['./thema-seite.component.css'],
})
export class ThemaSeiteComponent {
  readonly aussageAdresse = ROUTES.AUSSAGE;
  readonly suche = ROUTES.SEARCH;

  /** null: laedt; 'fehler': nicht ladbar. */
  readonly thema = signal<PassendesThema | 'fehler' | null>(null);

  constructor() {
    const dienst = inject(SearchService);
    inject(ActivatedRoute)
      .paramMap.pipe(
        map((p) => p.get('schluessel') ?? ''),
        switchMap((schluessel) =>
          dienst.aussagenDesThemas(schluessel).pipe(
            map((a) => a.thema as PassendesThema | 'fehler' | null),
            catchError(() => of('fehler' as const)),
            startWith(null),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((t) => this.thema.set(t));
  }

  antwortenText(anzahl: number): string {
    return anzahl === 1 ? '1 Antwort' : `${anzahl} Antworten`;
  }
}
