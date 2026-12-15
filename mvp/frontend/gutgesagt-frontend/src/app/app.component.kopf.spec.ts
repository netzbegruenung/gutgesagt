import { TestBed, ComponentFixture } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { By } from '@angular/platform-browser';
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
import { RundgangService } from './rundgang/rundgang.service';
import { MatTooltip } from '@angular/material/tooltip';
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

  function mehrKnopf(): HTMLElement {
    return kopf().querySelector('app-hauptnavigation .mehr-knopf') as HTMLElement;
  }

  /** Sichtbarer Text der Navigation im Kopf, in der Reihenfolge der Anzeige. */
  function navigationTexte(): string[] {
    return Array.from(
      kopf().querySelectorAll('app-hauptnavigation .ziel-text, app-hauptnavigation .dark-green-button'),
    ).map(text);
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

    it('meldet nur ueber einen Klick im Kopf an, egal wie das Element beschriftet ist', () => {
      const komponente = fixture.componentInstance;
      const anmelden = spyOn(komponente, 'login');

      const klickbar = kopf().querySelectorAll('button, a, [role="button"], [tabindex], img');
      klickbar.forEach((e) => (e as HTMLElement).click());

      expect(anmelden.calls.count()).toBe(1);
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

    // Navigation Variante 3 (22.11.2026): reduziert, aber dieselbe Ordnung wie angemeldet
    it('zeigt Suchen, Hilfe, Anmelden und Mehr, ohne die Ziele fuer Angemeldete', () => {
      expect(navigationTexte()).toEqual(['Suchen', 'Hilfe', 'Anmelden', 'Mehr']);
    });

    it('oeffnet die Hilfe direkt und Feedback unter "Mehr"', async () => {
      (kopf().querySelector('app-hauptnavigation .hilfe-knopf') as HTMLElement).click();
      expect(dialog.open).toHaveBeenCalledTimes(1);

      await klickUndWarten(mehrKnopf());
      expect(menueTexte('.mehr-menue')).toEqual([
        'Rundgänge',
        'Feedback',
        jasmine.stringMatching(/Dunkel anzeigen|Hell anzeigen/),
      ]);
      (Array.from(document.querySelectorAll('.mehr-menue .mehr-eintrag')) as HTMLElement[])
        .find((e) => e.textContent!.includes('Feedback'))!
        .click();

      expect(dialog.open).toHaveBeenCalledWith(FeedbackDialogComponent, jasmine.anything());
    });
  });

  describe('auf der Anmeldeseite (#645)', () => {
    function aufSeite(url: string) {
      (Object.getOwnPropertyDescriptor(router, 'url')!.get as jasmine.Spy).and.returnValue(url);
      starten(BESUCHER);
    }

    function anmeldenKnopf(): Element | undefined {
      return Array.from(kopf().querySelectorAll('button')).find((e) => e.textContent?.trim() === 'Anmelden');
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
      expect(navigationTexte()).toContain('Fundstücke');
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

    // Anlass (Sebastian 22.11.2026): Wie man zu „Meine Antworten“ kommt, musste man jedes Mal ueberlegen
    // Seit 01.12.: Einwerfen steht im Fangkorb, Fortschritt bekommt den Platz (Sebastian)
    it('zeigt die Ziele sichtbar mit Icon und Text: Suchen, Fangkorb, Meine Beitraege, Fortschritt, Beitragen, Mehr', () => {
      expect(navigationTexte()).toEqual(['Suchen', 'Fundstücke', 'Meine Antworten', 'Fortschritt', 'Beitragen', 'Mehr']);
      for (const ziel of Array.from(kopf().querySelectorAll('app-hauptnavigation .ziel'))) {
        expect(ziel.querySelector('.ziel-text')!.textContent!.trim()).not.toBe('');
      }
      const icons = Array.from(kopf().querySelectorAll('app-hauptnavigation .ziel-icon'));
      expect(icons.length).toBe(4);
      icons.forEach((icon) => expect(icon.getAttribute('aria-hidden')).toBe('true'));
    });

    it('zeigt Beitragen rund und ohne Schatten (15.12.2026)', () => {
      const knopf = getComputedStyle(kopf().querySelector('.beitragen-knopf')!);

      expect(knopf.borderTopLeftRadius).toBe('20px');
      expect(knopf.boxShadow).toBe('none');
    });

    it('markiert das aktive Ziel mit aria-current="page"', () => {
      const aktuell = Array.from(kopf().querySelectorAll('[aria-current="page"]'));
      expect(aktuell.length).toBe(1);
      expect(aktuell[0].textContent).toContain('Suchen');
    });

    it('fuehrt mit einem Klick zu Meine Beitraege, ueber den NavigationService', () => {
      const link = kopf().querySelector('app-hauptnavigation [data-ziel="meine"]') as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe('/contributions');

      link.click();

      expect(navigation.navigiereZu).toHaveBeenCalledOnceWith('/contributions');
    });

    it('zeigt das Profilbild mit Namen und ▾, als Menue-Knopf', () => {
      expect(konto().tagName).toBe('BUTTON');
      expect(konto().getAttribute('aria-haspopup')).toBe('menu');
      expect(konto().textContent).toContain('Profilmenü');
      expect(konto().querySelector('.konto-name')!.textContent!.trim()).toBe('Test');
      expect(konto().querySelector('img')!.getAttribute('alt')).toBe('');
    });

    it('oeffnet am Profilbild nur das Konto und wuerfelt kein neues Bild', async () => {
      const vorher = fixture.componentInstance.selectedProfilePictureUrl;

      await klickUndWarten(konto());

      expect(menueTexte('.konto-menue')).toEqual([
        jasmine.stringContaining('Profilbild wählen'),
        jasmine.stringContaining('Datenschutz-Einstellungen'),
        jasmine.stringContaining('Konto löschen'),
        jasmine.stringContaining('Abmelden'),
      ]);
      expect(fixture.componentInstance.selectedProfilePictureUrl).toBe(vorher);
      expect(sessionStorage.getItem('profilePicture')).toBeNull();
    });

    it('oeffnet das Profilmenue mit der Tastatur, Fokus auf dem ersten Eintrag', async () => {
      konto().focus();
      konto().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await klickUndWarten(konto()); // Enter auf einem <button> loest im Browser den Klick aus

      expect(document.activeElement).toBe(kontoEintrag('Profilbild wählen'));
    });

    it('meldet ueber das Profilmenue ab', async () => {
      const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      await klickUndWarten(konto());

      kontoEintrag('Abmelden').click();

      expect(auth.logout).toHaveBeenCalledTimes(1);
    });

    it('fuehrt ueber das Profilmenue zur Art.-9-Einwilligung (#489)', async () => {
      await klickUndWarten(konto());

      kontoEintrag('Datenschutz-Einstellungen').click();

      expect(router.navigate).toHaveBeenCalledWith(['/einwilligung']);
    });

    it('fuehrt ueber das Profilmenue zu „Konto löschen“ (App-Stores 09.12.2026)', async () => {
      await klickUndWarten(konto());

      kontoEintrag('Konto löschen').click();

      expect(router.navigate).toHaveBeenCalledWith(['/einwilligung'], { fragment: 'konto-loeschen' });
    });

    it('oeffnet ueber das Profilmenue den Dialog Profilbild waehlen', async () => {
      await klickUndWarten(konto());

      kontoEintrag('Profilbild wählen').click();

      expect(dialog.open).toHaveBeenCalledWith(ProfilbildDialogComponent, jasmine.anything());
    });

    it('zeigt das gewaehlte Profilbild sofort im Kopf', () => {
      const service = TestBed.inject(ProfilbildService);
      const option = service.auswahl[4];

      service.waehlen(option.id);
      fixture.detectChanges();

      expect(konto().querySelector('img')?.getAttribute('src')).toBe(option.url);
      localStorage.removeItem(PROFILBILD_SCHLUESSEL);
    });

    it('stellt Hilfe, Rundgaenge, Feedback, Hier fehlt eine Antwort und Hell/Dunkel unter "Mehr"', async () => {
      expect(mehrKnopf().getAttribute('aria-haspopup')).toBe('menu');

      await klickUndWarten(mehrKnopf());

      expect(menueTexte('.mehr-menue')).toEqual([
        'Hier fehlt eine Antwort',
        'Hilfe',
        'Rundgänge',
        'Feedback',
        jasmine.stringMatching(/Dunkel anzeigen|Hell anzeigen/),
      ]);
    });

    it('oeffnet Feedback unter "Mehr"', async () => {
      await klickUndWarten(mehrKnopf());
      (Array.from(document.querySelectorAll('.mehr-menue .mehr-eintrag')) as HTMLElement[])
        .find((e) => e.textContent!.includes('Feedback'))!
        .click();

      expect(dialog.open).toHaveBeenCalledWith(FeedbackDialogComponent, jasmine.anything());
    });

    // Design-Audit A1/B4 (#512): Abmelden nur im Profilmenue.
    it('hat Abmelden nur im Profilmenue, nicht als eigenen Link im Kopf', () => {
      const abmelden = Array.from(kopf().querySelectorAll('button, a, [role="button"]')).filter((e) =>
        e.textContent?.includes('Abmelden')
      );
      expect(abmelden.length).toBe(0);
    });

    // Grundsatz „Immer alles auch visuell lesbar“: kein Knopf nur mit Symbol (ausser Zurueck)
    it('hat keine unbeschrifteten Symbol-Knoepfe im Kopf', () => {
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

  // R59 (#644): Der gelbe Punkt an "Beitragen" stand ohne Erklaerung da
  describe('Neu-Punkt an Beitragen', () => {
    beforeEach(() => starten(ANGEMELDET));

    it('erklaert den Punkt per Tooltip und fuer Screenreader', () => {
      (TestBed.inject(RundgangService) as any).mitmachenOffen.set(true);
      fixture.detectChanges();
      const knopf = fixture.nativeElement.querySelector('.beitragen-knopf') as HTMLElement;

      expect(knopf.querySelector('.neu-punkt')).not.toBeNull();
      const tooltip = fixture.debugElement.query(By.css('.beitragen-knopf')).injector.get(MatTooltip);
      expect(tooltip.message).toBe('Neu: so geht Beitragen');
      expect(tooltip.disabled).toBeFalse();
    });
  });

  describe('Profilbild ohne Wahl nicht im Browser gespeichert (#437)', () => {
    function gespeichert(): string[][] {
      return [Object.keys(localStorage), Object.keys(sessionStorage)];
    }

    // Ein Rueckkehrziel aus einer anderen Spec (Reihenfolge zufaellig) wuerde der Start als
    // Angemeldete einloesen und loeschen; "vorher" wuerde dann nicht mehr passen (CI-Lauf 2300).
    beforeEach(() => sessionStorage.removeItem(RUECKKEHRZIEL_SCHLUESSEL));
    afterEach(() => ALTE_PROFILBILD_SCHLUESSEL.forEach((s: string) => sessionStorage.removeItem(s)));

    it('zeigt Besuchern das anonyme Profilbild und legt nichts im Browser ab', () => {
      const vorher = gespeichert();
      starten(BESUCHER);

      expect(fixture.componentInstance.selectedProfilePictureUrl).toBe(ANONYMES_PROFILBILD);
      expect(gespeichert()).toEqual(vorher);
    });

    it('zeigt Mitwirkenden ein festes Profilbild und legt nichts im Browser ab', () => {
      const vorher = gespeichert();
      starten(ANGEMELDET);

      const urls = TestBed.inject(ProfilbildService).auswahl.map((o) => o.url);
      expect(urls).toContain(fixture.componentInstance.selectedProfilePictureUrl);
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

    it('zeigt unter "Mehr" am Admin-Eintrag die Zahl offener Meldungen', async () => {
      TestBed.overrideProvider(ZuTunService, {
        useValue: {
          meldungen$: of({ daten: { anzahl: 3, mehr: false, aelteste: null }, fehler: false }),
          suchanfragen$: of({ daten: { anzahl: 0 }, fehler: false }),
        },
      });
      starten({ ...ANGEMELDET, isAdmin: true });

      await klickUndWarten(mehrKnopf());

      const admin = document.querySelector('.mehr-menue .mehr-admin') as HTMLElement;
      expect(admin.querySelector('.zahl')!.textContent!.trim()).toBe('3');
      expect(admin.textContent).toContain('3 offene Meldungen');
    });
  });

  describe('Vorname neben dem Profilbild (13.12.2026)', () => {
    it('zeigt am PC nur den Vornamen, den vollen Namen nicht', () => {
      starten({ ...ANGEMELDET, userName: 'Kim Muster' });
      expect(konto().querySelector('.konto-name')!.textContent!.trim()).toBe('Kim');
      expect(konto().textContent).not.toContain('Muster');
    });

    it('ohne Namen nur das Bild: keine Mail-Adresse im Kopf', () => {
      starten({ ...ANGEMELDET, userName: 'kim@example.org', claims: { email: 'kim@example.org' } });
      expect(konto().querySelector('.konto-name')).toBeNull();
      expect(konto().textContent).not.toContain('@');
      expect(konto().textContent!.trim()).toContain('Profilmenü');
      expect(konto().querySelector('.visually-hidden')!.textContent).not.toContain(':');
    });
  });
});
