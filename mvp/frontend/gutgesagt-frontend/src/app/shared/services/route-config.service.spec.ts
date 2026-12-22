import { PAGE_TITLES } from '../constants/app.constants';
import { TestBed } from '@angular/core/testing';

import { RouteConfigService } from './route-config.service';

describe('RouteConfigService', () => {
  let service: RouteConfigService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(RouteConfigService);
  });

  it('nennt Anmeldeauswahl und Direktanmeldung "Anmelden" (#645)', () => {
    expect(service.getRouteConfig('/login').pageTitle).toBe('Anmelden');
    expect(service.getRouteConfig('/login/managed').pageTitle).toBe('Anmelden');
    expect(service.getRouteConfig('/login/managed?returnUrl=%2Fcontribute').pageTitle).toBe('Anmelden');
  });

  it('nennt die Destillier-Ansicht im Schritt Typwahl "Ausformulieren"', () => {
    expect(service.getRouteConfig('/destillieren/id-1').pageTitle).toBe('In einem Satz sagen');
    expect(service.getRouteConfig('/destillieren/id-1?schritt=typwahl').pageTitle).toBe(
      'Antwort schreiben',
    );
  });

  it('zeigt den Pfeil in der Kopfleiste dort in beiden Schritten', () => {
    // Seit dem Navigations-Umbau hat die Ansicht keinen eigenen Pfeil mehr: Der im
    // Kopf fuehrt in den Fangkorb (data.parent) und laesst die Ansicht vorher ihren
    // Satz speichern. Aus der Typwahl zum Satz fuehrt der Knopf im Ablauf.
    expect(service.getRouteConfig('/destillieren/id-1').showBackButton).toBeTrue();
    expect(service.getRouteConfig('/destillieren/id-1?schritt=typwahl').showBackButton).toBeTrue();
  });

  it('benennt die Formularseiten nach ihrem Typ, auch mit Parametern', () => {
    expect(service.getRouteConfig('/workflow/add-commentary').pageTitle).toBe('Antwort verfassen');
    expect(service.getRouteConfig('/workflow/add-commentary?aussage=a-1').pageTitle).toBe('Antwort verfassen');
    expect(service.getRouteConfig('/workflow/add-generictext?einwurf=e-1').pageTitle).toBe('Hintergrundinfo verfassen');
    expect(service.getRouteConfig('/workflow/add-image').pageTitle).toBe('Bild hinzufügen');
    expect(service.getRouteConfig('/workflow/add-post').pageTitle).toBe('Post verfassen');
  });

  it('nennt die Formularseiten mobil nur nach dem Typ', () => {
    expect(service.getRouteConfig('/workflow/add-commentary?aussage=a-1').mobilePageTitle).toBe('Antwort');
    expect(service.getRouteConfig('/workflow/add-generictext').mobilePageTitle).toBe('Hintergrundinfo');
    expect(service.getRouteConfig('/workflow/add-image').mobilePageTitle).toBe('Bild');
    expect(service.getRouteConfig('/workflow/add-post').mobilePageTitle).toBe('Post');
    expect(service.getRouteConfig('/fangkorb').mobilePageTitle).toBeUndefined();
  });

  it('zeigt auf den Formularseiten und /contribute nur den Pfeil, kein Beitragen', () => {
    for (const pfad of ['/workflow/add-commentary', '/workflow/add-generictext', '/workflow/add-image', '/contribute', '/workflow/add-commentary/gespeichert/k-1']) {
      const config = service.getRouteConfig(pfad);
      expect(config.showBackButton).withContext(pfad).toBeTrue();
      expect(config.showContributeButton).withContext(pfad).toBeFalse();
    }
  });

  // Design-Audit C6 (#512): Dort stand "Gut gesagt" statt des Seitennamens.
  it('nennt Rechtstexte, Ueber, Einladung und Admin beim Namen', () => {
    const titel: Record<string, string> = {
      '/impressum': 'Impressum',
      '/datenschutz': 'Datenschutz',
      '/nutzungsbedingungen': 'Nutzungsbedingungen',
      '/einwilligung': 'Datenschutz-Einstellungen',
      '/about': 'Über Gut gesagt',
      '/einladung?code=abc': 'Einladung',
      '/willkommen': 'Willkommen',
      '/admin/dashboard': 'Admin',
      '/admin/moderation': 'Admin',
    };
    for (const [pfad, erwartet] of Object.entries(titel)) {
      expect(service.getRouteConfig(pfad).pageTitle).withContext(pfad).toBe(erwartet);
    }
  });

  // „Erste Antwort suchen“ führt auf /search#suchen: Das Fragment ändert die Seite nicht
  it('behandelt die Startseite mit Fragment wie die Startseite, ohne Pfeil', () => {
    for (const pfad of ['/search#suchen', '/search?x=1#suchen', '/search#recent-content']) {
      const config = service.getRouteConfig(pfad);
      expect(config.pageTitle).withContext(pfad).toBe(service.getRouteConfig('/search').pageTitle);
      expect(config.showBackButton).withContext(pfad).toBeFalse();
    }
  });

  // UX-Review B18: Fragt die App nach der Einwilligung (mit Rueckweg), heisst die Seite so
  it('nennt /einwilligung mit Rueckweg "Einwilligung", aus dem Profilmenue "Datenschutz-Einstellungen"', () => {
    expect(service.getRouteConfig('/einwilligung?returnUrl=%2Feinwerfen').pageTitle).toBe('Einwilligung');
    expect(service.getRouteConfig('/einwilligung').pageTitle).toBe('Datenschutz-Einstellungen');
  });

  it('trägt ohne Konto den Titel der Seite hinter der Anmeldung', () => {
    expect(service.getRouteConfig('/mit-konto?ziel=%2Feinwerfen').pageTitle).toBe(PAGE_TITLES.RAW_INPUT);
    expect(service.getRouteConfig('/mit-konto?ziel=%2Ffangkorb').pageTitle).toBe(PAGE_TITLES.MITSCHREIBEN);
  });

  it('nennt die eigene Adresse eines Beitrags "Antwort", mit Pfeil (#300)', () => {
    const config = service.getRouteConfig('/beitrag/b-1');
    expect(config.pageTitle).toBe('Antwort');
    expect(config.showBackButton).toBeTrue();
  });

  it('nennt die Ergebnisseite nach dem Speichern "Gespeichert"', () => {
    expect(service.getRouteConfig('/workflow/add-generictext/gespeichert/h-1').pageTitle).toBe('Gespeichert');
    expect(service.getRouteConfig('/workflow/add-post/gespeichert/p-1').pageTitle).toBe('Gespeichert');
    expect(service.getRouteConfig('/workflow/add-image/gespeichert/b-1').pageTitle).toBe('Gespeichert');
    const config = service.getRouteConfig('/workflow/add-commentary/gespeichert/k-1');
    expect(config.pageTitle).toBe('Gespeichert');
    expect(config.mobilePageTitle).toBe('Gespeichert');
    expect(config.showBackButton).toBeTrue();
  });

  // Sebastian 01.12.: Reiter kurz beschriftet, der Kopf nennt den vollen Namen
  it('nennt „Meine Antworten“ nach dem gewählten Reiter', () => {
    expect(service.getRouteConfig('/contributions').pageTitle).toBe('Mitschreiben');
    expect(service.getRouteConfig('/contributions?tab=einwuerfe').pageTitle).toBe('Meine Fundstücke');
    expect(service.getRouteConfig('/contributions?tab=aussagen').pageTitle).toBe('Meine Aussagen');
    expect(service.getRouteConfig('/contributions?tab=gemerkt').pageTitle).toBe('Gemerkt');
    expect(service.getRouteConfig('/contributions?tab=unbekannt').pageTitle).toBe('Mitschreiben');
  });

  it('nennt alle drei Schritte des Mitschreibens „Mitschreiben“ (Schrittreihe zeigt den Ort)', () => {
    for (const pfad of ['/mitschreiben/fund', '/fangkorb', '/contributions']) {
      expect(service.getRouteConfig(pfad).pageTitle).withContext(pfad).toBe('Mitschreiben');
    }
  });

  it('nennt die Seite „Fortschritt“ beim Namen, mit Pfeil', () => {
    const config = service.getRouteConfig('/fortschritt?tab=punkte');
    expect(config.pageTitle).toBe('Fortschritt');
    expect(config.showBackButton).toBeTrue();
  });

  it('nennt die Seite „Anregungen“ beim Namen, mit Pfeil', () => {
    const config = service.getRouteConfig('/anregungen');
    expect(config.pageTitle).toBe('Anregungen');
    expect(config.showBackButton).toBeTrue();
  });

  // Desktop ausgewogen (09.12.2026): Titel und Übung fluchten in einer Lesespalte
  it('nennt die Themenseite nach ihrem Thema, mit Motiv und Pfeil', () => {
    const config = service.getRouteConfig('/thema/verkehr');
    expect(config.pageTitle).toBe('Verkehr');
    expect(config.motiv).toBe('themen/verkehr.svg');
    expect(config.showBackButton).toBeTrue();
    expect(service.getRouteConfig('/thema/gibt-es-nicht').pageTitle).toBe('Thema');
  });

  it('nennt „Üben“ beim Namen, mit Pfeil', () => {
    const config = service.getRouteConfig('/ueben');
    expect(config.pageTitle).toBe('Üben');
    expect(config.showBackButton).toBeTrue();
  });

  it('setzt den Seitenkopf der Häppchen in die Lesespalte, andere Seiten nicht', () => {
    expect(service.getRouteConfig('/haeppchen').spalte).toBe('lesen');
    expect(service.getRouteConfig('/fortschritt').spalte).toBeUndefined();
    expect(service.getRouteConfig('/search').spalte).toBeUndefined();
  });
});
