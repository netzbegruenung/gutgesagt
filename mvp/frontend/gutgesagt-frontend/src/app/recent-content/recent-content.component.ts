import { RouterLink } from '@angular/router';
import { FunktionenService } from '../services/funktionen.service';
import { Component, OnInit, OnDestroy, ChangeDetectorRef, DestroyRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ContentService, RecentContentResponse } from '../services/content.service';
import { LoggingService } from '../services/logging.service';
import { ContentRefreshService } from '../services/content-refresh.service';
import { Subject, Subscription } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { ResultCarouselComponent } from '../result-carousel/result-carousel.component';
import { KartenlisteComponent } from '../beitragskarte/kartenliste.component';
import { KartenDaten, ausSuchergebnis } from '../beitragskarte/karten-daten';
import { LoadingSpinnerComponent } from '../shared/components/loading-spinner/loading-spinner.component';
import { ErrorMessageComponent } from '../shared/components/error-message/error-message.component';
import { LadeWiederholung } from '../shared/lade-wiederholung';
import { AUS_NACHLADEN_MS, selbstNachladen } from '../shared/selbst-nachladen';

/**
 * So oft laedt der Bereich still nach: selten wie Saison und Bestandszahl, denn jede Startseite
 * fragt, auch ohne Konto, und viele teilen sich im Hallen-WLAN eine IP (docs/ARCHITECTURE.md).
 * Eigene Handlungen laden ihn sofort nach (ContentRefreshService).
 */
export const FEED_NACHLADEN_MS = AUS_NACHLADEN_MS;

/** So viele Beitraege zeigt der Teaser auf der Startseite. */
export const TEASER_ANZAHL = 5;

/**
 * Mobil zeigt die Liste nur so viele: fuenf volle Karten untereinander schoben den Rest
 * der Startseite um rund vier Bildschirmhoehen nach unten (#599). Eine Seite "Alle neuen
 * Inhalte" gibt es nicht, deshalb nur gekuerzt.
 */
export const MOBIL_ANZAHL = 3;

/** Antworten auf Aussagen; Posts und Bilder zeigen Fremdes, sie antworten nicht selbst. */
const ANTWORT_TYPEN = ['commentary', 'generictext'];

/**
 * Die Karten am Handy: die neuesten MOBIL_ANZAHL, aber mindestens eine Antwort, wenn eine
 * geladen ist (UX-Rundgang 08.12.: nach vier Posts zeigte der Feed keine Antwort mehr, und
 * Antworten sind, wofür man Gut gesagt aufmacht). Dann weicht die letzte der drei der
 * neuesten Antwort; die Reihenfolge bleibt nach Zeit.
 */
export function mobilAuswahl(karten: KartenDaten[]): KartenDaten[] {
  const neueste = karten.slice(0, MOBIL_ANZAHL);
  if (neueste.length < MOBIL_ANZAHL || neueste.some((karte) => ANTWORT_TYPEN.includes(karte.typ ?? ''))) {
    return neueste;
  }
  const antwort = karten.slice(MOBIL_ANZAHL).find((karte) => ANTWORT_TYPEN.includes(karte.typ ?? ''));
  return antwort ? [...neueste.slice(0, MOBIL_ANZAHL - 1), antwort] : neueste;
}

/**
 * /recent mischt alle vier Typen nach Zeit (api/v1/content.py, Startseite lebendig 07.12.2026);
 * Posts und Bilder mit genau den Feldern der anonymen Suche, ohne Anzeigenamen.
 */
export const TEASER_TYPEN = ['commentary', 'generictext', 'post', 'image'];

/**
 * Frisch heisst: in den letzten 7 Tagen ergaenzt, wie die Kachel „Frisch aus der Community“
 * unter „Seit deinem letzten Besuch“ (GLOSSARY.md, Rueckmeldung). /recent selbst kennt
 * kein Zeitfenster, es liefert die neuesten sichtbaren Beitraege jeden Alters.
 */
export const FRISCH_TAGE = 7;

/** Ist nichts frisch, zeigt der Bereich so viele der zuletzt ergaenzten (Entscheidung 26.11.). */
export const ZULETZT_ANZAHL = 3;

/**
 * Was der Bereich zeigt: frische Beitraege, sonst die zuletzt ergaenzten jeden Alters,
 * und nur ganz ohne Beitraege den Anfang (Entscheidung 26.11.: nie „Noch keine neuen
 * Beitraege“).
 */
export type RecentContentStand = 'frisch' | 'zuletzt' | 'anfang';

export const RECENT_CONTENT_TITEL: Record<RecentContentStand, string> = {
  frisch: 'Frisch aus der Community',
  zuletzt: 'Zuletzt ergänzt',
  anfang: 'Frisch aus der Community',
};

/** Ob ein Beitrag mit diesem Zeitstempel noch frisch ist; ohne lesbares Datum nicht. */
export function istFrisch(erstellt: string | undefined, jetzt: number = Date.now()): boolean {
  const zeit = erstellt ? Date.parse(erstellt) : NaN;
  return !Number.isNaN(zeit) && jetzt - zeit <= FRISCH_TAGE * 24 * 60 * 60 * 1000;
}

