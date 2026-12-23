import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Observable, concat, of } from 'rxjs';
import { catchError, map, scan } from 'rxjs/operators';

import { SearchComponent } from '../search/search.component';
import { MetricsService } from '../services/metrics.service';
import { bestandszahl, zuwachsZahl } from '../search-view/bestandszahl';
import { nachladeStrom } from '../shared/selbst-nachladen';
import * as T from './tueren-texte';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/** Bestand und Zuwachs („+N diese Woche“, null ohne) für die Unterzeile. */
interface Zahl {
  bestand: number;
  neu: number | null;
}

/** So oft lädt die Zahl nach; sie ist abgerundet und ändert sich selten. */
export const BESTAND_NACHLADEN_MS = 5 * 60 * 1000;

/**
 * Tür „Antwort finden“ oben auf der Startseite (Zwei Türen, V4, Entscheidung Maintainer
 * 09.12.2026): das Suchfeld direkt in der Tür, darüber die Bestandszahl („800 Antworten
 * parat · +8 diese Woche“, der Zuwachs nur ab 3 neuen). Die Zahl hängt an keinem Schalter, zählt nur, was für alle sichtbar ist, und ist
 * abgerundet (search-view/bestandszahl.ts); ohne Zahl steht die Zeile ohne Zahl. Eine
 * gescheiterte Zählung behält die letzte Zahl. Die Klasse `such-band` gibt dem Suchknopf die
 * Farben des gelben Bands (styles.css).
 */
@Component({
  selector: 'app-kontern-tuer',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ZeichenComponent, SearchComponent],
  template: `
    <section class="tuer kontern such-band" aria-labelledby="tuer-kontern-titel" data-testid="tuer-kontern">
      <div class="tuer-kopf">
        <app-zeichen class="tuer-symbol" z="finden" />
        <div>
          <h2 id="tuer-kontern-titel">{{ T.KONTERN }}</h2>
          <p class="tuer-unter" data-testid="bestand">{{ unterzeile() }}</p>
        </div>
      </div>
      <!-- Statt „Beispiel probieren“: Das Feld tippt Hot Takes vor (Designrunde 17.11.) -->
      <app-search class="tuer-suche" feldId="suche" [autofokus]="autofokus()"
                  [beispielAnimation]="true"></app-search>
    </section>
  `,
  styleUrls: ['./tueren.css'],
})
export class KonternTuerComponent {
  /** Am Desktop mit Maus springt der Fokus beim Laden ins Suchfeld (search-view, AUTOFOKUS_MEDIEN). */
  readonly autofokus = input(false);
  readonly T = T;

  private readonly metrics = inject(MetricsService);

  /** Erster Abruf über den Frontend-Cache, danach still und frisch im Takt. */
  readonly unterzeile = toSignal(
    concat(this.zahl(false), nachladeStrom(() => this.zahl(true), { ms: BESTAND_NACHLADEN_MS }).pipe(map((l) => (l.fehler === null ? l.daten : null)))).pipe(
      // Eine gescheiterte Zählung (null) behält die letzte Zahl
      scan((letzte: Zahl | null, neu: Zahl | null) => neu ?? letzte, null),
      map((z) => (z !== null ? T.antwortenParat(z.bestand, z.neu) : T.KONTERN_UNTER)),
    ),
    { initialValue: T.KONTERN_UNTER },
  );

  /** Abgerundete Zahl der Antworten mit Zuwachs; null bei zu wenig Bestand, Ausfall (0) oder Fehler. */
  private zahl(still: boolean): Observable<Zahl | null> {
    return this.metrics.getMetrics(still).pipe(
      map((m) => {
        const bestand = bestandszahl(m?.commentary_count, m?.statement_count)?.kommentare;
        return bestand !== undefined ? { bestand, neu: zuwachsZahl(m?.zuwachs, m?.commentary_count) } : null;
      }),
      catchError(() => of(null)),
    );
  }
}
