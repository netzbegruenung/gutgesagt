import { SeitenTitelService } from './shared/services/seiten-titel.service';
import { Component, DestroyRef, OnDestroy, OnInit, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterOutlet } from '@angular/router';
import { Router, ActivatedRoute, NavigationEnd } from '@angular/router';
import { NavigationService } from './services/navigation.service';
import { LoggingService } from './services/logging.service';
import { AuthService, UserInfo } from './auth/auth.service';
import { RueckmeldungService } from './services/rueckmeldung.service';
import { Art9EinwilligungService } from './services/art9-einwilligung.service';
import { ProfilbildService } from './services/profilbild.service';
import { rueckkehrzielLesen, rueckkehrzielLoeschen } from './login/rueckkehrziel';
import { hilfeNachAnmeldung } from './help-dialog/help-dialog.component';
import { hinweisNachAnmeldung } from './auth/nach-anmeldung';
import { FooterComponent } from "./footer/footer.component";
import { HauptnavigationComponent } from './shared/components/hauptnavigation/hauptnavigation.component';
import { FarbschemaSchalterComponent } from './shared/components/farbschema-schalter/farbschema-schalter.component';
import { HimmelComponent } from './shared/sonnenlauf/himmel.component';
import { MobileHeaderComponent } from './shared/components/mobile-header/mobile-header.component';
import { RouteConfig, RouteConfigService } from './shared/services/route-config.service';
import { Subject } from 'rxjs';
import { takeUntil, filter } from 'rxjs/operators';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { PAGE_TITLES, ROUTES, aufEinladung, ohneAnmeldeKnopf } from './shared/constants/app.constants';
import { RundgangComponent } from './rundgang/rundgang.component';
import { ProbeBandComponent } from './probieren/probe-band.component';
import { probeNachAnmeldung } from './probieren/probe-nach-anmeldung';
import { OffeneEinladungenService } from './shared/einladung/offene-einladungen.service';
import { RundgangService } from './rundgang/rundgang.service';
import { meineAusBestand, richtungAusBestand } from './wegweiser/richtung-bestand';
import { RichtungKopfComponent } from './wegweiser/richtung-kopf.component';
import { RichtungService } from './wegweiser/richtung.service';
import { mitSchrittreihe } from './wegweiser/richtung';
import { KampagnenwortService } from './shared/kampagnenwort.service';
import { WegmarkeMomentComponent } from './shared/wegmarken-geraet/wegmarke-moment.component';
import { RundgangAngebotComponent } from './rundgang/rundgang-angebot.component';
import { UmfrageZeileComponent } from './shared/umfrage/umfrage-zeile.component';
import { PunkteflugComponent } from './shared/punkteflug/punkteflug.component';

import { ZuletztGenutztService } from './shared/zuletzt-genutzt.service';

/** Tab-Titel der Startseite und aller Seiten ohne eigenen Namen, wie <title> in index.html. */
export const TAB_TITEL_START = 'Gut gesagt – Nie wieder sprachlos';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    MatButtonModule,
    MatIconModule,
    RouterOutlet,
    FooterComponent,
    MobileHeaderComponent,
    FarbschemaSchalterComponent, HimmelComponent,
    RundgangComponent,
    HauptnavigationComponent,
    WegmarkeMomentComponent,
    RundgangAngebotComponent,
    UmfrageZeileComponent,
    PunkteflugComponent,
    ProbeBandComponent,
    RichtungKopfComponent,
],
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css'],
})
export class AppComponent implements OnInit, OnDestroy {
  title = 'Gut gesagt';
  pageTitle: string = 'Gut gesagt';
  readonly seitenTitel = inject(SeitenTitelService).titel;
  showBackButton: boolean = false;
  /** Spalte, in der der Seitenkopf am Desktop steht (RouteConfig.spalte); ohne: am Seitenrahmen. */
  seitenkopfSpalte: RouteConfig['spalte'] = undefined;
  /** Bild vor dem Titel (RouteConfig.motiv). */
  titelMotiv?: string;
  /** Auf dem Start steht der Skip-Link „Zur Suche“ (#644). */
  aufStart = false;
  /** Auf /login* und /einladung* fehlt der Kopfknopf "Anmelden" (#645, siehe ohneAnmeldeKnopf). */
  aufAnmeldeseite = false;
  /** Auf /einladung*: Anonyme sehen dort keine Navigation (siehe ohneNavigation). */
  aufEinladung = false;
  private destroy$ = new Subject<void>();
  isMobile: boolean = false;
  isTablet: boolean = false;