@Component({
  selector: 'app-recent-content',
  standalone: true,
  imports: [
    CommonModule,
    ResultCarouselComponent,
    KartenlisteComponent,
    LoadingSpinnerComponent,
    ErrorMessageComponent,
    RouterLink
  ],
  templateUrl: './recent-content.component.html',
  styleUrls: ['./recent-content.component.css']
})
export class RecentContentComponent implements OnInit, OnDestroy {
  karten: KartenDaten[] = [];
  stand: RecentContentStand = 'frisch';
  loading = false;
  error = '';
  /** Bis 599 px eine Liste, darueber das Karussell. */
  istMobil = false;
  private destroy$ = new Subject<void>();
  /** Gestreut, weil nach einem Ausfall viele Startseiten zugleich wiederkommen. */
  private readonly wiederholung = new LadeWiederholung(this.destroy$, { streuung: 0.3 });
  private ladeAbo?: Subscription;
  private readonly destroyRef = inject(DestroyRef);
  /** Einstieg „Anregungen“ (#804) nur mit dem Schalter. */
  readonly anregungen = inject(FunktionenService).an('anregungen');

  get titel(): string {
    return RECENT_CONTENT_TITEL[this.stand];
  }

  /** Mobil drei, mindestens eine Antwort darunter (mobilAuswahl); ab 600 px alle im Karussell. */
  get angezeigteKarten(): KartenDaten[] {
    return this.istMobil ? mobilAuswahl(this.karten) : this.karten;
  }

  constructor(
    private contentService: ContentService,
    private logger: LoggingService,
    private cdr: ChangeDetectorRef,
    private contentRefreshService: ContentRefreshService,
    private breakpointObserver: BreakpointObserver
  ) {}

  ngOnInit(): void {
    this.breakpointObserver
      .observe('(max-width: 599px)')
      .pipe(takeUntil(this.destroy$))
      .subscribe((zustand) => {
        this.istMobil = zustand.matches;
        this.cdr.markForCheck();
      });

    this.loadRecentContent();
    this.stillNachladen();

    this.contentRefreshService.refresh$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.logger.info('Neueste Inhalte: Aktualisierung angefordert');
        this.loading = true;
        this.cdr.markForCheck();
        this.loadRecentContent();
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  loadRecentContent(): void {
    this.loading = true;
    this.error = '';
    this.laden();
  }

  /** Ein Ladeversuch; nach einem Fehler folgen weitere von selbst, die Meldung bleibt so lange stehen. */
  private laden(): void {
    this.ladeAbo?.unsubscribe();
    this.wiederholung.abbrechen();
    this.ladeAbo = this.contentService.getRecentContent(TEASER_ANZAHL).pipe(takeUntil(this.destroy$)).subscribe({
      next: (response: RecentContentResponse) => {
        this.uebernehmen(response);
        this.logger.info(`Neueste Inhalte (${this.stand}): ${this.karten.length} Karten`, this.karten.map((karte) => karte.id));
        this.loading = false;
        this.error = '';
        this.wiederholung.erfolg();
        this.cdr.detectChanges();
      },
      error: (error) => {
        this.logger.error('Failed to load recent content', error);
        const versuchtWeiter = this.wiederholung.fehlgeschlagen(error, () => this.laden());
        this.error =
          'Die neuesten Beiträge konnten gerade nicht geladen werden.' + (versuchtWeiter ? ' Die Seite versucht es weiter.' : '');
        // Ueber der Fehlermeldung immer derselbe Titel, auch nach einem Nachladen
        this.stand = 'frisch';
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  /**
   * Still nachladen (Grundsatz 13.11.: nie „bitte neu laden“): ohne Spinner, und nur wenn
   * sich die Antwort geaendert hat (Stand, Karten oder ihr Inhalt), damit das Karussell nicht
   * ohne Grund neue Eingaben bekommt. Ein Fehler laesst die angezeigten Karten stehen; der
   * naechste Takt versucht es neu.
   */
  private stillNachladen(): void {
    selbstNachladen(
      () => this.contentService.getRecentContent(TEASER_ANZAHL),
      this.destroyRef,
      {
        next: (response) => {
          if (this.loading) {
            return;
          }
          if (this.kennung(response) === this.letzteKennung && !this.error) {
            return;
          }
          this.ladeAbo?.unsubscribe();
          this.wiederholung.erfolg();
          this.uebernehmen(response);
          this.error = '';
          this.cdr.detectChanges();
        },
      },
      FEED_NACHLADEN_MS,
    );
  }

  /** Die zuletzt uebernommene Antwort als Text, um Aenderungen zu erkennen. */
  private letzteKennung = '';

  /** Alles, was die Karten zeigen: die Beitraege der Antwort (ohne fremde Typen). */
  private kennung(response: RecentContentResponse): string {
    return JSON.stringify(response.results.filter((item) => TEASER_TYPEN.includes(item.result_type)));
  }

  private uebernehmen(response: RecentContentResponse): void {
    this.letzteKennung = this.kennung(response);
    const beitraege = response.results.filter((item) => TEASER_TYPEN.includes(item.result_type));
    // Nichts frisch: die zuletzt ergaenzten statt eines leeren Bereichs
    this.stand =
      beitraege.length === 0 ? 'anfang' : beitraege.some((item) => istFrisch(item.created)) ? 'frisch' : 'zuletzt';
    this.karten = (this.stand === 'zuletzt' ? beitraege.slice(0, ZULETZT_ANZAHL) : beitraege).map((item) =>
      ausSuchergebnis({
        score: 1.0,
        // Worauf der Beitrag antwortet; die Karte zeigt es als "Antwort auf" (BDK-Rueckmeldungen)
        statement_text: item.aussage?.text ?? '',
        statement_similarity_score: 0,
        reply_relevance: 0,
        content_type: item.result_type,
        [`${item.result_type}_result`]: item,
      }),
    );
  }

  retryLoad = () => {
    this.loadRecentContent();
  }
}
