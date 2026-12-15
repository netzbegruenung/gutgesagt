import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, filter, map, switchMap, take, timeout } from 'rxjs/operators';

import { SPIEL_ZEICHEN } from '../haeppchen/haeppchen-texte';
import { SUCHFELD_FOKUS_FRAGMENT } from '../naechster-schritt/naechster-schritt';
import { START_WARTEZEIT_MS } from '../seit-letztem-besuch/seit-letztem-besuch.service';
import { Anregung, AnregungenService } from '../services/anregungen.service';
import { FunktionenService } from '../services/funktionen.service';
import { SiegelComponent } from '../shared/components/siegel/siegel.component';
import { ROUTES } from '../shared/constants/app.constants';
import { ANTWORTEN_GENUG, Kachel, RasterDaten, TEXTE, anregungsKacheln, antwortKacheln, mischen, zuZweit } from './raster';

/** So viele Anregungen fragt das Raster ab; mehr als die zwei gezeigten, damit die Kniffe verschieden sein können. */
export const ANREGUNGEN_ANZAHL = 6;

interface RasterStand {
  kacheln: Kachel[];
  /** So viele am Ende stehen zu zweit in der Reihe. */
  zuZweit: number;
  /** Ob genug Antworten dabei sind; sonst bleibt der Einstieg („Zum Ausprobieren“). */
  genug: boolean;
  /** Ob es Anregungen gibt; sonst fehlt der Link dorthin. */
  anregungen: boolean;
}

/**
 * Das Raster unter „Frisch aus der Community“ auf der einfachen Startseite (Entscheidung
 * Maintainer 15.12.2026, „S2: gemischt“): höchstens neun Kacheln (am Handy sechs) aus Antworten,
 * zwei Anregungen und einer Übung, danach zwei Textlinks; endlich, ohne Nachladen.
 *
 * Es steht unter allem anderen und hält nichts auf: Die Antworten kommen aus dem Abruf, den die
 * Seite ohnehin macht, die Anregungen fragt es erst danach und wartet höchstens START_WARTEZEIT_MS;
 * Fehler, Schalter aus oder keine Anregungen heißen: Antworten füllen die Plätze. Der erste Stand
 * bleibt, damit nichts umspringt. Der Inhalt des Elements („Zum Ausprobieren“) erscheint nur bei
 * weniger als ANTWORTEN_GENUG Antworten, und erst, wenn das feststeht.
 */
@Component({
  selector: 'app-start-raster',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, RouterLink, SiegelComponent],
  templateUrl: './start-raster.component.html',
  styleUrls: ['../shared/kniff-farben.css', './start-raster.component.css'],
})
export class StartRasterComponent {
  /** undefined, solange oben noch etwas lädt. */
  readonly daten = input<RasterDaten | undefined>();

  readonly T = TEXTE;
  readonly spielZeichen = SPIEL_ZEICHEN;
  readonly haeppchenZiel = ROUTES.HAEPPCHEN;
  readonly suche = ROUTES.SEARCH;
  readonly sucheFragment = SUCHFELD_FOKUS_FRAGMENT;
  readonly anregungenZiel = '/anregungen';

  private readonly dienst = inject(AnregungenService);
  private readonly funktionen = inject(FunktionenService);

  readonly stand = toSignal(
    toObservable(this.daten).pipe(
      filter((d) => d !== undefined),
      take(1),
      switchMap((daten): Observable<RasterStand> => {
        const antworten = antwortKacheln(daten);
        // Ohne zwei Antworten wird es nie ein Raster: dann auch kein Abruf
        return (antworten.length < 2 ? of([]) : this.anregungen()).pipe(
          map((liste) => {
            const kacheln = mischen(antworten, anregungsKacheln(liste, daten.schonGezeigt), daten.ueben);
            return {
              kacheln,
              zuZweit: zuZweit(kacheln.length),
              genug: kacheln.filter((k) => k.art === 'antwort').length >= ANTWORTEN_GENUG,
              anregungen: liste.length > 0,
            };
          }),
        );
      }),
    ),
  );

  /** Leer bei Schalter aus, Fehler oder zu später Antwort. */
  private anregungen(): Observable<Anregung[]> {
    return this.funktionen.stand$('anregungen').pipe(
      switchMap((an) => (an === false ? of(null) : this.dienst.liste(null, ANREGUNGEN_ANZAHL))),
      map((liste) => liste ?? []),
      timeout({ first: START_WARTEZEIT_MS }),
      take(1),
      catchError(() => of([])),
    );
  }
}
