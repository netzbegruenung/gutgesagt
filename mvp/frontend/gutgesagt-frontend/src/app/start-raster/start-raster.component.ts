import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, filter, map, switchMap, take, takeWhile, timeout } from 'rxjs/operators';

import { ausSuchergebnis } from '../beitragskarte/karten-daten';
import { SPIEL_ZEICHEN } from '../haeppchen/haeppchen-texte';
import { SUCHFELD_FOKUS_FRAGMENT } from '../naechster-schritt/naechster-schritt';
import { UebergangService } from '../netz/uebergang';
import { START_WARTEZEIT_MS } from '../seit-letztem-besuch/seit-letztem-besuch.service';
import { Anregung, AnregungenService } from '../services/anregungen.service';
import { FunktionenService } from '../services/funktionen.service';
import { ROUTES } from '../shared/constants/app.constants';
import { HAND, SCHATTEN } from '../shared/marke/hand';
import { CONTENT_TYPE_REGISTRY, resolveContentType } from '../shared/content-type-registry';
import { ANTWORTEN_GENUG, AntwortKachel, Kachel, RasterDaten, TEXTE, anregungsKacheln, antwortKacheln, mischen, zuZweit } from './raster';
import { RasterMerker } from './raster-merker';

/** So viele Anregungen fragt das Raster ab; mehr als die zwei gezeigten, damit die Kniffe verschieden sein können. */
export const ANREGUNGEN_ANZAHL = 6;

export interface RasterStand {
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
 *
 * Eine Antwort-Kachel dreht sich beim Tippen zur Beitragsseite um (netz/uebergang.ts). Auf dem
 * direkten Rückweg steht derselbe Stand sofort wieder da (RasterMerker), dann dreht sie sich zurück.
 */
@Component({
  selector: 'app-start-raster',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, RouterLink],
  templateUrl: './start-raster.component.html',
  styleUrls: ['../shared/kniff-farben.css', './start-raster.component.css'],
})
export class StartRasterComponent {
  /** undefined, solange oben noch etwas lädt. */
  readonly daten = input<RasterDaten | undefined>();

  readonly T = TEXTE;
  /** Die Hand aus Logo und Siegel, hier fest nach oben: die Reaktion an der Antwortblase. */
  readonly HAND = HAND;
  readonly SCHATTEN = SCHATTEN;
  readonly spielZeichen = SPIEL_ZEICHEN;
  readonly haeppchenZiel = ROUTES.HAEPPCHEN;
  readonly suche = ROUTES.SEARCH;
  readonly sucheFragment = SUCHFELD_FOKUS_FRAGMENT;
  readonly anregungenZiel = '/anregungen';

  private readonly dienst = inject(AnregungenService);
  private readonly funktionen = inject(FunktionenService);

  private readonly uebergang = inject(UebergangService);
  private readonly merker = inject(RasterMerker);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly gemerkt = this.merker.fuer(this.uebergang.rueckwegVon);

  readonly stand = toSignal<RasterStand>(
    this.gemerkt ? of(this.gemerkt.stand) : toObservable(this.daten).pipe(
      filter((d) => d !== undefined),
      // Der erste Stand mit Antworten; nach einem Ausfall kommen sie später als der leere
      takeWhile((d) => d.beitraege.length === 0, true),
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

  constructor() {
    // Zurück von der Beitragsseite: Die Kachel nimmt Fokus und Platz wieder ein. Nur wenn sie sofort
    // dasteht: Ein spätes Raster risse den Fokus sonst aus dem Suchfeld
    afterRenderEffect(() => {
      const id = this.uebergang.rueckwegVon;
      const i = this.stand()?.kacheln.findIndex((k) => k.art === 'antwort' && k.pfad[1] === id) ?? -1;
      const kachel = this.host.nativeElement.querySelectorAll<HTMLElement>('.kachel')[i];
      if (this.gemerkt && id && kachel?.offsetWidth && this.uebergang.rueckFokusNehmen(id, kachel)) {
        this.uebergang.standZurueck(kachel);
        kachel.querySelector('a')?.focus({ preventScroll: true });
      }
    });
  }

  /** Tipp auf eine Antwort-Kachel: Gleich dreht sie sich um; nicht mit Zusatztaste (neuer Tab). */
  umdrehen(kachel: AntwortKachel, ereignis: MouseEvent): void {
    // Gleich nach dem Rückweg lädt oben noch etwas, dann gilt der gemerkte Stand
    const beitraege = this.daten()?.beitraege ?? this.gemerkt?.beitraege ?? [];
    const stand = this.stand();
    const beitrag = beitraege.find((b) => b.id === kachel.pfad[1]);
    if (!beitrag || !stand || ereignis.button !== 0 || ereignis.ctrlKey || ereignis.metaKey || ereignis.shiftKey || ereignis.altKey) {
      return;
    }
    const feld = CONTENT_TYPE_REGISTRY[resolveContentType(beitrag.result_type) ?? 'commentary'].resultField!;
    const daten = ausSuchergebnis({
      score: 1,
      statement_text: beitrag.aussage?.text ?? '',
      statement_similarity_score: 0,
      reply_relevance: 0,
      content_type: beitrag.result_type ?? undefined,
      [feld]: beitrag,
    });
    const { id, text, themen } = beitrag.aussage ?? {};
    const li = (ereignis.currentTarget as HTMLElement).closest<HTMLElement>('.kachel');
    this.uebergang.starten(daten, 'titel', li, { aussage: id && text ? { id, text, themen } : null });
    this.merker.merken(daten.id, { beitraege: [...beitraege], stand });
  }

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
