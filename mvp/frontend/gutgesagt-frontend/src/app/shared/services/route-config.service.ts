import { ABLEGEN_VORSCHAU, seitenVorschau, vorschauZiel } from '../../mit-konto/vorschau-schritte';
import { Injectable } from '@angular/core';
import { CONTENT_ICONS, MEINE_REITER_TITEL, PAGE_TITLES, ROUTES } from '../constants/app.constants';
import { FORMULAR_PFAD, GESPEICHERT_SEGMENT } from '../formular-adresse';
import { typLabel } from '../content-type-registry';
import { THEMEN_NAMEN } from '../../thema/themen-namen';

export interface RouteConfig {
  pageTitle: string;
  /** Kuerzerer Titel fuer den mobilen Kopf, wo neben Pfeil und Knoepfen wenig Platz ist. */
  mobilePageTitle?: string;
  showBackButton: boolean;
  showContributeButton: boolean;
  /**
   * Steht der Inhalt der Seite in einer mittigen Spalte (.inhalt-spalte, styles.css), steht
   * der Seitenkopf am Desktop (Zurueck und Titel) in derselben Spalte und fluchtet mit ihr.
   * Ohne Angabe beginnt er am Seitenrahmen.
   */
  spalte?: 'lesen' | 'formular' | 'schmal';
  /** Bild vor dem Titel (Themenseite), rein dekorativ. */
  motiv?: string;
}

@Injectable({
  providedIn: 'root'
})
export class RouteConfigService {

