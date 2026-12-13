import { Component, ChangeDetectionStrategy, AfterViewInit, Injector, afterNextRender, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { LoggingService } from '../services/logging.service';
import { SHARED_IMPORTS } from '../shared/shared-imports';
import { RecentContentComponent } from '../recent-content/recent-content.component';
import { FangkorbWocheComponent } from '../fangkorb-woche/fangkorb-woche.component';
import { OftGenutztComponent } from '../oft-genutzt/oft-genutzt.component';
import { AboutTeaserComponent } from '../about-teaser/about-teaser.component';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { ContentRefreshService } from '../services/content-refresh.service';
import { KETTEN_ICONS } from '../shared/fangkorb-texte';
import { AuthService } from '../auth/auth.service';
import { combineLatest } from 'rxjs';
import { distinctUntilChanged, map } from 'rxjs/operators';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { RundgangBandComponent } from '../rundgang/rundgang-band.component';
import { SeitLetztemBesuchComponent } from '../seit-letztem-besuch/seit-letztem-besuch.component';
import { NaechsterSchrittComponent } from '../naechster-schritt/naechster-schritt.component';
import { SaalSpruchComponent } from '../saal-spruch/saal-spruch.component';
import { StartKachelComponent } from '../shared/start-kachel/start-kachel.component';
import { PAGE_TITLES, ROUTES } from '../shared/constants/app.constants';
import { GestoertEinstiegComponent } from '../shared/feedback/gestoert-einstieg.component';
import { SaisonZielComponent } from '../saison-ziel/saison-ziel.component';
import { SpielenTuerComponent } from '../start-tueren/spielen-tuer.component';
import { KonternTuerComponent } from '../start-tueren/kontern-tuer.component';
import { KGrussComponent } from './k-gruss.component';
import { SUCHFELD_FOKUS_FRAGMENT, SUCHFELD_ID } from '../naechster-schritt/naechster-schritt';
import { TeamZeileComponent } from './team-zeile.component';
import { StartEinfachComponent } from '../start-einfach/start-einfach.component';
import { START_EINFACH, WegService } from '../start-einfach/weg.service';
import { FunktionenService } from '../services/funktionen.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

/**
 * Am Desktop mit Maus springt der Fokus beim Laden ins Suchfeld; auf Touch-Geraeten
 * nicht, sonst klappte sofort die Tastatur auf (#644).
 */
export const AUTOFOKUS_MEDIEN = '(min-width: 960px) and (hover: hover) and (pointer: fine)';

@Component({
  selector: 'app-search-view',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ...SHARED_IMPORTS,
    MatButtonModule,
    MatIconModule,
    RouterLink,
    OftGenutztComponent,
    RecentContentComponent,
    FangkorbWocheComponent,
    AboutTeaserComponent,
    RundgangBandComponent,
    SeitLetztemBesuchComponent,
    NaechsterSchrittComponent,
    TeamZeileComponent,
    SaalSpruchComponent,
    StartKachelComponent,
    GestoertEinstiegComponent,
    SaisonZielComponent,
    SpielenTuerComponent,
    KonternTuerComponent,
    KGrussComponent,
    StartEinfachComponent,
  ],
  templateUrl: './search-view.component.html',
  styleUrls: ['./search-view.component.scss']
})
export class SearchViewComponent implements AfterViewInit {
  readonly kettenIcons = KETTEN_ICONS;
  /** Themen im Ueberblick (#783): Emoji-Zeichen wie die Symbole der anderen Kacheln (System-Emoji) (Startseite 28.11.). */
  readonly themenIcon = '🗺️';
  readonly gartenZiel = ROUTES.GARTEN;
  readonly gartenTitel = PAGE_TITLES.GARTEN;
  readonly autofokus = typeof window !== 'undefined' && !!window.matchMedia?.(AUTOFOKUS_MEDIEN).matches;
  /** Erst wenn feststeht, dass niemand angemeldet ist: kein Aufblitzen fuer Angemeldete. */
  readonly anonym$ = inject(AuthService).userInfo$.pipe(map((info) => info?.isAuthenticated === false));
  /** Erst wenn feststeht, ob jemand angemeldet ist (Fangkorb-Kasten: sein Link haengt daran). */
  readonly anmeldungGeklaert$ = inject(AuthService).userInfo$.pipe(map((info) => typeof info?.isAuthenticated === 'boolean'));
  /**
   * Reihenfolge der Türen (Regel des Trichters, #934, Entscheidung 08.12.2026; Zwei Türen
   * 09.12.2026): Wer angemeldet ist und nicht zum ersten Mal kommt (`erster_besuch` false),
   * sieht zuerst „Üben“; Neue und Besucher ohne Konto zuerst „Antwort finden“.
   */
  readonly spielenZuerst$ = combineLatest([
    inject(AuthService).userInfo$.pipe(map((info) => info?.isAuthenticated === true)),
    inject(UsageTrackingService).besuchStand$,
  ]).pipe(
    map(([angemeldet, besuch]) => angemeldet && besuch?.erster_besuch === false),
    distinctUntilChanged(),
  );
  /** Schalter `start_einfach`: die einfache Startseite statt der Türen und Karten. */
  private readonly weg = inject(WegService);
  readonly einfach = this.weg.an;
  /** Ist start_einfach sicher aus, geht der Vermerk der Weg-Zeile aus dem Browser (Löschkonzept). */
  private readonly wegAufraeumen = inject(FunktionenService)
    .stand$(START_EINFACH)
    .pipe(takeUntilDestroyed())
    .subscribe((an) => an === false && this.weg.aufraeumen());
  private readonly injector = inject(Injector);

