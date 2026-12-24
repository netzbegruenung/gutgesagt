import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable, merge, of } from 'rxjs';
import { catchError, distinctUntilChanged, filter, map, switchMap, tap, timeout } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { THEMA_PARAM } from '../beitragsformular/beitrag-gespeichert/gespeichert-adresse';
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
import { AussageBlaseComponent } from '../shared/aussage-blase/aussage-blase.component';

/** So viele Aussagen ohne Antwort stehen auf der Themenseite; alle zeigt „Hier fehlt eine Antwort“. */
export const OHNE_ANTWORT_HOECHSTENS = 3;

/** So lange bleibt der Platz fuer Aussagen ohne Antwort frei, bis die Anmeldung bekannt ist. */
const ANMELDESTAND_MS = 3000;

/** Scheitert ein Teil über der Liste oder hängt er, fehlt nur er. */
function oderOhne<T, E>(teil: Observable<T>, ersatz: E): Observable<T | E> {
  return teil.pipe(timeout({ first: LADE_TIMEOUT_MS }), catchError(() => of(ersatz)));
}

/**
 * Die Themenseite (/thema/:schluessel, GLOSSARY.md "Themenseite"): Ziel der Themenkarten auf der
 * Startseite. Oben die Zahlen, dann die besten Antworten, für Angemeldete Aussagen ohne Antwort und
 * alle Aussagen des Themas mit Antwort, meistgenutzte zuerst; der Tipp fuehrt zur Aussage mit ihren
 * Antworten. Keine Textsuche: Gezeigt wird, was dem Thema zugeordnet ist. Die Liste wartet nicht
 * auf die Abschnitte darüber; bis sie da sind, halten Platzhalter ihren Platz frei.
 */
@Component({
  selector: 'app-thema-seite',
  standalone: true,
  imports: [AussageBlaseComponent, RouterLink, MatButtonModule, KartenlisteComponent, AussagekarteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './thema-seite.component.html',
  styleUrls: ['./thema-seite.component.css'],
})
export class ThemaSeiteComponent {
  readonly aussageAdresse = ROUTES.AUSSAGE;
  readonly suche = ROUTES.SEARCH;
  readonly hierFehlt = ROUTES.HIER_FEHLT_EINE_ANTWORT;
  readonly kommentarFormular = FORMULAR_PFAD.commentary;

  /** null: laedt; 'fehler': nicht ladbar. Die Liste steht, sobald sie da ist. */
  readonly thema = signal<PassendesThema | 'fehler' | null>(null);
  /** undefined: laedt; null: nicht ladbar. Beides haelt den Platz des Abschnitts. */
  readonly ueberblick = signal<ThemaUeberblick | null | undefined>(undefined);
  /** undefined: laedt; null: nicht ladbar; leer auch fuer Besucher, ihnen nennt der Kopf nur die Zahl. */
  readonly ohneAntwort = signal<UnbeantworteteAussage[] | null | undefined>(undefined);

  readonly platzhalter = Array.from({ length: OHNE_ANTWORT_HOECHSTENS }, (_, i) => i);

  readonly beste = computed<KartenDaten[] | null | undefined>(() => {
    const ueberblick = this.ueberblick();
    return ueberblick ? ueberblick.beste_antworten.map(ausEinzelansicht) : ueberblick;
  });
  /**
   * Der Abschnitt steht, wenn es Aussagen gibt; solange sie laden oder ausfallen, nur wenn die
   * Zahl im Kopf sagt, dass welche kommen.
   */
  readonly offeneZeigen = computed(() => {
    const offene = this.ohneAntwort();
    return offene ? offene.length > 0 : (this.ueberblick()?.ohne_antwort ?? 0) > 0;
  });
  readonly offenePlatz = computed(() =>
    this.platzhalter.slice(0, this.ueberblick()?.ohne_antwort ?? OHNE_ANTWORT_HOECHSTENS));
  readonly ersteOhneAntwort = computed(() => {
    const offene = this.ohneAntwort();
    return offene ? offene.slice(0, OHNE_ANTWORT_HOECHSTENS) : offene;
  });

  /** „Zurück“ fuehrt vom Formular wieder hierher; die Zahl der Suchenden bleibt weg (Datenschutzerklärung). */
  readonly antwortenParams = jeAussage(
    (a: UnbeantworteteAussage) => ({ ...beantwortenParams({ statement_id: a.statement_id }), [THEMA_PARAM]: this.schluessel }),
    (a) => `${this.schluessel}:${a.statement_id}`,
  );

  private schluessel = '';
  private readonly dienst = inject(SearchService);
  private readonly aussagen = inject(StatementService);

  constructor() {
    const schluessel$ = inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('schluessel') ?? ''));
    // Besucher setzt schon der PublicGuard. Unbekannt (null) heisst also: angemeldet, die Angaben
    // zur Person kommen gleich; bis dahin bleibt der Platz frei.
    const anmeldung$ = inject(AuthService).userInfo$;
    const angemeldet$ = anmeldung$.pipe(
      filter((info) => info !== null),
      timeout({ first: ANMELDESTAND_MS, with: () => anmeldung$ }),
      map((info) => info?.isAuthenticated === true),
      distinctUntilChanged(),
    );
    // Nach dem Blockieren oder Aufheben still neu holen, damit die nächste beste Antwort nachrückt
    const blockieren$ = toObservable(inject(BlockierenService).geaendert).pipe(distinctUntilChanged());

    schluessel$
      .pipe(
        tap((schluessel) => {
          this.schluessel = schluessel;
          this.thema.set(null);
          this.ueberblick.set(undefined);
          this.ohneAntwort.set(undefined);
        }),
        switchMap((schluessel) => {
          const liste$ = this.dienst.aussagenDerThemenseite(schluessel).pipe(
            map((antwort) => antwort.thema),
            catchError(() => of('fehler' as const)),
            tap((thema) => this.thema.set(thema)),
          );
          // Ein unbekanntes Thema fragt nur einmal: Jedes 404 zaehlt beim Gateway (docs/ARCHITECTURE.md)
          if (!(schluessel in THEMEN_NAMEN)) {
            return liste$;
          }
          const ueberblick$ = blockieren$.pipe(
            switchMap(() => oderOhne(this.dienst.themaUeberblick(schluessel), null)),
            // Scheitert das stille Neuholen, bleibt der vorige Stand
            tap((neu) => this.ueberblick.update((bisher) => neu ?? bisher ?? null)),
          );
          const ohneAntwort$ = angemeldet$.pipe(
            switchMap((ja) => (ja ? oderOhne(this.aussagen.ohneAntwortVorschau(schluessel), null) : of([]))),
            tap((liste) => this.ohneAntwort.set(liste)),
          );
          return merge(liste$, ueberblick$, ohneAntwort$);
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  /** „12 Aussagen mit 31 Antworten“, wie in der Gartenansicht gezählt; ohne Zahlen nur die der Liste. */
  zahlenText(thema: PassendesThema, zahlen: ThemaUeberblick | null): string {
    const aussagen = zahlen?.aussagen ?? thema.anzahl_aussagen;
    const text = aussagen === 1 ? '1 Aussage' : `${aussagen} Aussagen`;
    return !aussagen ? '' : zahlen?.antworten ? `${text} mit ${this.antwortenText(zahlen.antworten)}` : text;
  }

  ohneAntwortText(zahlen: ThemaUeberblick | null): string {
    return ohneAntwortText(zahlen?.ohne_antwort ?? 0);
  }

  antwortenText(anzahl: number): string {
    return anzahl === 1 ? '1 Antwort' : `${anzahl} Antworten`;
  }
}
