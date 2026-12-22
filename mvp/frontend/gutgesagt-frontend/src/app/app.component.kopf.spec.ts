import { TestBed, ComponentFixture } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { AppComponent } from './app.component';
import { AuthService, UserInfo } from './auth/auth.service';
import { NavigationService } from './services/navigation.service';
import { FeedbackDialogComponent } from './shared/feedback/feedback-dialog.component';
import {
  ALTE_PROFILBILD_SCHLUESSEL,
  ANONYMES_PROFILBILD,
  PROFILBILD_SCHLUESSEL,
  ProfilbildService,
} from './services/profilbild.service';
import { ProfilbildDialogComponent } from './shared/profilbild/profilbild-dialog.component';
import { RUECKKEHRZIEL_SCHLUESSEL } from './login/rueckkehrziel';
import { ZuTunService } from './services/zu-tun.service';
import { ModerationService } from './services/moderation.service';

/**
 * Der Desktop-Kopf: ein Weg zum Anmelden (#343), und seit der Navigation Variante 3
 * (22.11.2026) die Ziele sichtbar mit Icon und Text. Das Profilbild oeffnet nur das
 * Konto, Hilfe, Feedback und Co. stehen unter "Mehr".
 */
describe('AppComponent - Desktop-Kopf', () => {
  let fixture: ComponentFixture<AppComponent>;
  let router: jasmine.SpyObj<Router>;
  let navigation: jasmine.SpyObj<NavigationService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let userInfo$: BehaviorSubject<UserInfo | null>;

  const ANGEMELDET: UserInfo = {
    isAuthenticated: true,
    userId: 'user-001',
    userName: 'Test User',
    claims: {},
  };
  const BESUCHER: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null };

  function starten(person: UserInfo) {
    const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
    auth.fetchUserInfo.and.returnValue(
      person.isAuthenticated ? of(person) : throwError(() => new Error('401'))
    );
    auth.setUserInfo.and.callFake((u: UserInfo) => userInfo$.next(u));
    userInfo$.next(person);
    fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
  }

  function kopf(): HTMLElement {
    return fixture.nativeElement.querySelector('.header') as HTMLElement;
  }

  function konto(): HTMLElement {
    return kopf().querySelector('[data-testid="konto-knopf"]') as HTMLElement;
  }

  beforeEach(async () => {
    userInfo$ = new BehaviorSubject<UserInfo | null>(null);
    router = jasmine.createSpyObj('Router', ['navigate', 'navigateByUrl', 'createUrlTree', 'serializeUrl'], {
      events: of({}),
      url: '/search',
    });
    navigation = jasmine.createSpyObj('NavigationService', [
      'navigateToMeineBeitraege',
      'navigateToContribute',
      'navigateToEinwerfen',
      'navigateToFangkorb',
      'navigateHome',
      'navigiereZu',
      'goBack',
    ]);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideAnimations(),
        {
          provide: AuthService,
          useValue: jasmine.createSpyObj('AuthService', ['fetchUserInfo', 'setUserInfo', 'logout', 'getCurrentUserId'], {
            userInfo$: userInfo$.asObservable(),
          }),
        },
        { provide: NavigationService, useValue: navigation },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { params: of({}), queryParams: of({}), snapshot: {} } },
        // Desktop, unabhaengig von der Fenstergroesse des Testbrowsers.
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false, breakpoints: {} }) } },
      ],
    })
      // MatDialog sitzt im Standalone-Import von AppComponent; der Override ersetzt ihn dort.
      .overrideProvider(MatDialog, { useValue: dialog })
      .compileComponents();
  });

  /** Sichtbarer Text ohne die Namen der Material-Icons, Leerraum zusammengezogen. */
  function text(e: Element): string {
    const kopie = e.cloneNode(true) as HTMLElement;
    kopie.querySelectorAll('mat-icon, .visually-hidden').forEach((i) => i.remove());
    return kopie.textContent!.replace(/\s+/g, ' ').trim();
  }

  /** Einträge eines offenen Menüs (Overlay). */
  function menueTexte(selektor: string): string[] {
    return Array.from(document.querySelectorAll(`${selektor} [mat-menu-item]`)).map(text);
  }

  async function klickUndWarten(element: HTMLElement): Promise<void> {
    element.click();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  /** Sichtbarer Text der Perlen im Kopf, in der Reihenfolge der Anzeige. */
  function navigationTexte(): string[] {
    return Array.from(kopf().querySelectorAll('app-hauptnavigation .ziel-text')).map(text);
  }

  describe('Besucher', () => {
    beforeEach(() => starten(BESUCHER));

    it('hat genau einen Weg zum Anmelden: den Knopf, und kein Profilbild (#599)', () => {
      const anmelden = Array.from(kopf().querySelectorAll('button, [role="button"]')).filter(
        (e) => e.textContent?.includes('Anmelden') || e.getAttribute('aria-label') === 'Anmelden'
      );
      expect(anmelden.length).toBe(1);
      expect(anmelden[0].tagName).toBe('BUTTON');

      expect(konto()).toBeNull();
      expect(kopf().textContent).not.toContain('Nicht angemeldet');
    });

    it('meldet über die Perle „Anmelden“ an und merkt sich die Seite', () => {
      (kopf().querySelector('app-hauptnavigation .anmelden-knopf') as HTMLElement).click();

      expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { returnUrl: '/search' } });
    });

    // #620: Das Logo ist der Weg zur Startseite, "Start" im Kopf entfaellt
    it('fuehrt mit dem Logo "Gut gesagt, Startseite" zur Startseite; der Kopf hat keine Ueberschrift', () => {
      const link = kopf().querySelector('a.logo-link') as HTMLAnchorElement;
      expect(link.getAttribute('aria-label')).toBe('Gut gesagt, Startseite');
      expect(link.querySelector('img')!.getAttribute('alt')).toBe('');
      expect(kopf().querySelector('h1 a')).toBeNull();
      expect(kopf().querySelector('[data-testid="start-knopf"]')).toBeNull();

      link.click();

      expect(navigation.navigateHome).toHaveBeenCalledTimes(1);
    });

    // v1.9.0: dieselben drei Perlen wie angemeldet, statt des Profilbilds „Anmelden“
    it('zeigt Finden, Üben, Mitschreiben und Anmelden', () => {
      expect(navigationTexte()).toEqual(['Finden', 'Üben', 'Mitschreiben', 'Anmelden']);
    });

    it('öffnet die Hilfe über die Fußzeile, weil es ohne Konto kein Profilmenü gibt', () => {
      (fixture.nativeElement.querySelector('app-footer .help-button') as HTMLElement).click();

      expect(dialog.open).toHaveBeenCalledTimes(1);
    });
  });

  describe('auf der Anmeldeseite (#645)', () => {
    function aufSeite(url: string) {
      (Object.getOwnPropertyDescriptor(router, 'url')!.get as jasmine.Spy).and.returnValue(url);
      starten(BESUCHER);
    }

    function anmeldenKnopf(): Element | undefined {
      return Array.from(kopf().querySelectorAll('button')).find((e) => e.textContent?.includes('Anmelden'));
    }

    it('blendet den Kopfknopf "Anmelden" auf /login und /login/managed aus', () => {
      aufSeite('/login/managed?returnUrl=%2Fcontribute');
      expect(anmeldenKnopf()).toBeUndefined();
      expect(fixture.nativeElement.querySelector('.seitenkopf h1')!.textContent!.trim()).toBe('Anmelden');
    });

    it('zeigt ihn auf anderen Seiten weiter', () => {
      aufSeite('/hier-fehlt-eine-antwort');
      expect(anmeldenKnopf()).toBeDefined();
    });

    // Sebastian 09.12. („Auch raus“): „Ausprobieren“ nur auf der Anmeldeseite, nicht im Kopf
    it('zeigt anonym kein "Ausprobieren" im Kopf, nur "Anmelden"', () => {
      aufSeite('/hier-fehlt-eine-antwort');
      expect(kopf().querySelector('app-probe-knopf, [data-testid="probe-knopf"]')).toBeNull();
      expect(kopf().textContent).not.toContain('Ausprobieren');
    });
  });

  // Die Einladung führt Neue ohne Ablenkung zum Konto: anonym keine Navigation, nur das Logo (07.12.2026)
  describe('auf der Einladung', () => {
    function aufSeite(url: string, person: UserInfo) {
      (Object.getOwnPropertyDescriptor(router, 'url')!.get as jasmine.Spy).and.returnValue(url);
      starten(person);
    }

    /** Desktop- und Handy-Navigation, je nach Breite; die Breite setzt der Test selbst. */
    function mitBreite(mobil: boolean) {
      fixture.componentInstance.isMobile = mobil;
      fixture.componentInstance.isTablet = false;
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      return {
        navigationen: el.querySelectorAll('app-hauptnavigation').length,
        // Platz für die Leiste: mit-unterleiste ohne ohne-unterleiste (min-height und Safe Area bleiben)
        unterleisteFrei: el.querySelector('main')!.classList.contains('mit-unterleiste')
          && !el.querySelector('main')!.classList.contains('ohne-unterleiste'),
        logo: el.querySelector('[data-testid="logo-startseite"]'),
      };
    }

    for (const url of ['/einladung', '/einladung/anmelden']) {
      it(`zeigt anonym auf ${url} weder Kopf- noch untere Navigation, nur das Logo, und keinen Platz für die Leiste`, () => {
        aufSeite(url, BESUCHER);
        const desktop = mitBreite(false);
        expect(desktop.navigationen).toBe(0);
        expect(desktop.logo).not.toBeNull();
        expect(kopf().querySelector('.right-header-box')).toBeNull();
        expect(kopf().querySelectorAll('button').length).toBe(0);
        // Einstieg über einen Link: auch kein Pfeil zurück
        expect(fixture.nativeElement.querySelector('.back-button-header')).toBeNull();

        const handy = mitBreite(true);
        expect(handy.navigationen).toBe(0);
        expect(handy.unterleisteFrei).toBeFalse();
        expect(handy.logo).not.toBeNull();
        expect(fixture.nativeElement.querySelector('app-mobile-header .back-button')).toBeNull();
      });
    }

    it('lässt Angemeldeten auf /einladung (Team-Beitritt) die Navigation', () => {
      aufSeite('/einladung', ANGEMELDET);
      expect(mitBreite(false).navigationen).toBe(1);
      expect(navigationTexte()).toContain('Mitschreiben');
      const handy = mitBreite(true);
      expect(handy.navigationen).toBe(1);
      expect(handy.unterleisteFrei).toBeTrue();
      // Der Pfeil zurück bleibt für Angemeldete, am Desktop und mobil
      expect(fixture.nativeElement.querySelector('app-mobile-header .back-button')).not.toBeNull();
      expect(mitBreite(false).navigationen).toBe(1);
      expect(fixture.nativeElement.querySelector('.back-button-header')).not.toBeNull();
    });

    for (const url of ['/einladungen', '/search']) {
      it(`zeigt anonym auf ${url} die Navigation weiter`, () => {
        aufSeite(url, BESUCHER);
        expect(mitBreite(false).navigationen).toBe(1);
        const handy = mitBreite(true);
        expect(handy.navigationen).toBe(1);
        expect(handy.unterleisteFrei).toBeTrue();
      });
    }
  });

  describe('Angemeldet', () => {
    beforeEach(() => starten(ANGEMELDET));

    function kontoEintrag(text: string): HTMLElement {
      return (Array.from(document.querySelectorAll('.konto-menue .profilmenue-eintrag')) as HTMLElement[]).find((e) =>
        e.textContent?.includes(text),
      )!;
    }

    it('zeigt das Textmenü Finden, Üben, Mitschreiben und das Profilbild mit ▾, ohne „+“ und „Mehr“ und ohne Perlen', () => {
      expect(navigationTexte()).toEqual(['Finden', 'Üben', 'Mitschreiben', 'Profil']);
      expect(kopf().querySelector('.beitragen-knopf, .mehr-knopf:not(.profil-knopf)')).toBeNull();
      // Nur das Profilbild ist eine Perle; das Menü ist Text
      const perlen = Array.from(kopf().querySelectorAll('app-hauptnavigation .ziel .perle'));
      expect(perlen.length).toBe(1);
      expect(perlen[0].querySelector('img')).not.toBeNull();
      expect(kopf().querySelector('.profil-knopf .pfeil-unten')).not.toBeNull();
    });

    it('markiert das aktive Ziel mit aria-current="page"', () => {
      const aktuell = Array.from(kopf().querySelectorAll('[aria-current="page"]'));
      expect(aktuell.length).toBe(1);
      expect(aktuell[0].textContent).toContain('Finden');
    });

    it('führt mit einem Klick zu Mitschreiben, über den NavigationService', () => {
      const link = kopf().querySelector('app-hauptnavigation [data-ziel="mitschreiben"]') as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe('/mitschreiben');

      link.click();

      expect(navigation.navigiereZu).toHaveBeenCalledOnceWith('/mitschreiben');
    });

    it('zeigt das Profilbild als Perle, als Menü-Knopf, den Namen nur dem Screenreader', () => {
      expect(konto().tagName).toBe('BUTTON');
      expect(konto().getAttribute('aria-haspopup')).toBe('menu');
      expect(konto().textContent).toContain('Profilmenü');
      expect(konto().querySelector('img')!.getAttribute('alt')).toBe('');
    });

    it('öffnet am Profilbild das eine Menü: Level, Gut gesagt, Dein Konto, Version', async () => {
      const vorher = TestBed.inject(ProfilbildService).bild();

      await klickUndWarten(konto());

      const menue = document.querySelector('.konto-menue') as HTMLElement;
      expect(menueTexte('.konto-menue')).toEqual([
        'Fortschritt',
        'Hilfe',
        'Rundgänge',
        'Feedback',
        'Über Gut gesagt',
        jasmine.stringMatching(/^Automatisch/),
        'Tag',
        'Nacht',
        jasmine.stringContaining('Profilbild wählen'),
        jasmine.stringContaining('Datenschutz-Einstellungen'),
        jasmine.stringContaining('Abmelden'),
      ]);
      expect(menue.querySelector('[data-testid="abschnitt-gutgesagt"]')!.textContent).toContain('Gut gesagt');
      expect(menue.querySelector('[data-testid="abschnitt-konto"]')!.textContent).toContain('Dein Konto');
      expect(menue.querySelector('[data-testid="menue-version"]')!.textContent).toMatch(/^\s*Version /);
      expect(TestBed.inject(ProfilbildService).bild()).toBe(vorher);
      expect(sessionStorage.getItem('profilePicture')).toBeNull();
    });

    it('führt die oberste Zeile zu Fortschritt', async () => {
      await klickUndWarten(konto());

      (document.querySelector('.konto-menue [data-testid="level-zeile"]') as HTMLElement).click();

      expect(navigation.navigiereZu).toHaveBeenCalledOnceWith('/fortschritt');
    });

    it('öffnet das Profilmenü mit der Tastatur, Fokus auf dem ersten Eintrag', async () => {
      konto().focus();
      konto().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await klickUndWarten(konto()); // Enter auf einem <button> löst im Browser den Klick aus

      expect(document.activeElement).toBe(document.querySelector('.konto-menue [data-testid="level-zeile"]'));
    });

    it('meldet über das Profilmenü ab', async () => {
      const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      await klickUndWarten(konto());

      kontoEintrag('Abmelden').click();

      expect(auth.logout).toHaveBeenCalledTimes(1);
    });

    it('führt über das Profilmenü zur Art.-9-Einwilligung (#489)', async () => {
      await klickUndWarten(konto());

      kontoEintrag('Datenschutz-Einstellungen').click();

      expect(router.navigate).toHaveBeenCalledWith(['/einwilligung']);
    });

    it('hat „Konto löschen“ nicht mehr im Profilmenü; Abmelden ist der letzte Konto-Eintrag (H9)', async () => {
      await klickUndWarten(konto());

      const eintraege = menueTexte('.konto-menue');
      expect(eintraege.some((t) => t.includes('Konto löschen'))).toBeFalse();
      expect(eintraege[eintraege.length - 1]).toContain('Abmelden');
    });

    it('öffnet über das Profilmenü den Dialog Profilbild wählen', async () => {
      await klickUndWarten(konto());

      kontoEintrag('Profilbild wählen').click();

      expect(dialog.open).toHaveBeenCalledWith(ProfilbildDialogComponent, jasmine.anything());
    });

    it('zeigt das gewählte Profilbild sofort im Kopf', () => {
      const service = TestBed.inject(ProfilbildService);
      const option = service.auswahl[4];

      service.waehlen(option.id);
      fixture.detectChanges();

      expect(konto().querySelector('img')?.getAttribute('src')).toBe(option.url);
      localStorage.removeItem(PROFILBILD_SCHLUESSEL);
    });

    it('öffnet Feedback im Profilmenü', async () => {
      await klickUndWarten(konto());
      kontoEintrag('Feedback').click();

      expect(dialog.open).toHaveBeenCalledWith(FeedbackDialogComponent, jasmine.anything());
    });

    // Design-Audit A1/B4 (#512): Abmelden nur im Profilmenü.
    it('hat Abmelden nur im Profilmenü, nicht als eigenen Link im Kopf', () => {
      const abmelden = Array.from(kopf().querySelectorAll('button, a, [role="button"]')).filter((e) =>
        e.textContent?.includes('Abmelden')
      );
      expect(abmelden.length).toBe(0);
    });

    // Grundsatz „Immer alles auch visuell lesbar“: kein Knopf nur mit Symbol (ausser Zurueck)
    it('hat keine unbeschrifteten Symbol-Knöpfe im Kopf', () => {
      expect(kopf().querySelectorAll('button[mat-icon-button]:not(.back-button-header)').length).toBe(0);
      expect(kopf().querySelector('.farbschema-knopf')).toBeNull();
    });

    function seitentitel(): HTMLElement {
      return fixture.nativeElement.querySelector('.seitenkopf h1') as HTMLElement;
    }

    // Einheitliche Titelgroesse (23.11.2026): Lange Titel brechen um, statt kleiner zu werden.
    it('setzt lange und kurze Titel in derselben Klasse und Groesse', () => {
      const komponente = fixture.componentInstance;
      komponente.pageTitle = 'Hintergrundinfo verfassen';
      fixture.detectChanges();
      const langKlassen = Array.from(seitentitel().classList).sort();
      const langGroesse = getComputedStyle(seitentitel()).fontSize;

      komponente.pageTitle = 'Fundstücke';
      fixture.detectChanges();
      expect(Array.from(seitentitel().classList).sort()).toEqual(langKlassen);
      expect(getComputedStyle(seitentitel()).fontSize).toBe(langGroesse);
      expect(langGroesse).toBe('40px');
    });

    // v1.9.1: Bei den Schritten von Mitschreiben steht die Schrittanzeige; der h1 bleibt für Screenreader, der Pfeil entfällt
    it('versteckt bei den Schritten von Mitschreiben den Titel nur visuell und lässt den Zurück-Pfeil weg', () => {
      const komponente = fixture.componentInstance;
      komponente.pageTitle = 'Mitschreiben';
      komponente.showBackButton = true;
      spyOnProperty(komponente, 'mitSchritten', 'get').and.returnValue(true);
      fixture.detectChanges();

      expect(seitentitel()).not.toBeNull();
      expect(seitentitel().textContent!.trim()).toBe('Mitschreiben');
      expect(seitentitel().classList).toContain('visually-hidden');
      expect(fixture.nativeElement.querySelector('.seitenkopf .back-button-header')).toBeNull();
      expect(fixture.nativeElement.querySelector('.seitenkopf').classList).toContain('seitenkopf--leer');
    });

    // Einzeiliger Kopf (23.11.2026): Im Kopf steht die Marke, der Seitentitel darunter, mit
    // Zurueck davor. So rutschen die Ziele nie je nach Titel in eine zweite Zeile.
    it('hat im Kopf die Marke und keinen Seitentitel, der Titel steht darunter', () => {
      const komponente = fixture.componentInstance;
      komponente.pageTitle = 'Meine Antworten';
      komponente.showBackButton = true;
      fixture.detectChanges();

      expect(kopf().querySelector('h1')).toBeNull();
      expect(kopf().querySelector('.marke-text')!.textContent!.trim()).toBe('Gut gesagt');
      expect(kopf().querySelector('.back-button-header')).toBeNull();
      expect(seitentitel().textContent!.trim()).toBe('Meine Antworten');
      expect(seitentitel().classList).not.toContain('visually-hidden');
      expect(fixture.nativeElement.querySelector('.seitenkopf .back-button-header')).not.toBeNull();
    });

    it('nennt den Titel „Gut gesagt“ nur dem Screenreader, statt die Marke zu wiederholen', () => {
      const komponente = fixture.componentInstance;
      komponente.pageTitle = 'Gut gesagt';
      komponente.showBackButton = false;
      fixture.detectChanges();

      expect(seitentitel().textContent!.trim()).toBe('Gut gesagt');
      expect(seitentitel().classList).toContain('visually-hidden');
      expect(fixture.nativeElement.querySelector('.seitenkopf')!.classList).toContain('seitenkopf--leer');
    });

    it('zeigt auf der Ergebnisseite Zurueck, den Titel „Gut gesagt“ aber nur dem Screenreader', () => {
      const komponente = fixture.componentInstance;
      komponente.pageTitle = 'Gut gesagt';
      komponente.showBackButton = true;
      fixture.detectChanges();

      const seitenkopf = fixture.nativeElement.querySelector('.seitenkopf') as HTMLElement;
      expect(seitenkopf.classList).not.toContain('seitenkopf--leer');
      expect(seitenkopf.querySelector('.back-button-header')).not.toBeNull();
      expect(seitentitel().classList).toContain('visually-hidden');
    });

    // Desktop ausgewogen (09.12.2026): Mit RouteConfig.spalte steht der Seitenkopf in derselben
    // mittigen Spalte wie der Inhalt, sonst am Seitenrahmen.
    it('setzt den Seitenkopf nur mit Spalte in die Lesespalte', () => {
      const komponente = fixture.componentInstance;
      komponente.pageTitle = 'Kontern-Häppchen';
      komponente.showBackButton = true;
      komponente.seitenkopfSpalte = 'lesen';
      fixture.detectChanges();
      const seitenkopf = fixture.nativeElement.querySelector('.seitenkopf') as HTMLElement;
      expect(seitenkopf.classList).toContain('inhalt-spalte');
      expect(seitenkopf.classList).toContain('inhalt-spalte--lesen');

      komponente.seitenkopfSpalte = undefined;
      fixture.detectChanges();
      expect(seitenkopf.classList).not.toContain('inhalt-spalte');
      expect(seitenkopf.classList).not.toContain('inhalt-spalte--lesen');
    });

    // Am Handy klebt der Kopf nur ausserhalb von main: main ist mit overflow: hidden ein
    // Scroll-Container, daran wirkte position: sticky nicht, und der Kopf scrollte unter die
    // Statusleiste.
    it('stellt den Handy-Kopf vor main, nicht hinein', () => {
      fixture.componentInstance.isMobile = true;
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('#app-container > app-mobile-header')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('main app-mobile-header')).toBeNull();
      expect(fixture.nativeElement.querySelector('.seitenkopf')).toBeNull();
    });
  });

  // R55 (#644): Nach 4x Tab stand der Fokus auf "Hilfe", nicht im Suchfeld
  describe('Skip-Link "Zur Suche"', () => {
    beforeEach(() => starten(BESUCHER));

    it('steht auf dem Start als erstes fokussierbares Element', () => {
      const erstes = fixture.nativeElement.querySelector('a[href], button') as HTMLElement;
      expect(erstes.textContent!.trim()).toBe('Zur Suche');
      expect(erstes.getAttribute('href')).toBe('#suche');
    });

    it('setzt den Fokus ins Suchfeld, ohne die Adresse zu aendern', () => {
      const feld = document.createElement('input');
      feld.id = 'suche';
      document.body.appendChild(feld);
      try {
        const link = fixture.nativeElement.querySelector('[data-testid="skip-link"]') as HTMLAnchorElement;
        const klick = new MouseEvent('click', { cancelable: true, bubbles: true });
        link.dispatchEvent(klick);

        expect(document.activeElement).toBe(feld);
        expect(klick.defaultPrevented).toBeTrue();
      } finally {
        feld.remove();
      }
    });
  });

  describe('Profilbild ohne Wahl nicht im Browser gespeichert (#437)', () => {
    function gespeichert(): string[][] {
      // Die Besuchszahl der Navigation gehört nicht hierher; je nach Reihenfolge der Specs legt sie erst dieser Start an
      const ohneBesuch = (s: Storage) => Object.keys(s).filter((k) => !k.startsWith('gutgesagt-besuch'));
      return [ohneBesuch(localStorage), ohneBesuch(sessionStorage)];
    }

    // Ein Rueckkehrziel aus einer anderen Spec (Reihenfolge zufaellig) wuerde der Start als
    // Angemeldete einloesen und loeschen; "vorher" wuerde dann nicht mehr passen (CI-Lauf 2300).
    beforeEach(() => sessionStorage.removeItem(RUECKKEHRZIEL_SCHLUESSEL));
    afterEach(() => ALTE_PROFILBILD_SCHLUESSEL.forEach((s: string) => sessionStorage.removeItem(s)));

    it('zeigt Besuchern das anonyme Profilbild und legt nichts im Browser ab', () => {
      const vorher = gespeichert();
      starten(BESUCHER);

      expect(TestBed.inject(ProfilbildService).bild()).toBe(ANONYMES_PROFILBILD);
      expect(gespeichert()).toEqual(vorher);
    });

    it('zeigt Mitwirkenden ein festes Profilbild und legt nichts im Browser ab', () => {
      const vorher = gespeichert();
      starten(ANGEMELDET);

      const urls = TestBed.inject(ProfilbildService).auswahl.map((o) => o.url);
      expect(urls).toContain(TestBed.inject(ProfilbildService).bild());
      expect(gespeichert()).toEqual(vorher);
    });

    it('raeumt die Eintraege frueherer Versionen beim Start weg', () => {
      sessionStorage.setItem('profilePicture', '/avatars/female1.svg');
      sessionStorage.setItem('anonymousAvatar', '/avatars/anon-question.svg');
      sessionStorage.setItem('userAvatar', '/avatars/male2.svg');

      starten(BESUCHER);

      ALTE_PROFILBILD_SCHLUESSEL.forEach((s: string) => expect(sessionStorage.getItem(s)).toBeNull());
    });
  });

  describe('Rueckkehrziel nach dem Anmelden (Befund 10 aus dem Review zu PR 458)', () => {
    afterEach(() => sessionStorage.removeItem(RUECKKEHRZIEL_SCHLUESSEL));

    it('fuehrt angemeldet zum gemerkten Ziel und loescht es', () => {
      sessionStorage.setItem(RUECKKEHRZIEL_SCHLUESSEL, '/contribute');

      starten(ANGEMELDET);

      expect(router.navigateByUrl).toHaveBeenCalledWith('/contribute');
      expect(sessionStorage.getItem(RUECKKEHRZIEL_SCHLUESSEL)).toBeNull();
    });

    it('startet auch, wenn der Browser den sessionStorage sperrt', () => {
      const spione = [
        spyOn(Storage.prototype, 'getItem').and.throwError('SecurityError'),
        spyOn(Storage.prototype, 'removeItem').and.throwError('SecurityError'),
      ];

      expect(() => starten(ANGEMELDET)).not.toThrow();
      expect(router.navigateByUrl).not.toHaveBeenCalled();
      spione.forEach((spion) => spion.and.callThrough());
    });
  });
  // Nutzerfuehrung 13.11.2026: offene Meldungen sieht man schon im Kopf.
  describe('Admin', () => {
    it('fragt fuer Nicht-Admins nie nach offenen Meldungen', () => {
      const moderation = jasmine.createSpyObj('ModerationService', ['getReports', 'getLoeschauftraege']);
      TestBed.overrideProvider(ModerationService, { useValue: moderation });
      starten(ANGEMELDET);

      expect(document.querySelector('app-offene-meldungen-zahl')).toBeNull();
      expect(moderation.getReports).not.toHaveBeenCalled();
    });

    it('zeigt im Profilmenü am Admin-Eintrag die Zahl offener Meldungen', async () => {
      TestBed.overrideProvider(ZuTunService, {
        useValue: {
          meldungen$: of({ daten: { anzahl: 3, mehr: false, aelteste: null }, fehler: false }),
          suchanfragen$: of({ daten: { anzahl: 0 }, fehler: false }),
        },
      });
      starten({ ...ANGEMELDET, isAdmin: true });

      await klickUndWarten(konto());

      const admin = document.querySelector('.konto-menue [data-testid="admin-eintrag"]') as HTMLElement;
      expect(admin.querySelector('.zahl')!.textContent!.trim()).toBe('3');
      expect(admin.textContent).toContain('3 offene Meldungen');
    });
  });

  describe('Vorname neben dem Profilbild (13.12.2026)', () => {
    it('nennt dem Screenreader nur den Vornamen, den vollen Namen nicht', () => {
      starten({ ...ANGEMELDET, userName: 'Kim Muster' });
      expect(konto().querySelector('.visually-hidden')!.textContent).toContain('Kim');
      expect(konto().textContent).not.toContain('Muster');
    });

    it('ohne Namen nur das Bild: keine Mail-Adresse im Kopf', () => {
      starten({ ...ANGEMELDET, userName: 'kim@example.org', claims: { email: 'kim@example.org' } });
      expect(konto().textContent).not.toContain('@');
      expect(konto().textContent!.trim()).toContain('Profilmenü');
      expect(konto().querySelector('.visually-hidden')!.textContent).not.toContain(':');
    });
  });
});
