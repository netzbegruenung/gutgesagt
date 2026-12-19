import { ApplicationConfig, provideZoneChangeDetection, ErrorHandler, provideAppInitializer, inject } from '@angular/core';
import { RouteReuseStrategy, provideRouter, withInMemoryScrolling, withNavigationErrorHandler, withViewTransitions } from '@angular/router';
import { provideAnimations } from '@angular/platform-browser/animations';
import { routes } from './app.routes';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { AuthInterceptor } from './auth/auth.interceptor';
import { cacheInterceptor } from './auth/cache.interceptor';
import { GlobalErrorHandler } from './services/error-handler.service';
import { alteSitzungskennungEntfernen } from './services/alte-sitzungskennung';
import { alterWegVermerkEntfernen } from './start-einfach/weg-merker';
import { NeueVersionService } from './shared/neue-version';
import { ViewportScroller } from '@angular/common';
import { sprungAbstand } from './shared/sprung-abstand';
import { uebergangErstellt } from './netz/uebergang';
import { RundgangAusgang } from './rundgang/rundgang-ausgang';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withInMemoryScrolling({
      scrollPositionRestoration: 'top',
      anchorScrolling: 'enabled'
    }),
    // Nach einem Deploy fehlen die alten Chunks: hart auf das Ziel, das holt die neue Version.
    withNavigationErrorHandler((fehler) => inject(NeueVersionService).beiNavigationsfehler(fehler)),
    // Karte ↔ Beitragsseite gleitet (Variante A, Schalter detail_netz); jeder andere Wechsel
    // wird sofort uebersprungen (netz/uebergang.ts), die Regeln stehen in styles.css.
    withViewTransitions({ skipInitialTransition: true, onViewTransitionCreated: uebergangErstellt })),
    // „Im Rundgang zeigen“ stellt die Seite ab, damit kein angefangener Text verloren geht
    { provide: RouteReuseStrategy, useExisting: RundgangAusgang },
    provideAnimations(),
    provideHttpClient(withInterceptors([AuthInterceptor, cacheInterceptor])),
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    // Keine Sitzungskennung im Browser (#446): was fruehere Versionen ablegten, kommt weg.
    provideAppInitializer(() => alteSitzungskennungEntfernen()),
    // Der Wegweiser bleibt immer da (19.12.2026): Wer ihn mit dem früheren „×“ schloss, bekommt ihn wieder.
    provideAppInitializer(() => alterWegVermerkEntfernen()),
    // Der Merker eines automatischen Neuladens (Schleifensperre) faellt nach zehn Minuten.
    provideAppInitializer(() => inject(NeueVersionService).aufraeumen()),
    // Anker-Sprünge halten Abstand zum klebenden Kopf am Handy, wie scroll-padding-top (shared/sprung-abstand.ts)
    provideAppInitializer(() => inject(ViewportScroller).setOffset(() => sprungAbstand()))
  ]
};
