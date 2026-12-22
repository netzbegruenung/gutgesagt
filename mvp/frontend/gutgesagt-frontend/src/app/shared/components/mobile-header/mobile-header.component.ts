import { SeitenTitelService } from '../../services/seiten-titel.service';
import { Component, Input, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, NavigationEnd } from '@angular/router';
import { NavigationService } from '../../../services/navigation.service';
import { RouteConfigService } from '../../services/route-config.service';
import { UserInfo } from '../../../auth/auth.service';
import { aufEinladung, ROUTES } from '../../constants/app.constants';
import { FarbschemaSchalterComponent } from '../farbschema-schalter/farbschema-schalter.component';
import { Subject } from 'rxjs';
import { takeUntil, filter } from 'rxjs/operators';

@Component({
  selector: 'app-mobile-header',
  standalone: true,
  imports: [
    CommonModule,
    MatButtonModule,
    MatIconModule,
    FarbschemaSchalterComponent
  ],
  templateUrl: './mobile-header.component.html',
  styleUrls: ['./mobile-header.component.css']
})
export class MobileHeaderComponent implements OnInit, OnDestroy {
  @Input() userInfo: UserInfo | null = null;

  pageTitle: string = 'Gut gesagt';
  readonly seitenTitel = inject(SeitenTitelService).titel;
  showBackButton: boolean = false;
  /** Bild vor dem Titel (RouteConfig.motiv). */
  titelMotiv?: string;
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
      pfad.startsWith(`${ROUTES.BEITRAG}/`) ||
      pfad.startsWith(`${ROUTES.THEMA}/`)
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
    this.titelMotiv = config.motiv;
    this.showBackButton = config.showBackButton;
  }

  /** Anonym auf /einladung* kein Pfeil zurück, links nur das Logo (07.12.2026); Angemeldete wie bisher. */
  get pfeilZeigen(): boolean {
    return this.showBackButton && this.schalterZeigen;
  }

  /** Anonym auf /einladung* bleibt es beim Logo, wie im Kopf am Desktop (ohneNavigation). */
  get schalterZeigen(): boolean {
    return !(aufEinladung(this.currentRoute) && !this.userInfo?.isAuthenticated);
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

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