  constructor(
    private logger: LoggingService,
    private router: Router,
    private route: ActivatedRoute,
    private contentRefreshService: ContentRefreshService
  ) {
    this.logger.debug('SearchViewComponent created');
  }

  ngAfterViewInit(): void {
    const timestamp = new Date().toISOString();
    this.logger.debug(`[${timestamp}] === SEARCH VIEW: ngAfterViewInit START ===`);

    // Handle query params for refresh
    this.route.queryParams.subscribe(params => {
      const paramTimestamp = new Date().toISOString();
      this.logger.debug(`[${paramTimestamp}] Query params received:`, params);

      if (params['refresh'] === 'true') {
        this.logger.info(`[${paramTimestamp}] === REFRESH QUERY PARAM DETECTED ===`);
        this.logger.debug('Will trigger content refresh after 100ms delay');

        setTimeout(() => {
          const triggerTimestamp = new Date().toISOString();
          this.logger.info(`[${triggerTimestamp}] === TRIGGERING CONTENT REFRESH FROM SEARCH VIEW ===`);
          this.contentRefreshService.triggerRefresh();
        }, 100);

        // Clear the refresh query param
        this.logger.debug('Clearing refresh query param');
        this.router.navigate([], {
          queryParams: { refresh: null },
          queryParamsHandling: 'merge',
          replaceUrl: true
        });
      }
    });

    // Handle fragment-based scrolling
    this.route.fragment.subscribe(fragment => {
      const fragTimestamp = new Date().toISOString();
      this.logger.debug(`[${fragTimestamp}] Fragment received:`, fragment);

      // „Antwort suchen“ nach einer Einladung: Fokus ins Suchfeld, auch auf Touch-Geräten,
      // denn die Person hat genau das angetippt. Ob die Bildschirmtastatur gleich aufgeht,
      // entscheidet der Browser: iOS Safari öffnet sie nach einer Navigation erst beim Antippen.
      if (fragment === SUCHFELD_FOKUS_FRAGMENT) {
        afterNextRender(
          () => {
            // Ohne preventScroll: Der Browser scrollt nur, wenn das Feld nicht zu sehen ist.
            document.getElementById(SUCHFELD_ID)?.focus();
            // Das Fragment wieder aus der Adresse: Zurück, Neuladen oder ein geteilter Link
            // setzen den Fokus sonst erneut, ohne dass jemand das Feld angetippt hat.
            void this.router.navigate([], {
              queryParamsHandling: 'preserve',
              fragment: undefined,
              replaceUrl: true,
            });
          },
          { injector: this.injector },
        );
        return;
      }

      if (fragment === 'recent-content') {
        this.logger.info('Will scroll to recent-content after minimal delay for DOM rendering');

        // Small delay just for DOM to render, not for backend indexing
        setTimeout(() => {
          const scrollTimestamp = new Date().toISOString();
          const element = document.getElementById('recent-content');

          if (element) {
            this.logger.info(`[${scrollTimestamp}] === SCROLLING TO RECENT CONTENT ===`);
            element.scrollIntoView({ behavior: 'smooth', block: 'start' });
            // Der Fokus folgt dem Sprung: Die angeklickte Kachel verschwindet danach (WCAG 2.4.3)
            element.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
          } else {
            this.logger.error(`[${scrollTimestamp}] Could not find element with id 'recent-content'`);
          }
        }, 100);  // Minimal delay just for DOM rendering
      }
    });

    this.logger.debug('=== SEARCH VIEW: ngAfterViewInit END ===');
  }
}
