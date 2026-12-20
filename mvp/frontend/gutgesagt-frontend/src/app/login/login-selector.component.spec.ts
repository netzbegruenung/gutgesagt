import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { BDK_KONTO_HINWEIS, LoginSelectorComponent, VERTRAUENSZEILE, WARTELISTE_TEXT } from './login-selector.component';
import { NICHT_GRUENES_NETZ } from './nicht-gruenes-netz';
import { EINLADUNGSKONTO_HINWEIS } from './einladungskonto-hinweis';
import { FunktionenService } from '../services/funktionen.service';
import { KampagnenwortService } from '../shared/kampagnenwort.service';
import { PROBE_TEXTE } from '../probieren/probe-texte';
import { ORGANISATION } from '../shared/organisation';
import { environment } from '../../environments/environment';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { Router, ActivatedRoute } from '@angular/router';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { Subject, of } from 'rxjs';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { FeedbackDialogComponent } from '../shared/feedback/feedback-dialog.component';

/** Was routerLink vom Router braucht, wenn ein Test den Router durch ein Objekt ersetzt. */
const ROUTER_FUER_LINKS = {
  events: new Subject<unknown>(),
  createUrlTree: () => ({}),
  serializeUrl: () => '/datenschutz',
};

describe('LoginSelectorComponent', () => {
  let component: LoginSelectorComponent;
  let fixture: ComponentFixture<LoginSelectorComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        LoginSelectorComponent,
        HttpClientTestingModule,
        BrowserAnimationsModule
      ],
      providers: [
        { provide: Router, useValue: {
          navigate: jasmine.createSpy('navigate'),
          navigateByUrl: jasmine.createSpy('navigateByUrl'),
          url: '/login',
          // Für den routerLink „Datenschutz“ der Vertrauenszeile (Basisfunktion, steht immer)
          ...ROUTER_FUER_LINKS,
        } },
        { provide: ActivatedRoute, useValue: {
          snapshot: {
            queryParams: {}
          },
          params: of({}),
          queryParams: of({})
        } },
        // Schalter aus wie von Haus aus
        { provide: FunktionenService, useValue: { an: () => signal(false).asReadonly() } }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(LoginSelectorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });


  // Designrunde 17.11.: Anmeldung oben, darunter immer sichtbar, wie man zu einem Konto kommt
  describe('Noch kein Konto?', () => {
    it('nennt die Mitgliedschaft mit Link zum Mitgliedsantrag, auch waehrend die Anmeldewege laden', () => {
      const weg = fixture.nativeElement.querySelector('.konto-weg') as HTMLElement;

      expect(weg.querySelector('h2')?.textContent?.trim()).toBe('Noch kein Konto?');
      expect(weg.querySelector('a')?.getAttribute('href')).toBe(ORGANISATION.mitgliedsantragUrl);
      expect(weg.querySelector('a')?.textContent?.trim()).toBe(`Mitglied der ${ORGANISATION.name} werden`);
    });

    // Sebastian 15.12.2026: zwei klare Wege, Ausprobieren und Mitglied werden klein darunter
    it('zeigt zwei Wege als gleich große Kacheln, mit Link und ohne', () => {
      const weg = fixture.nativeElement.querySelector('.konto-weg') as HTMLElement;
      const knoepfe = Array.from(weg.querySelectorAll('button')) as HTMLButtonElement[];

      expect(knoepfe.map((k) => k.querySelector('.button-title')?.textContent?.trim())).toEqual([
        'Link oder QR-Code',
        'Einladung erbitten',
      ]);
      expect(knoepfe.map((k) => k.querySelector('.button-unterzeile')?.textContent?.trim())).toEqual([
        'Einladung einlösen',
        'Schreib uns deine Mail-Adresse',
      ]);
      knoepfe.forEach((k) => expect(k.type).toBe('button'));
      // Anmelden-Look 20.12.2026: Kacheln mit Hover-Regel, keine Material-Knöpfe
      knoepfe.forEach((k) => expect(k.classList).toContain('hover-karte'));
      knoepfe.forEach((k) => expect(k.hasAttribute('mat-stroked-button')).toBeFalse());
      // Die kleinen Links stehen danach, mindestens 44 px hoch antippbar
      const links = Array.from(weg.querySelectorAll('.neben-wege a')) as HTMLElement[];
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) {
        expect(knoepfe[1].compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      }
    });

    it('fuehrt seit dem Realm-Umzug zum Einloesen der Einladung, ohne Vorschau (Entscheidung 20.11.)', () => {
      const weg = fixture.nativeElement.querySelector('.konto-weg') as HTMLElement;
      const knopf = weg.querySelector('.einladung-knopf') as HTMLButtonElement;

      expect(weg.querySelector('details')).toBeNull();
      expect(weg.textContent).not.toMatch(/Ab \d/);
      expect(knopf.disabled).toBeFalse();
      knopf.click();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/einladung']);
    });

    it('oeffnet fuer „Einladung erbitten“ den Feedback-Dialog mit vorbelegtem Text', () => {
      const dialog = fixture.debugElement.injector.get(MatDialog);
      const offen = spyOn(dialog, 'open').and.returnValue({} as MatDialogRef<unknown>);

      (fixture.nativeElement.querySelector('.warteliste-knopf') as HTMLButtonElement).click();

      expect(offen).toHaveBeenCalledWith(
        FeedbackDialogComponent,
        jasmine.objectContaining({ data: { text: WARTELISTE_TEXT, einladung: true } }),
      );
    });
  });

  describe('Grund und nur eingeschaltete Anmeldewege (#600)', () => {
    let http: HttpTestingController;

    function modes(keycloakEnabled: boolean, managedAuthEnabled: boolean): HTMLElement {
      http = TestBed.inject(HttpTestingController);
      http.expectOne(r => r.url.endsWith('/api/auth/modes')).flush({ keycloakEnabled, managedAuthEnabled });
      fixture.detectChanges();
      return fixture.nativeElement;
    }

    it('blendet die ausgeschaltete Direktanmeldung aus statt sie auszugrauen (Test, Produktion)', () => {
      const el = modes(true, false);

      expect(el.querySelector('.keycloak-button')).not.toBeNull();
      expect(el.querySelector('.gutgesagt-button')).toBeNull();
      expect(el.querySelector('.divider-container')).toBeNull();
      expect(el.querySelector('.disabled-notice')).toBeNull();
      expect(el.querySelector('.login-options button[disabled]')).toBeNull();
    });

    it('blendet den ausgeschalteten Netzbegrünung-Login aus (Dev-Stack)', () => {
      const el = modes(false, true);

      expect(el.querySelector('.keycloak-button')).toBeNull();
      expect(el.querySelector('.gutgesagt-button')).not.toBeNull();
      expect(el.querySelector('.divider-container')).toBeNull();
    });

    it('zeigt beide Wege mit "oder", wenn beide an sind', () => {
      const el = modes(true, true);

      expect(el.querySelector('.keycloak-button')).not.toBeNull();
      expect(el.querySelector('.gutgesagt-button')).not.toBeNull();
      expect(el.querySelector('.divider-container')).not.toBeNull();
    });

    it('sagt, dass Anmelden nicht geht, wenn kein Weg an ist', () => {
      const el = modes(false, false);

      expect(el.querySelector('.disabled-notice')?.textContent).toContain('Anmelden ist gerade nicht möglich');
    });

    it('zeigt beide Wege, wenn die Modi nicht zu laden sind, statt einen toten Weg', () => {
      http = TestBed.inject(HttpTestingController);
      http.expectOne(r => r.url.endsWith('/api/auth/modes')).flush('x', { status: 500, statusText: 'err' });
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;

      expect(el.querySelector('.keycloak-button')).not.toBeNull();
      expect(el.querySelector('.gutgesagt-button')).not.toBeNull();
    });

    it('fasst die Anmeldewege unter der Überschrift „Ich habe ein Konto“ zusammen (01.12.)', () => {
      const el = modes(true, false);
      const block = el.querySelector('section.mit-konto') as HTMLElement;
      const titel = block.querySelector('h2') as HTMLElement;

      expect(titel.textContent?.trim()).toBe('Ich habe ein Konto');
      expect(block.getAttribute('aria-labelledby')).toBe(titel.id);
      expect(block.querySelector('.keycloak-button')).not.toBeNull();
      expect(block.querySelector('.einladungskonto-button')).not.toBeNull();
      // vor „Noch kein Konto?“
      const box: HTMLElement = el.querySelector('.component-box')!;
      const kinder = Array.from(box.children);
      expect(kinder.indexOf(block)).toBeLessThan(kinder.indexOf(box.querySelector('.konto-weg')!));
    });

    it('nennt die Anmeldung „Mit Netzbegrünung anmelden“, ohne Keycloak und SSO (20.11.)', () => {
      const el = modes(true, false);
      const text = el.textContent ?? '';

      expect(el.querySelector('.keycloak-button .button-title')?.textContent?.trim()).toBe(`Mit ${ORGANISATION.name} anmelden`);
      expect(text).not.toMatch(/Keycloak|SSO|Selbstregistrierung|Beta-Account/);
      expect(text).toContain('Noch kein Konto?');
    });

    // 20.11.: ein Zwischenschritt weniger fuer Mitglieder, Einladungskonten behalten ihren Weg
    describe('zwei Wege über den Realm', () => {
      let fenster: { location: { href: string } };

      beforeEach(() => {
        fenster = { location: { href: '' } };
        component.fenster = fenster as unknown as Pick<Window, 'location'>;
        component.returnUrl = '/fangkorb';
      });

      afterEach(() => sessionStorage.removeItem('loginReturnUrl'));

      it('Hauptknopf geht mit weg=netzbegruenung gleich zur Netzbegrünung', () => {
        const el = modes(true, false);

        (el.querySelector('.keycloak-button') as HTMLButtonElement).click();

        expect(fenster.location.href).toBe(`${environment.baseUrl}/api/auth/login/keycloak?weg=netzbegruenung&returnUrl=%2Ffangkorb`);
      });

      it('erklärt beide Knöpfe mit einer Unterzeile (01.12.)', () => {
        const el = modes(true, false);
        const unterzeile = (sel: string) => el.querySelector(`${sel} .button-unterzeile`)?.textContent?.trim();

        expect(unterzeile('.keycloak-button')).toBe('für Vereinsmitglieder');
        expect(unterzeile('.einladungskonto-button')).toBe('per Einladung dabei? Dann hier');
      });

      it('„Mit Einladungskonto anmelden“ führt ohne weg zur Anmeldeseite des Realms', () => {
        const el = modes(true, false);
        const knopf = el.querySelector('.einladungskonto-button') as HTMLButtonElement;

        expect(knopf.type).toBe('button');
        expect(knopf.querySelector('.button-title')?.textContent?.trim()).toBe('Mit Einladungskonto anmelden');
        expect(el.textContent).not.toContain('Eingeladen?');

        knopf.click();

        expect(fenster.location.href).toBe(`${environment.baseUrl}/api/auth/login/keycloak?returnUrl=%2Ffangkorb`);
      });

      // Sebastian 20.12.2026: „A aber Netzbegrünung und Direkt-Login gleichwertig“, „Aber auch oben
      // zwei Kacheln nebeneinander“
      it('zeigt beide Wege als gleichwertige Kacheln nebeneinander, keiner gefüllt', () => {
        const el = modes(true, false);
        const knoepfe = Array.from(el.querySelectorAll('.realm-wege button')) as HTMLButtonElement[];

        expect(knoepfe.length).toBe(2);
        expect(knoepfe[0].classList).toContain('keycloak-button');
        expect(knoepfe[1].classList).toContain('einladungskonto-button');
        knoepfe.forEach((k) => {
          expect(k.classList).toContain('weg-karte');
          expect(k.classList).toContain('hover-karte');
          expect(k.hasAttribute('mat-flat-button')).toBeFalse();
          expect(k.hasAttribute('mat-stroked-button')).toBeFalse();
        });
      });

      // 16.12.2026: Mit Einladungskonto bei der Netzbegrünung gibt es keinen Weg zurück; seit
      // 20.12.2026 sagt es die Unterzeile der Einladungskonto-Kachel, kein Satz zwischen den Knöpfen
      it('sagt Eingeladenen in der Unterzeile der Einladungskonto-Kachel, dass sie hier richtig sind', () => {
        const el = modes(true, false);
        const hinweis = el.querySelector('[data-testid="einladungskonto-hinweis"]') as HTMLElement;
        const knopf = el.querySelector('.einladungskonto-button') as HTMLButtonElement;

        expect(hinweis.textContent?.trim()).toBe('per Einladung dabei? Dann hier');
        expect(knopf.contains(hinweis)).toBeTrue();
        // Teil des zugänglichen Namens der Kachel
        expect(knopf.textContent).toContain('Mit Einladungskonto anmelden');
        expect(el.querySelector('.realm-wege > p')).toBeNull();
      });

      it('zeigt den Satz für Eingeladene nicht, wenn der Realm aus ist (Dev-Stack)', () => {
        const el = modes(false, true);

        expect(el.querySelector('[data-testid="einladungskonto-hinweis"]')).toBeNull();
      });

      it('zeigt ohne Rückkehr mit Fehler keine Meldung „Anmeldung abgebrochen“', () => {
        const el = modes(true, false);

        expect(el.querySelector('[data-testid="anmeldung-abgebrochen"]')).toBeNull();
      });

      it('zeigt den Weg für Einladungskonten nicht, wenn der Realm aus ist (Dev-Stack)', () => {
        const el = modes(false, true);

        expect(el.querySelector('.einladungskonto-button')).toBeNull();
      });
    });

    it('zeigt ohne Ziel aus "Antworten" keinen Grund', () => {
      const el = modes(true, false);

      expect(el.querySelector('.anmeldegrund')).toBeNull();
    });
  });
});