  /**
   * Ohne Konto auf der Einladung: keine Haupt- und keine untere Navigation, kein Pfeil zurück,
   * nur das Logo. Die Seite führt Neue ohne Ablenkung zum Konto (07.12.2026). Angemeldete
   * (Team-Beitritt) behalten alles; solange die Sitzung noch nicht geprüft ist, gilt man als anonym.
   */
  get ohneNavigation(): boolean {
    return this.aufEinladung && !this.userInfo?.isAuthenticated;
  }

  /**
   * Am Desktop steht die Marke „Gut gesagt“ im Kopf. Seiten ohne eigenen Titel (Start,
   * Ergebnis, Admin) tragen denselben Namen: Dort nennt die Ueberschrift ihn nur dem
   * Screenreader, statt ihn sichtbar zu wiederholen.
   */
  get titelNurVorgelesen(): boolean {
    return this.pageTitle === PAGE_TITLES.HOME;
  }

  /** Auf Fund, Satz, Antwort und „Antwort fehlt“ von Mitschreiben steht die Schrittanzeige; der Seitentitel nur für Screenreader. */
  get mitSchritten(): boolean {
    return this.richtung.einfach() && mitSchrittreihe(this.pfad());
  }

  userInfo: UserInfo | null = null;

  protected readonly rundgang = inject(RundgangService);
  /** Pfad der offenen Seite als Signal (für Beitragen und den Seitenkopf mit Richtung). */
  protected readonly pfad = signal('');
  private readonly kampagnenwort = inject(KampagnenwortService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly tabTitel = inject(Title);
  private readonly zuletztGenutzt = inject(ZuletztGenutztService);
  private readonly richtung = inject(RichtungService);

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private authService: AuthService,
    private navigationService: NavigationService,
    private logger: LoggingService,
    private breakpointObserver: BreakpointObserver,
    private routeConfigService: RouteConfigService,
    private rueckmeldung: RueckmeldungService,
    private art9Einwilligung: Art9EinwilligungService,
    private profilbild: ProfilbildService) {
    // Der Titel kann mit dem Inhalt nachkommen (Hintergrundinfo statt Antwort)
    effect(() => this.tabTitelSetzen());
    this.logger.debug('AppComponent created');
    // Nach der Anmeldung aus der Hilfe dorthin zurück; dort startet dann Selbst beitragen
    hilfeNachAnmeldung(this.destroyRef);
    // Nach der Anmeldung zum Abstimmen: ein Satz, dass es jetzt geht
    hinweisNachAnmeldung(this.destroyRef);
    // Probiermodus: mit Proben im Tab nach dem Anmelden (und den Einwilligungen) zur Übernahme
    probeNachAnmeldung(this.destroyRef);
    // Angemeldet mit offener Team-Einladung: auf die Frage „Ins Team?“, einmal je Seitenaufruf
    inject(OffeneEinladungenService).starten(this.destroyRef);
    // Wegweiser: Mitschreiben aus eigenen Beiträgen oder Fundstücken an, auf jeder Seite (nur Anzeige)
    richtungAusBestand(this.destroyRef);
    // Wegweiser: „Meine“ auch ohne Mitschreiben, sobald es dort etwas zu löschen oder aufzuheben gibt
    meineAusBestand(this.destroyRef);
  }

