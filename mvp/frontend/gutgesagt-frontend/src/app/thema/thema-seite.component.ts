import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable, Subject, combineLatest, forkJoin, of } from 'rxjs';
import { catchError, distinctUntilChanged, filter, map, startWith, switchMap, timeout } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { KartenlisteComponent } from '../beitragskarte/kartenliste.component';
import { KartenDaten, ausEinzelansicht } from '../beitragskarte/karten-daten';
import { ohneAntwortText } from '../garten/garten.service';
import { beantwortenParams } from '../hier-fehlt-eine-antwort/hier-fehlt-eine-antwort.component';
import { BlockierenService } from '../services/blockieren.service';
import { PassendesThema, ThemaUeberblick } from '../services/dtos/searchDtos';
import { UnbeantworteteAussage } from '../services/dtos/statementDtos';
import { SearchService } from '../services/search.service';
import { StatementService } from '../services/statement.service';
import { AussagekarteComponent, jeAussage } from '../shared/aussagekarte/aussagekarte.component';
import { ROUTES } from '../shared/constants/app.constants';
import { FORMULAR_PFAD } from '../shared/formular-adresse';
import { LADE_TIMEOUT_MS } from '../shared/lade-wiederholung';
import { THEMEN_NAMEN } from './themen-namen';

/** So viele Aussagen ohne Antwort stehen auf der Themenseite; alle zeigt „Hier fehlt eine Antwort“. */
export const OHNE_ANTWORT_HOECHSTENS = 3;

interface ThemenStand {
  thema: PassendesThema;
  /** null: nicht ladbar; die Seite zeigt dann nur die Liste. */
  ueberblick: ThemaUeberblick | null;
  /** Nur Angemeldete; Besuchern nennt der Kopf ihre Zahl. */
  ohneAntwort: UnbeantworteteAussage[];
}

/** So lange wartet die Seite beim ersten Aufruf auf den Anmeldestand; danach gilt sie als Besuch. */
const ANMELDESTAND_MS = 3000;

/** Scheitert ein Teil über der Liste oder hängt er, fehlt nur er, nicht die Seite. */
function oderOhne<T, E>(teil: Observable<T>, ersatz: E): Observable<T | E> {
  return teil.pipe(timeout({ first: LADE_TIMEOUT_MS }), catchError(() => of(ersatz)));
}

/**
 * Die Themenseite (/thema/:schluessel, GLOSSARY.md "Themenseite"): Ziel der Themenkarten auf der
 * Startseite. Oben die Zahlen, dann die besten Antworten, für Angemeldete Aussagen ohne Antwort und
 * alle Aussagen des Themas mit Antwort, meistgenutzte zuerst; der Tipp fuehrt zur Aussage mit ihren
 * Antworten. Keine Textsuche: Gezeigt wird, was dem Thema zugeordnet ist.
 */
@Component({
  selector: 'app-thema-seite',
  standalone: true,
  imports: [RouterLink, KartenlisteComponent, AussagekarteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './thema-seite.component.html',
  styleUrls: ['./thema-seite.component.css'],
})
export class ThemaSeiteComponent {
  readonly aussageAdresse = ROUTES.AUSSAGE;
  readonly suche = ROUTES.SEARCH;
  readonly hierFehlt = ROUTES.HIER_FEHLT_EINE_ANTWORT;
  readonly kommentarFormular = FORMULAR_PFAD.commentary;

  /** null: laedt; 'fehler': nicht ladbar. */
  readonly stand = signal<ThemenStand | 'fehler' | null>(null);

  readonly beste = computed<KartenDaten[]>(() => {
    const stand = this.stand();
    return stand && stand !== 'fehler' ? (stand.ueberblick?.beste_antworten ?? []).map(ausEinzelansicht) : [];
  });

  /** Ohne die Zahl der Suchenden: Die nennt nur „Hier fehlt eine Antwort“ (Datenschutzerklärung). */
  readonly antwortenParams = jeAussage((a: UnbeantworteteAussage) => beantwortenParams({ statement_id: a.statement_id }));

  private readonly dienst = inject(SearchService);
  private readonly aussagen = inject(StatementService);
  /** Nach dem Blockieren oder Aufheben: still neu holen, damit die nächste beste Antwort nachrückt. */
  private readonly nochmal$ = new Subject<void>();

  constructor() {
    const blockieren = inject(BlockierenService);
    let bisher = blockieren.geaendert();
    effect(() => {
      const neu = blockieren.geaendert();
      if (neu !== bisher) {
        bisher = neu;
        untracked(() => this.nochmal$.next());
      }
    });

    // Beim direkten Aufruf ist der Anmeldestand erst unbekannt (null): kurz warten statt zweimal laden
    const anmeldung$ = inject(AuthService).userInfo$;
    const angemeldet$ = anmeldung$.pipe(
      filter((info) => info !== null),
      timeout({ first: ANMELDESTAND_MS, with: () => anmeldung$ }),
      map((info) => info?.isAuthenticated === true),
      distinctUntilChanged(),
    );
    const schluessel$ = inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('schluessel') ?? ''));

    combineLatest([schluessel$, angemeldet$])
      .pipe(
        switchMap(([schluessel, angemeldet]) =>
          this.nochmal$.pipe(
            startWith(null),
            switchMap((_, lauf) =>
              // Scheitert das stille Neuholen, bleibt die Seite, wie sie ist
              this.laden(schluessel, angemeldet).pipe(filter((stand) => lauf === 0 || stand !== 'fehler')),
            ),
            startWith(null),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((stand) => this.stand.set(stand));
  }

  private laden(schluessel: string, angemeldet: boolean): Observable<ThemenStand | 'fehler'> {
    // Ein unbekanntes Thema fragt nur einmal: Jedes 404 zaehlt beim Gateway (docs/ARCHITECTURE.md)
    const bekannt = schluessel in THEMEN_NAMEN;
    return forkJoin({
      thema: this.dienst.aussagenDesThemas(schluessel).pipe(map((antwort) => antwort.thema)),
      ueberblick: bekannt ? oderOhne(this.dienst.themaUeberblick(schluessel), null) : of(null),
      ohneAntwort:
        bekannt && angemeldet ? oderOhne(this.aussagen.unbeantworteteAussagen(schluessel, true), []) : of([]),
    }).pipe(catchError(() => of('fehler' as const)));
  }

  /** „12 Aussagen mit 31 Antworten“; ohne Überblick nur die Aussagen. */
  zahlenText(stand: ThemenStand): string {
    const aussagen = stand.thema.anzahl_aussagen;
    const text = aussagen === 1 ? '1 Aussage' : `${aussagen} Aussagen`;
    return stand.ueberblick ? `${text} mit ${this.antwortenText(stand.ueberblick.antworten)}` : text;
  }

  /** Der Überblick zählt aus einem Zwischenstand; steht die frischere Liste da, zählt mindestens sie. */
  ohneAntwortText(stand: ThemenStand): string {
    return ohneAntwortText(Math.max(stand.ueberblick?.ohne_antwort ?? 0, stand.ohneAntwort.length));
  }

  ersteOhneAntwort(stand: ThemenStand): UnbeantworteteAussage[] {
    return stand.ohneAntwort.slice(0, OHNE_ANTWORT_HOECHSTENS);
  }

  mehrOhneAntwort(stand: ThemenStand): boolean {
    return stand.ohneAntwort.length > OHNE_ANTWORT_HOECHSTENS;
  }

  antwortenText(anzahl: number): string {
    return anzahl === 1 ? '1 Antwort' : `${anzahl} Antworten`;
  }
}