// 16.12.2026: Kommt die Anmeldung über den Realm mit Fehler zurück (Abbruch, abgelaufen),
// schickt der BFF auf /login?anmeldung=abgebrochen statt eine Fehlerseite zu zeigen.
describe('LoginSelectorComponent nach abgebrochener Anmeldung', () => {
  async function erzeugen(queryParams: Record<string, string>): Promise<HTMLElement> {
    await TestBed.configureTestingModule({
      imports: [LoginSelectorComponent, HttpClientTestingModule, BrowserAnimationsModule],
      providers: [
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate'), url: '/login', ...ROUTER_FUER_LINKS } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParams }, params: of({}), queryParams: of(queryParams) } },
        { provide: FunktionenService, useValue: { an: () => signal(false).asReadonly() } }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(LoginSelectorComponent);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController).expectOne(r => r.url.endsWith('/api/auth/modes'))
      .flush({ keycloakEnabled: true, managedAuthEnabled: false });
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('meldet den Abbruch kurz und nennt den Weg für Eingeladene', async () => {
    const el = await erzeugen({ anmeldung: 'abgebrochen' });
    const meldung = el.querySelector('[data-testid="anmeldung-abgebrochen"]') as HTMLElement;

    expect(EINLADUNGSKONTO_HINWEIS.abgebrochenTitel).toBe('Anmeldung abgebrochen');
    expect(meldung.textContent).toContain('Anmeldung abgebrochen');
    expect(meldung.textContent).toContain('Per Einladung dabei? Dann nimm „Mit Einladungskonto anmelden“.');
    expect(meldung.getAttribute('role')).toBe('alert');
    expect(meldung.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
    // im Block „Ich habe ein Konto“ über den Anmeldewegen; der Grüne-Netz-Kasten bleibt das Erste
    const block = el.querySelector('section.mit-konto') as HTMLElement;
    expect(block.contains(meldung)).toBeTrue();
    expect(meldung.compareDocumentPosition(block.querySelector('.login-options')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(el.querySelector('.component-box')!.firstElementChild?.getAttribute('data-testid')).toBe('nicht-gruenes-netz');
  });

  it('zeigt bei anderen Werten nichts', async () => {
    const el = await erzeugen({ anmeldung: 'x' });

    expect(el.querySelector('[data-testid="anmeldung-abgebrochen"]')).toBeNull();
    expect(el.querySelector('[data-testid="anmeldung-fehler"]')).toBeNull();
  });

  it('meldet einen anderen Fehler mit eigenem kurzen Text, ohne den Abbruch-Text', async () => {
    const el = await erzeugen({ anmeldung: 'fehler' });
    const meldung = el.querySelector('[data-testid="anmeldung-fehler"]') as HTMLElement;

    expect(meldung.textContent).toContain(EINLADUNGSKONTO_HINWEIS.fehlerTitel);
    expect(meldung.textContent).toContain('Da ist beim Anmelden etwas schiefgegangen. Versuch es bitte gleich noch mal.');
    expect(meldung.getAttribute('role')).toBe('alert');
    expect(el.querySelector('[data-testid="anmeldung-abgebrochen"]')).toBeNull();
  });
});

describe('LoginSelectorComponent nach "Antworten" (#600)', () => {
  afterEach(() => sessionStorage.removeItem('loginReturnUrl'));

  it('sagt oben, wozu die Anmeldung nötig ist', async () => {
    await TestBed.configureTestingModule({
      imports: [LoginSelectorComponent, HttpClientTestingModule, BrowserAnimationsModule],
      providers: [
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate'), url: '/login', ...ROUTER_FUER_LINKS } },
        { provide: ActivatedRoute, useValue: {
          snapshot: { queryParams: { returnUrl: '/workflow/add-commentary?aussage=f6efb534-ee3a-4969-b8b8-2f1f9b9bb95d' } },
          params: of({}),
          queryParams: of({})
        } }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(LoginSelectorComponent);
    fixture.detectChanges();

    const grund: HTMLElement | null = fixture.nativeElement.querySelector('.anmeldegrund');
    expect(grund?.textContent?.trim()).toBe('Zum Beantworten melde dich an.');
    // Der Grund steht ueber den Anmeldewegen und dem Hinweis zum Konto
    expect(fixture.nativeElement.querySelector('.component-box').firstElementChild).toBe(grund);
  });
});

// Vorläufige juristische Einschätzung 26.11.2026, Punkt a: hinter dem Schalter, Standard aus.
// Mit echtem Router, damit der Link „Datenschutz“ seine Adresse bekommt.
describe('LoginSelectorComponent: Vertrauenszeile (Basisfunktion)', () => {
  let fixture: ComponentFixture<LoginSelectorComponent>;
  let gefragt: string[];

  beforeEach(async () => {
    gefragt = [];
    await TestBed.configureTestingModule({
      imports: [LoginSelectorComponent, HttpClientTestingModule, BrowserAnimationsModule],
      providers: [
        provideRouter([]),
        // Alle Schalter aus: die Vertrauenszeile steht trotzdem
        { provide: FunktionenService, useValue: {
          an: (name: string) => { gefragt.push(name); return signal(false).asReadonly(); }
        } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(LoginSelectorComponent);
    fixture.detectChanges();
  });

  function zeile(): HTMLElement | null {
    return fixture.nativeElement.querySelector('[data-testid="vertrauenszeile"]');
  }

  it('fragt keinen Schalter dafür (nur „Ausprobieren“ fragt probiermodus)', () => {
    expect(gefragt).toEqual(['probiermodus']);
  });

  it('steht ohne Schalter wörtlich da, mit Link „Datenschutz“', () => {
    const el = zeile()!;
    const link = el.querySelector('a') as HTMLAnchorElement;
    expect(VERTRAUENSZEILE).toBe(
      'Was du beiträgst, erscheint unter deinem Anzeigenamen. Wie viel du sonst mitmachst, sehen andere nicht, ' +
        'außer als Teil der Summe deiner Teams und, wenn du es selbst wählst, in der Rangliste oder mit deinen Teams an deinem Namen.',
    );
    // Wortlaut Jura vorläufig 26.11.: „… in der Rangliste. · Datenschutz“
    expect(el.textContent?.replace(/\s+/g, ' ').trim()).toBe(`${VERTRAUENSZEILE} · Datenschutz`);
    expect(link.textContent?.trim()).toBe('Datenschutz');
    expect(link.getAttribute('href')).toBe('/datenschutz');
  });

  it('gibt dem Link mindestens 24 px Zielfläche', () => {
    const link = zeile()!.querySelector('a') as HTMLAnchorElement;
    const rahmen = link.getBoundingClientRect();
    expect(rahmen.height).toBeGreaterThanOrEqual(24);
    expect(rahmen.width).toBeGreaterThanOrEqual(24);
  });

  it('unterstreicht den Link, damit er nicht nur an der Farbe erkennbar ist (WCAG 1.4.1)', () => {
    const link = zeile()!.querySelector('a') as HTMLAnchorElement;
    expect(getComputedStyle(link).textDecorationLine).toBe('underline');
  });

  // Entscheidung „Zwei klare Blöcke“ 01.12.: Wortlaut unverändert, nur klein ans Ende
  it('steht am Ende, unter den Anmeldewegen und „Noch kein Konto?“, auch solange sie laden', () => {
    const box: HTMLElement = fixture.nativeElement.querySelector('.component-box');
    const kinder = Array.from(box.children);
    expect(fixture.componentInstance.isLoading).toBeTrue();
    expect(box.lastElementChild).toBe(zeile());
    expect(kinder.indexOf(zeile()!)).toBeGreaterThan(kinder.indexOf(box.querySelector('.loading-container')!));
    expect(kinder.indexOf(zeile()!)).toBeGreaterThan(kinder.indexOf(box.querySelector('.konto-weg')!));
  });

  // 01.12.2026: viele versuchen es mit dem Login des Grünen Netzes der Partei
  // seit 01.12. als Kasten ganz oben, mit Titel und Unterzeile
  it('sagt ohne Schalter und als Erstes, dass das nicht das Grüne-Netz-Login ist', () => {
    const box: HTMLElement = fixture.nativeElement.querySelector('.component-box');
    const hinweis = box.querySelector('[data-testid="nicht-gruenes-netz"]') as HTMLElement;
    // ohne das Icon (Ligatur-Text, für Screenreader ausgeblendet)
    expect(hinweis.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(NICHT_GRUENES_NETZ).toEqual({
      titel: 'Nicht dein Grünes-Netz-Login',
      satz: 'Gut gesagt gehört zur Netzbegrünung e.V.',
    });
    expect(hinweis.querySelector('.nicht-gruenes-netz-titel')?.textContent?.trim()).toBe(NICHT_GRUENES_NETZ.titel);
    expect(hinweis.querySelector('.nicht-gruenes-netz-satz')?.textContent?.trim()).toBe(NICHT_GRUENES_NETZ.satz);
    expect(hinweis.getAttribute('role')).toBe('note');
    // ohne Grund aus „Antworten“ das erste Element der Seite
    expect(box.firstElementChild).toBe(hinweis);
  });
});

// UX-Review 26.11.2026, Befund 4: mit ?k=bdk zuerst der Teamlink vom Stand, nur mit Schalter k_begruessung
describe('LoginSelectorComponent: Hinweis für die BDK', () => {
  let fixture: ComponentFixture<LoginSelectorComponent>;
  let kBegruessung: WritableSignal<boolean>;

  function starten(wort: string | null): void {
    kBegruessung = signal(true);
    TestBed.configureTestingModule({
      imports: [LoginSelectorComponent, HttpClientTestingModule, BrowserAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: KampagnenwortService, useValue: { wort } },
        { provide: FunktionenService, useValue: {
          an: (name: string) => (name === 'k_begruessung' ? kBegruessung.asReadonly() : signal(false).asReadonly())
        } }
      ]
    });
    fixture = TestBed.createComponent(LoginSelectorComponent);
    fixture.detectChanges();
  }

  function hinweis(): HTMLElement | null {
    return fixture.nativeElement.querySelector('[data-testid="bdk-hinweis"]');
  }

  it('steht mit ?k=bdk zuerst unter „Noch kein Konto?“', () => {
    starten('bdk');
    const el = hinweis()!;
    expect(el.textContent).toContain('Auf der BDK?');
    expect(el.textContent).toContain(
      'Am Stand der Netzbegrünung im CityCube bekommst du einen Teamlink, damit legst du dein Konto in einer Minute an.',
    );
    expect(BDK_KONTO_HINWEIS.titel).toBe('Auf der BDK?');
    expect(fixture.nativeElement.querySelector('#konto-weg-titel').nextElementSibling).toBe(el);
  });

  it('fehlt mit Schalter k_begruessung aus, und kommt ohne Neuladen nach', () => {
    starten('bdk');
    kBegruessung.set(false);
    fixture.detectChanges();
    expect(hinweis()).toBeNull();
    kBegruessung.set(true);
    fixture.detectChanges();
    expect(hinweis()).not.toBeNull();
  });

  it('fehlt ohne Kampagnenwort und bei anderen Wörtern', () => {
    starten(null);
    expect(hinweis()).toBeNull();
    TestBed.resetTestingModule();
    starten('sticker');
    expect(hinweis()).toBeNull();
  });
});

// Sebastian 09.12.: „Ausprobieren nicht so prominent mobil. Nur auf der Anmelden-Seite.“
describe('LoginSelectorComponent: Ausprobieren unter „Noch kein Konto?“', () => {
  let fixture: ComponentFixture<LoginSelectorComponent>;
  let probiermodus: WritableSignal<boolean>;

  function starten(wort: string | null = null): void {
    TestBed.configureTestingModule({
      imports: [LoginSelectorComponent, HttpClientTestingModule, BrowserAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: KampagnenwortService, useValue: { wort } },
        { provide: FunktionenService, useValue: {
          an: (name: string) => (name === 'probiermodus' ? probiermodus.asReadonly() : signal(true).asReadonly())
        } }
      ]
    });
    fixture = TestBed.createComponent(LoginSelectorComponent);
    fixture.detectChanges();
  }

  function weg(): HTMLAnchorElement | null {
    return fixture.nativeElement.querySelector('[data-testid="probe-weg"]');
  }

  beforeEach(() => (probiermodus = signal(true)));

  it('führt mit Schalter probiermodus zum Probiermodus, mit dem Wort der Probe', () => {
    starten();
    const link = weg()!;
    expect(link.getAttribute('href')).toBe('/probieren');
    expect(link.textContent!.trim()).toBe(PROBE_TEXTE.knopf);
  });

  it('steht klein unter den zwei Wegen, vor „Mitglied werden“ (15.12.2026)', () => {
    starten();
    const links = fixture.nativeElement.querySelectorAll('#noch-kein-konto .konto-wege + .neben-wege a');
    expect(links.length).toBe(2);
    expect(links[0]).toBe(weg());
  });

  it('steht auch, solange die Anmeldewege laden', () => {
    starten();
    expect(fixture.componentInstance.isLoading).toBeTrue();
    expect(weg()).not.toBeNull();
  });

  it('fehlt mit Schalter aus, und kommt ohne Neuladen nach', () => {
    starten();
    probiermodus.set(false);
    fixture.detectChanges();
    expect(weg()).toBeNull();
    probiermodus.set(true);
    fixture.detectChanges();
    expect(weg()).not.toBeNull();
  });
});