  getRouteConfig(url: string): RouteConfig {
    // Pfad und Query; ein Fragment (etwa /search#suchen) gehoert nicht zur Seite
    const urlParts = url.split('#')[0].split('?');
    const route = urlParts[0];
    const queryParams = new URLSearchParams(urlParts[1] || '');

    // Default configuration
    const defaultConfig: RouteConfig = {
      pageTitle: PAGE_TITLES.HOME,
      showBackButton: true,
      showContributeButton: true
    };

    // Route-specific configurations
    switch (route) {
      case ROUTES.HOME:
      case ROUTES.SEARCH:
        return {
          pageTitle: PAGE_TITLES.HOME,
          showBackButton: false,
          showContributeButton: true
        };

      case ROUTES.RESULT:
        return {
          pageTitle: PAGE_TITLES.SEARCH_RESULTS,
          showBackButton: true,
          showContributeButton: true
        };

      case ROUTES.CONTRIBUTE:
        return this.getContributeConfig(queryParams);

      // Die Formulare sind eigene Seiten; der Pfeil fuehrt ueber data.parent
      // auf die Beitragen-Seite oder zurueck zum Einwurf.
      case FORMULAR_PFAD.commentary:
        return this.getFormularConfig(PAGE_TITLES.COMMENTARY_FORM, typLabel('commentary'));
      case FORMULAR_PFAD.generictext:
        return this.getFormularConfig(PAGE_TITLES.GENERIC_TEXT_FORM, typLabel('generic_text'));
      case FORMULAR_PFAD.image:
        return this.getFormularConfig(PAGE_TITLES.IMAGE_FORM, typLabel('image'));
      case FORMULAR_PFAD.post:
        return this.getFormularConfig(PAGE_TITLES.POST_FORM, typLabel('post'));

      case ROUTES.MEINE_BEITRAEGE:
        return {
          // Der gewählte Reiter steht in der Adresse (?tab=, meine-beitraege.component.ts)
          pageTitle: MEINE_REITER_TITEL[queryParams.get('tab') as keyof typeof MEINE_REITER_TITEL] ?? PAGE_TITLES.MITSCHREIBEN,
          showBackButton: true,
          showContributeButton: true
        };

      case '/mitschreiben/fund':
        return { pageTitle: PAGE_TITLES.MITSCHREIBEN, showBackButton: true, showContributeButton: false };

      case ROUTES.FORTSCHRITT:
        return {
          pageTitle: PAGE_TITLES.FORTSCHRITT,
          showBackButton: true,
          showContributeButton: true
        };

      case ROUTES.RAW_INPUT:
        return {
          pageTitle: PAGE_TITLES.RAW_INPUT,
          showBackButton: true,
          showContributeButton: false,
          // Schmale Seite: Titel in der Spalte (20.12.2026)
          spalte: 'schmal'
        };

      case ROUTES.RAW_INPUT_LIST:
        return {
          pageTitle: PAGE_TITLES.MITSCHREIBEN,
          showBackButton: true,
          showContributeButton: true
        };

      case ROUTES.HIER_FEHLT_EINE_ANTWORT:
        return {
          // „Antwort fehlt“ gehört zu Mitschreiben (Maintainer 22.12.2026)
          pageTitle: PAGE_TITLES.MITSCHREIBEN,
          showBackButton: true,
          showContributeButton: true
        };

      case ROUTES.GARTEN:
        return {
          pageTitle: PAGE_TITLES.GARTEN,
          showBackButton: true,
          showContributeButton: true,
          // Schmale Seite: Titel in der Spalte (20.12.2026)
          spalte: 'schmal'
        };

      case ROUTES.SORTIERRUNDE:
        return {
          pageTitle: PAGE_TITLES.SORTIERRUNDE,
          showBackButton: true,
          showContributeButton: false
        };

      // Probiermodus (Schalter probiermodus), ohne Konto; „Meine Probe“ mit eigenem Titel
      case ROUTES.PROBIEREN:
      case `${ROUTES.PROBIEREN}/kommentar`:
      case `${ROUTES.PROBIEREN}/einwerfen`:
      case `${ROUTES.PROBIEREN}/fangkorb`:
      case `${ROUTES.PROBIEREN}/abstimmen`:
      case `${ROUTES.PROBIEREN}/haeppchen`:
      case `${ROUTES.PROBIEREN}/uebernehmen`:
        return {
          pageTitle: PAGE_TITLES.PROBIEREN,
          showBackButton: true,
          showContributeButton: false,
          // Schmale Seite: Titel in der Spalte (20.12.2026)
          spalte: 'schmal'
        };

      case `${ROUTES.PROBIEREN}/meine`:
        return {
          pageTitle: PAGE_TITLES.MEINE_PROBE,
          showBackButton: true,
          showContributeButton: false,
          // Schmale Seite: Titel in der Spalte (20.12.2026)
          spalte: 'schmal'
        };

      // Perlen der Navigation (v1.9.0)
      case ROUTES.MITSCHREIBEN:
        return {
          pageTitle: PAGE_TITLES.MITSCHREIBEN,
          showBackButton: false,
          showContributeButton: false
        };

      case ROUTES.UEBEN:
        return {
          pageTitle: PAGE_TITLES.UEBEN,
          showBackButton: true,
          showContributeButton: false
        };

      // Übungen einreichen und freigeben (Schalter uebung_einreichen)
      case '/ueben/einreichen':
        return { pageTitle: 'Übung einreichen', showBackButton: true, showContributeButton: false };

      case '/redaktion':
        return { pageTitle: 'Redaktion', showBackButton: true, showContributeButton: false };

      // Kontern-Häppchen der Woche (Schalter haeppchen), ohne Konto; am Desktop Titel und
      // Übung in einer Lesespalte („noch nicht so ganz balanced“, 09.12.2026)
      case ROUTES.HAEPPCHEN:
        return {
          pageTitle: PAGE_TITLES.HAEPPCHEN,
          showBackButton: true,
          showContributeButton: false,
          spalte: 'lesen'
        };

      // Konter-Probe (#786), ohne Konto spielbar
      case ROUTES.KONTER_PROBE:
        return {
          pageTitle: PAGE_TITLES.KONTER_PROBE,
          showBackButton: true,
          showContributeButton: false
        };

      case ROUTES.SHARE_TARGET:
        return {
          pageTitle: PAGE_TITLES.SHARE_TARGET,
          showBackButton: true,
          showContributeButton: false
        };

      // Auswahl und Direktanmeldung heissen beide "Anmelden" (#645, vorher "Gut gesagt – Login")
      case ROUTES.LOGIN:
      case '/login-selector':
      case '/login/managed':
        return {
          pageTitle: PAGE_TITLES.LOGIN,
          showBackButton: true,
          showContributeButton: false,
          // Schmale Seite: Titel in der Spalte (20.12.2026)
          spalte: 'schmal'
        };

      // Vorschau fuer Besucher: die Seite hinter der Anmeldung (mit ihrem Titel), Selbst beitragen Bild fuer Bild oder So moderieren wir
      case '/mit-konto':
        return {
          pageTitle:
            queryParams.get('ansicht') === 'rundgang'
              ? PAGE_TITLES.MIT_KONTO_RUNDGANG
              : queryParams.get('ansicht') === 'moderation'
                ? PAGE_TITLES.MIT_KONTO_MODERATION
                : seitenVorschau(vorschauZiel(queryParams.get('ziel'))) === ABLEGEN_VORSCHAU
                  ? PAGE_TITLES.RAW_INPUT
                  : PAGE_TITLES.MITSCHREIBEN,
          showBackButton: true,
          showContributeButton: false
        };

      case ROUTES.ANREGUNGEN:
        return { ...defaultConfig, pageTitle: PAGE_TITLES.ANREGUNGEN };

      // Feste Seiten mit eigenem Namen statt "Gut gesagt" (#512)
      case '/impressum':
        return { ...defaultConfig, pageTitle: PAGE_TITLES.IMPRESSUM };
      case '/datenschutz':
        return { ...defaultConfig, pageTitle: PAGE_TITLES.DATENSCHUTZ };
      case '/nutzungsbedingungen':
        return { ...defaultConfig, pageTitle: PAGE_TITLES.NUTZUNGSBEDINGUNGEN };
      // Fragt die App (erstes Anmelden, Hinweis beim Beitragen), steht ein Rueckweg in
      // der Adresse: dann "Einwilligung"; aus dem Profilmenue "Datenschutz-Einstellungen".
      case '/einwilligung':
        return {
          ...defaultConfig,
          pageTitle: queryParams.has('returnUrl') ? PAGE_TITLES.EINWILLIGUNG_FRAGE : PAGE_TITLES.EINWILLIGUNG,
        };
      case '/about':
        return { ...defaultConfig, pageTitle: PAGE_TITLES.UEBER };
      case '/einladung':
      case '/einladung/anmelden':
        return { ...defaultConfig, pageTitle: PAGE_TITLES.EINLADUNG };
      case ROUTES.WILLKOMMEN:
        return { ...defaultConfig, pageTitle: PAGE_TITLES.WILLKOMMEN };

      default:
        return this.getDynamicRouteConfig(route, queryParams, defaultConfig);
    }
  }