  ngOnInit() {
    // Set up responsive breakpoint detection
    this.breakpointObserver.observe([
      '(max-width: 599px)',
      '(min-width: 600px) and (max-width: 959px)'
    ]).pipe(takeUntil(this.destroy$))
      .subscribe(result => {
        this.isMobile = result.breakpoints['(max-width: 599px)'];
        this.isTablet = result.breakpoints['(min-width: 600px) and (max-width: 959px)'];
        this.logger.debug(`Device type - Mobile: ${this.isMobile}, Tablet: ${this.isTablet}`);
      });

    // Subscribe to route changes to update page title
    this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd),
        takeUntil(this.destroy$)
      )
      .subscribe((event: NavigationEnd) => {
        this.updatePageTitle(event.urlAfterRedirects);
      });

    // Set initial page title
    this.updatePageTitle(this.router.url);

    // Set initial anonymous avatar while checking auth status
    this.profilbild.setzePerson(null);

    // Subscribe to user info changes
    this.authService.userInfo$
      .pipe(takeUntil(this.destroy$))
      .subscribe((userInfo) => {
        this.userInfo = userInfo;
        this.profilbild.setzePerson(userInfo);
      });

    // Willkommen beim ersten Besuch, Mitmachen nach der ersten Anmeldung (#389)
    this.rundgang.beobachten(this.destroyRef);

    // Ankunft mit Kampagnenwort (?k=) melden, einmal je geöffneter Seite (Schalter k_ankuenfte)
    this.kampagnenwort.ankunftMelden();
    // Danach ?k= aus der Adresse nehmen: kein Wort im Rückkehrziel einer Anmeldung, kein zweites Zählen
    this.kampagnenwort.ausAdresseNehmen(this.destroyRef);

    // Nutzung der eigenen Beitraege seit dem letzten Besuch holen; die Startseite zeigt sie (#349)
    this.rueckmeldung.starten();

    // Nach dem Anmelden ohne Art.-9-Einwilligung auf /einwilligung (#489)
    this.art9Einwilligung.starten();

    // „Zuletzt von dir genutzt“: Einträge über 14 Tage verwerfen, auch ohne die Liste zu öffnen
    this.zuletztGenutzt.aufraeumen(this.destroyRef);

    // Try to fetch initial user info but don't redirect on failure
    this.authService.fetchUserInfo()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (userInfo) => {
          this.userInfo = userInfo;
          this.profilbild.setzePerson(userInfo);

          // Besucher bekommen hier 200 mit isAuthenticated = false (keine 401, sitzung.ts).
          // Das Rueckkehrziel gehoert zur Anmeldung und bleibt fuer sie liegen.
          if (!userInfo.isAuthenticated) {
            return;
          }

          // Check if we have a stored return URL from login (including Keycloak)
          const returnUrl = rueckkehrzielLesen();
          if (returnUrl) {
            rueckkehrzielLoeschen();
            // Navigate to the stored URL
            this.router.navigateByUrl(returnUrl);
          }
        },
        error: () => {
          // Set as anonymous user but don't redirect
          this.authService.setUserInfo({
            isAuthenticated: false,
            userId: null,
            userName: null,
            claims: null
          });
          this.profilbild.setzePerson(null);
        },
      });
  }

  /**
   * Der Pfeil im Desktop-Kopf. Frueher fuehrte er fest auf /search; jetzt eine
   * Ebene hoeher, nach dem Elternziel der Route - dieselbe Methode, die auch der
   * mobile Kopf ruft.
   */
  zurueck(): void {
    this.navigationService.goBack();
  }

  /**
   * Der Haus-Knopf im Desktop-Kopf - wie der Pfeil ueber den NavigationService,
   * damit eine Seite vorher zu Ende bringen kann, was sie angemeldet hat.
   */
  zurStartseite(): void {
    this.navigationService.navigateHome();
  }

  /** Skip-Link: Fokus ins Suchfeld, ohne die Adresse um #suche zu ergaenzen. */
  zurSuche(event: Event): void {
    event.preventDefault();
    document.getElementById('suche')?.focus();
  }

  private updatePageTitle(url: string): void {
    this.aufStart = url.split(/[?#]/)[0] === '/search';
    this.pfad.set(url.split(/[?#]/)[0]);
    const config = this.routeConfigService.getRouteConfig(url);
    this.pageTitle = config.pageTitle;
    this.titelMotiv = config.motiv;
    // Nur der Seitenname (WCAG 2.4.2): Such- oder Beitragstexte stünden sonst im Verlauf des Browsers
    this.tabTitelSetzen();
    this.showBackButton = config.showBackButton;
    this.seitenkopfSpalte = config.spalte;
    this.aufAnmeldeseite = ohneAnmeldeKnopf(url);
    this.aufEinladung = aufEinladung(url);
    this.logger.debug(`Updated page title to: ${this.pageTitle}, showBackButton: ${this.showBackButton}`);
  }

  private tabTitelSetzen(): void {
    const titel = this.seitenTitel() ?? this.pageTitle;
    this.tabTitel.setTitle(titel === PAGE_TITLES.HOME ? TAB_TITEL_START : `${titel} – ${PAGE_TITLES.HOME}`);
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
