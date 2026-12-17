import { Component, Input, Output, EventEmitter, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, NavigationEnd } from '@angular/router';
import { NavigationService } from '../../../services/navigation.service';
import { RouteConfigService } from '../../services/route-config.service';
import { UserInfo } from '../../../auth/auth.service';
import { NEU_HINWEIS } from '../../../rundgang/rundgang-daten';
import { aufEinladung, ohneAnmeldeKnopf, ROUTES } from '../../constants/app.constants';
import { KontoMenueComponent } from '../konto-menue/konto-menue.component';
import { Subject } from 'rxjs';
import { takeUntil, filter } from 'rxjs/operators';

@Component({
  selector: 'app-mobile-header',
  standalone: true,
  imports: [
    CommonModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    KontoMenueComponent
  ],
  templateUrl: './mobile-header.component.html',
  styleUrls: ['./mobile-header.component.css']
})
export class MobileHeaderComponent implements OnInit, OnDestroy {
  @Input() userInfo: UserInfo | null = null;
  @Input() selectedProfilePictureUrl: string = '';
  /**
   * Neu-Punkt an „Beitragen“, bis die Seite zum ersten Mal offen war. Am Handy nur der Punkt: Der
   * Text, der hier einmal von selbst aufging (#947), verdeckte Überschriften (15.12.2026).
   */
  @Input() beitragenNeu = false;
  /** Wegweiser (Schalter start_einfach): (+) nur mit der Richtung Mitschreiben; ohne Schalter immer. */
  @Input() beitragenZeigen = true;
  readonly neuHinweis = NEU_HINWEIS;
  @Output() login = new EventEmitter<void>();
  @Output() contribute = new EventEmitter<void>();

  pageTitle: string = 'Gut gesagt';
  showBackButton: boolean = false;
  showContributeButton: boolean = false;
  currentRoute: string = '';
  private destroy$ = new Subject<void>();

  /** Ab dieser Laenge passt der Titel in 28 px nicht neben drei runde Knoepfe. */
  static readonly LANGER_TITEL = 12;

  /**
   * Auf Seiten ohne eigene h1 steht der Titel als h1 (Befund L1). Nach dem Pfad, nicht nach dem
   * Titel: „Gut gesagt“ ist auch der Titel unbekannter Seiten, die ihre h1 selbst mitbringen.
   */
  get titelAlsH1(): boolean {
    const pfad = this.currentRoute.split(/[?#]/)[0];
    return (
      [ROUTES.HOME, ROUTES.SEARCH, ROUTES.RESULT, ROUTES.ANREGUNGEN].includes(pfad) ||
      pfad.startsWith(`${ROUTES.BEITRAG}/`)
    );
  }

  get titelLang(): boolean {
    return this.pageTitle.length > MobileHeaderComponent.LANGER_TITEL;
  }

  constructor(
    private router: Router,
    private navigationService: NavigationService,
    private routeConfigService: RouteConfigService
  ) {}

  ngOnInit(): void {
    // Subscribe to route changes
    this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd),
        takeUntil(this.destroy$)
      )
      .subscribe((event: NavigationEnd) => {
        this.updateHeaderForRoute(event.urlAfterRedirects);
      });

    // Set initial state
    this.updateHeaderForRoute(this.router.url);
  }

  private updateHeaderForRoute(url: string): void {
    this.currentRoute = url;

    // Get configuration from route config service
    const config = this.routeConfigService.getRouteConfig(url);

    // Apply configuration
    this.pageTitle = config.mobilePageTitle ?? config.pageTitle;
    this.showBackButton = config.showBackButton;
    this.showContributeButton = config.showContributeButton;
  }

  /** Auf /login* und /einladung* steht kein Anmelden-Knopf im Kopf (#644, siehe ohneAnmeldeKnopf). */
  get aufAnmeldung(): boolean {
    return ohneAnmeldeKnopf(this.currentRoute);
  }

  /** Anonym auf /einladung* kein Pfeil zurück, links nur das Logo (07.12.2026); Angemeldete wie bisher. */
  get pfeilZeigen(): boolean {
    return this.showBackButton && !(aufEinladung(this.currentRoute) && !this.userInfo?.isAuthenticated);
  }

  goBack(): void {
    // Ziel kommt aus data.parent der aktiven Route (siehe NavigationService)
    this.navigationService.goBack();
  }

  /** Logo: zur Startseite ueber den NavigationService, damit offene Saetze gespeichert werden (#620). */
  startseite(event: Event): void {
    event.preventDefault();
    void this.navigationService.navigateHome();
  }

  /** "+" gibt es nur angemeldet (#644). */
  onContributeClick(): void {
    this.contribute.emit();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