  // Mobil nur der Typname: "Kommentar verfassen" passt bei 360 px nicht neben
  // Pfeil und Profilbild. "Meine Beitraege" steht in der unteren Leiste, auf der
  // Beitragen-Seite und auf der Ergebnisseite; einen eigenen Knopf im Kopf gibt es nicht.
  private getFormularConfig(pageTitle: string, mobilePageTitle: string): RouteConfig {
    return {
      pageTitle,
      mobilePageTitle,
      showBackButton: true,
      showContributeButton: false
    };
  }

  private getContributeConfig(queryParams: URLSearchParams): RouteConfig {
    // Die Uebersicht; die Formulare haben eigene Titel (getFormularConfig).
    return {
      pageTitle: PAGE_TITLES.CONTRIBUTE,
      showBackButton: true,
      showContributeButton: false
    };
  }

  private getDynamicRouteConfig(
    route: string,
    queryParams: URLSearchParams,
    defaultConfig: RouteConfig
  ): RouteConfig {
    // /varianten/:id (#356): die Varianten eines Beitrags
    if (route.startsWith(`${ROUTES.VARIANTEN}/`)) {
      return { ...defaultConfig, pageTitle: PAGE_TITLES.VARIANTEN };
    }

    // Ergebnisseite nach dem Speichern: <Formularpfad>/gespeichert/<id>
    if (
      route.startsWith(`${FORMULAR_PFAD.commentary}/${GESPEICHERT_SEGMENT}/`) ||
      route.startsWith(`${FORMULAR_PFAD.generictext}/${GESPEICHERT_SEGMENT}/`) ||
      route.startsWith(`${FORMULAR_PFAD.image}/${GESPEICHERT_SEGMENT}/`) ||
      route.startsWith(`${FORMULAR_PFAD.post}/${GESPEICHERT_SEGMENT}/`)
    ) {
      return this.getFormularConfig(PAGE_TITLES.GESPEICHERT, PAGE_TITLES.GESPEICHERT);
    }

    // /destillieren und /destillieren/:id
    // Der Pfeil steht im Kopf wie ueberall und fuehrt in den Fangkorb (data.parent).
    // Dass vorher der Satz gespeichert wird, meldet die Ansicht ueber
    // NavigationService.registerBeforeBack an. Aus der Typwahl zurueck zum Satz
    // fuehrt der Knopf im Ablauf, nicht der Pfeil - der Schritt ist kein
    // Unter-Screen.
    //
    // Im Schritt Typwahl heisst die Seite "Ausformulieren": Destilliert ist da
    // schon, hier entsteht der Beitrag. Der Schritt steht in der Adresse
    // (?schritt=typwahl), damit der Titel ihm folgen kann.
    if (route === ROUTES.DESTILLIEREN || route.startsWith(`${ROUTES.DESTILLIEREN}/`)) {
      return {
        pageTitle:
          queryParams.get('schritt') === 'typwahl'
            ? PAGE_TITLES.AUSFORMULIEREN
            : PAGE_TITLES.DESTILLIEREN,
        showBackButton: true,
        showContributeButton: false
      };
    }

    // Die Aussageseite (Schalter detail_netz): /aussage/:id
    if (route.startsWith(`${ROUTES.AUSSAGE}/`)) {
      return { ...defaultConfig, pageTitle: PAGE_TITLES.AUSSAGE };
    }
    // Die Themenseite: /thema/:schluessel
    if (route.startsWith(`${ROUTES.THEMA}/`)) {
      const thema = THEMEN_NAMEN[route.slice(ROUTES.THEMA.length + 1)];
      return {
        ...defaultConfig,
        pageTitle: thema?.name ?? PAGE_TITLES.THEMA,
        motiv: thema?.motiv,
        showContributeButton: false,
        spalte: 'lesen',
      };
    }
    // Die eigene Adresse eines Beitrags (#300): /beitrag/:id
    if (route.startsWith(`${ROUTES.BEITRAG}/`)) {
      // Hintergrundinfos und Bilder heissen „Beitrag“, das weiss erst die Seite (SeitenTitelService)
      return { ...defaultConfig, pageTitle: PAGE_TITLES.ANTWORT };
    }

    if (route === '/admin' || route.startsWith('/admin/')) {
      return { ...defaultConfig, pageTitle: PAGE_TITLES.ADMIN };
    }

    if (route.startsWith('/commentary/')) {
      return {
        ...defaultConfig,
        pageTitle: PAGE_TITLES.COMMENTARY
      };
    } else if (route.startsWith('/generictext/')) {
      return {
        ...defaultConfig,
        pageTitle: PAGE_TITLES.GENERIC_TEXT
      };
    }

    return defaultConfig;
  }
}
