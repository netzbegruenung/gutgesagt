import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject } from 'rxjs';

import { HauptnavigationComponent, NavModus, oeffnetTastatur } from './hauptnavigation.component';
import { fangkorbZusatz } from './fangkorb-neu.service';
import { AuthService, UserInfo } from '../../../auth/auth.service';
import { NavigationService } from '../../../services/navigation.service';
import { BesuchResponse, UsageTrackingService } from '../../../services/usage-tracking.service';
import { SeitLetztemBesuchService } from '../../../seit-letztem-besuch/seit-letztem-besuch.service';
import { LeerComponent } from '../../../testing/routen-ohne-waechter';
import { FortschrittStandService } from '../../../fortschritt/fortschritt-navigation';
import { BuehneService } from '../../buehne/buehne.service';
import { RichtungService } from '../../../wegweiser/richtung.service';
import { signal } from '@angular/core';

const ANGEMELDET: UserInfo = { isAuthenticated: true, userId: 'u1', userName: 'Kim', claims: null };
const BESUCHER: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null };

/**
 * Navigation Variante 3 (Sebastian 22.11.2026): untere Leiste am Handy, dieselben Ziele
 * im Kopf am Desktop. Messlatte Barrierefreiheit vom Designwichtel: Ziele >= 48 px,
 * aria-current, aria-haspopup, Zähler im zugänglichen Namen, Platz unter dem Inhalt,
 * Leiste weicht der Tastatur.
 */
describe('HauptnavigationComponent', () => {
  let fixture: ComponentFixture<HauptnavigationComponent>;
  let router: Router;
  let navigation: jasmine.SpyObj<NavigationService>;
  let person$: BehaviorSubject<UserInfo | null>;
  let besuch$: BehaviorSubject<BesuchResponse | null>;
  let punkte$: BehaviorSubject<number | null>;
  let neuerMeilenstein$: BehaviorSubject<boolean>;
  let fortschritt: { punkte$: BehaviorSubject<number | null>; neuerMeilenstein$: BehaviorSubject<boolean>; aktualisieren: jasmine.Spy };

  beforeEach(async () => {
    person$ = new BehaviorSubject<UserInfo | null>(ANGEMELDET);
    besuch$ = new BehaviorSubject<BesuchResponse | null>(null);
    punkte$ = new BehaviorSubject<number | null>(null);
    neuerMeilenstein$ = new BehaviorSubject<boolean>(false);
    fortschritt = { punkte$, neuerMeilenstein$, aktualisieren: jasmine.createSpy('aktualisieren') };
    navigation = jasmine.createSpyObj('NavigationService', ['navigateHome', 'navigiereZu']);
    navigation.navigateHome.and.resolveTo();
    navigation.navigiereZu.and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [HauptnavigationComponent],
      providers: [
        provideRouter(
          ['search', 'result', 'einwerfen', 'fangkorb', 'contributions', 'fortschritt', 'hier-fehlt-eine-antwort'].map((path) => ({
            path,
            component: LeerComponent,
          })),
        ),
        provideNoopAnimations(),
        { provide: AuthService, useValue: { userInfo$: person$.asObservable() } },
        { provide: UsageTrackingService, useValue: { besuchStand$: besuch$ } },
        { provide: NavigationService, useValue: navigation },
        { provide: FortschrittStandService, useValue: fortschritt },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
  });

  afterEach(() => fixture?.destroy());

  function bauen(modus: NavModus): void {
    fixture = TestBed.createComponent(HauptnavigationComponent);
    fixture.componentInstance.modus = modus;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  function oeffnen(url: string): void {
    router.navigateByUrl(url);
    tick();
    fixture.detectChanges();
  }

  function ziele(): HTMLElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('.ziel')) as HTMLElement[];
  }

  /** Sichtbarer Text der Ziele, ohne die Zusaetze fuer Screenreader. */
  function texte(): string[] {
    return ziele().map((z) => {
      const kopie = z.querySelector('.ziel-text')!.cloneNode(true) as HTMLElement;
      kopie.querySelectorAll('.visually-hidden').forEach((e) => e.remove());
      return kopie.textContent!.trim();
    });
  }

  /** Bildschirmtastatur offen: Der sichtbare Ausschnitt ist 300 px niedriger als das Fenster. */
  function tastaturEmulieren(offen: boolean): void {
    spyOnProperty(window, 'visualViewport', 'get').and.returnValue({
      height: window.innerHeight - (offen ? 300 : 0),
      scale: 1,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    } as unknown as VisualViewport);
  }

  function ziel(id: string): HTMLElement {
    return fixture.nativeElement.querySelector(`[data-ziel="${id}"]`) as HTMLElement;
  }

  describe('Leiste am Handy', () => {
    it('zeigt angemeldet Suchen, Fangkorb, Meine, Fortschritt und Mehr, jedes mit Icon und Text', () => {
      bauen('leiste');

      // Einwerfen ist seit 01.12. kein Ziel mehr: Knopf im Fangkorb, Beitragen-Seite, /einwerfen
      expect(texte()).toEqual(['Suchen', 'Fundstücke', 'Meine', 'Fortschritt', 'Mehr']);
      expect(ziel('einwerfen')).toBeNull();
      // „Meine“ allein waere mehrdeutig: Screenreader hoeren „Meine Antworten“ (2.5.3 bleibt erfuellt)
      expect(ziel('meine').textContent!.replace(/\s+/g, ' ')).toContain('Meine Antworten');
      for (const z of ziele()) {
        expect(z.querySelector('mat-icon')!.getAttribute('aria-hidden')).toBe('true');
      }
      expect(fixture.nativeElement.querySelector('nav')!.getAttribute('aria-label')).toBe('Hauptnavigation');
    });

    it('hat Ziele von mindestens 48 x 48 px und steht fest am unteren Rand', () => {
      bauen('leiste');

      for (const z of ziele()) {
        const r = z.getBoundingClientRect();
        expect(r.height).withContext(z.textContent!).toBeGreaterThanOrEqual(48);
        expect(r.width).withContext(z.textContent!).toBeGreaterThanOrEqual(48);
      }
      expect(getComputedStyle(fixture.nativeElement).position).toBe('fixed');
    });

    it('zeigt Besuchern eine reduzierte Leiste: Suchen, Hilfe, Mehr', () => {
      person$.next(BESUCHER);
      bauen('leiste');

      expect(texte()).toEqual(['Suchen', 'Hilfe', 'Mehr']);
      expect(ziel('fangkorb')).toBeNull();
    });

    it('meldet ihre Hoehe als --unterleiste-hoehe und nimmt sie beim Abbau wieder weg', () => {
      bauen('leiste');
      const wert = () => document.documentElement.style.getPropertyValue('--unterleiste-hoehe');

      expect(parseInt(wert(), 10)).toBeGreaterThanOrEqual(64);
      fixture.destroy();
      expect(wert()).toBe('');
    });

    it('weicht der Bildschirmtastatur: versteckt bei Fokus in einem Textfeld, danach wieder da', () => {
      tastaturEmulieren(true);
      bauen('leiste');
      const feld = document.createElement('input');
      document.body.appendChild(feld);
      try {
        feld.focus();
        fixture.detectChanges();
        expect(fixture.nativeElement.classList).toContain('versteckt');
        expect(getComputedStyle(fixture.nativeElement).visibility).toBe('hidden');
        // Formular-Leiste und FAB ruecken dann bis ganz nach unten
        expect(document.documentElement.style.getPropertyValue('--unterleiste-sichtbar')).toBe('0px');

        feld.blur();
        fixture.detectChanges();
        expect(fixture.nativeElement.classList).not.toContain('versteckt');
      } finally {
        feld.remove();
      }
    });

    it('bleibt stehen, wenn ein Textfeld ohne Bildschirmtastatur den Fokus hat', () => {
      tastaturEmulieren(false);
      bauen('leiste');
      const feld = document.createElement('input');
      document.body.appendChild(feld);
      try {
        feld.focus();
        fixture.detectChanges();
        expect(fixture.nativeElement.classList).not.toContain('versteckt');
      } finally {
        feld.remove();
      }
    });
  });

  describe('aktives Ziel', () => {
    it('setzt aria-current="page" am Ziel der Seite, und nur dort', fakeAsync(() => {
      bauen('leiste');
      oeffnen('/contributions?tab=einwuerfe');

      expect(ziel('meine').getAttribute('aria-current')).toBe('page');
      expect(ziel('meine').classList).toContain('ziel--aktiv');
      expect(fixture.nativeElement.querySelectorAll('[aria-current]').length).toBe(1);
    }));

    it('zaehlt die Treffer zum Suchen', fakeAsync(() => {
      bauen('kopf');
      oeffnen('/result?searchQuery=Wind');

      expect(ziel('suchen').getAttribute('aria-current')).toBe('page');
    }));

    it('zaehlt Einwerfen zum Fangkorb', fakeAsync(() => {
      bauen('leiste');
      oeffnen('/einwerfen');

      expect(ziel('fangkorb').getAttribute('aria-current')).toBe('page');
    }));

    it('hebt "Mehr" hervor, wenn die Seite darunter steht', fakeAsync(() => {
      bauen('leiste');
      oeffnen('/hier-fehlt-eine-antwort');

      expect(ziel('mehr').classList).toContain('ziel--aktiv');
      expect(fixture.nativeElement.querySelector('[aria-current]')).toBeNull();
    }));
  });

  // Sebastian 15.12.2026: schlicht statt Kachel; weiter ohne Farbe erkennbar (WCAG 1.4.1)
  describe('aktives Ziel im Kopf am Desktop', () => {
    it('zeigt Strich und fette Schrift ohne Kachel, die übrigen normal', fakeAsync(() => {
      bauen('kopf');
      oeffnen('/contributions');
      const aktiv = getComputedStyle(ziel('meine'));

      expect(aktiv.fontWeight).toBe('600');
      expect(aktiv.boxShadow).toBe('none');
      expect(aktiv.backgroundColor).toBe('rgba(0, 0, 0, 0)');
      expect(getComputedStyle(ziel('meine'), '::after').borderBottomWidth).toBe('2px');
      for (const id of ['suchen', 'fangkorb', 'fortschritt', 'mehr']) {
        expect(getComputedStyle(ziel(id)).fontWeight).withContext(id).toBe('400');
        expect(getComputedStyle(ziel(id), '::after').content).withContext(id).toBe('none');
      }
    }));

    it('springt beim Seitenwechsel nicht: jedes Ziel ist aktiv so breit wie sonst', fakeAsync(() => {
      bauen('kopf');
      // Ersatzschrift mit echtem Fett: Fett ist dort breiter, PTSans setzt Chromium gleich breit
      fixture.nativeElement.style.fontFamily = 'Arial, sans-serif';
      const breiten = () => ziele().map((z) => z.getBoundingClientRect().width);
      oeffnen('/search');
      const vorher = breiten();

      for (const seite of ['/fangkorb', '/contributions', '/fortschritt', '/hier-fehlt-eine-antwort']) {
        oeffnen(seite);
        breiten().forEach((breite, i) => expect(breite).withContext(`${seite}, Ziel ${i}`).toBeCloseTo(vorher[i], 1));
      }
    }));
  });

  describe('Navigieren', () => {
    it('fuehrt ueber den NavigationService, damit offene Saetze gespeichert werden', () => {
      bauen('leiste');

      ziel('fangkorb').click();
      ziel('suchen').click();

      expect(navigation.navigiereZu).toHaveBeenCalledOnceWith('/fangkorb');
      expect(navigation.navigateHome).toHaveBeenCalledTimes(1);
    });

    it('laesst Strg-Klick als normalen Link durch (neuer Tab)', () => {
      bauen('kopf');
      const klick = new MouseEvent('click', { ctrlKey: true, cancelable: true, bubbles: true });
      // Den neuen Tab selbst verhindert der Test, nicht die Komponente
      document.addEventListener('click', (e) => e.preventDefault(), { once: true });

      ziel('meine').dispatchEvent(klick);

      expect(navigation.navigiereZu).not.toHaveBeenCalled();
    });
  });

  describe('Mehr', () => {
    async function mehrOeffnen(): Promise<string[]> {
      ziel('mehr').click();
      fixture.detectChanges();
      await fixture.whenStable();
      return Array.from(document.querySelectorAll('.mehr-menue [mat-menu-item]')).map((e) =>
        e.textContent!.replace(/\s+/g, ' ').trim(),
      );
    }

    it('ist ein Menue-Knopf mit aria-haspopup="menu"', () => {
      bauen('leiste');
      expect(ziel('mehr').tagName).toBe('BUTTON');
      expect(ziel('mehr').getAttribute('aria-haspopup')).toBe('menu');
    });

    it('enthaelt am Handy denselben Inhalt wie am Desktop', async () => {
      bauen('leiste');
      const handy = await mehrOeffnen();
      fixture.destroy();
      document.querySelectorAll('.cdk-overlay-container').forEach((e) => (e.innerHTML = ''));

      bauen('kopf');
      expect(await mehrOeffnen()).toEqual(handy);
      expect(handy.length).toBe(5);
    });

    it('öffnet unter „Rundgänge“ die Hilfe bei der Liste aller Rundgänge (07.12.2026)', async () => {
      bauen('leiste');
      await mehrOeffnen();

      (Array.from(document.querySelectorAll('.mehr-menue .mehr-eintrag')) as HTMLElement[])
        .find((e) => e.textContent!.includes('Rundgänge'))!
        .click();

      const dialog = TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>;
      expect(dialog.open).toHaveBeenCalledWith(jasmine.anything(), jasmine.objectContaining({ data: { abschnitt: 'rundgaenge' } }));
    });

    it('zeigt Admins den Admin-Eintrag, anderen nicht', async () => {
      bauen('leiste');
      expect((await mehrOeffnen()).some((t) => t.includes('Admin'))).toBeFalse();
    });
  });

  describe('Zaehler am Fangkorb', () => {
    function zaehler(): HTMLElement | null {
      return ziel('fangkorb').querySelector('.zaehler');
    }

    it('zeigt neue Einwuerfe seit dem letzten Besuch, im zugaenglichen Namen und stumm als Kreis', () => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 3 });
      bauen('leiste');

      expect(zaehler()!.textContent!.trim()).toBe('3');
      expect(zaehler()!.getAttribute('aria-hidden')).toBe('true');
      expect(ziel('fangkorb').querySelector('.visually-hidden')!.textContent).toBe(', 3 neue Fundstücke');
    });

    it('steht im Kopf hinter dem Wort, nicht auf dem Icon (Design-Review 17.12.2026, 1.5)', () => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 3 });
      bauen('kopf');

      expect(zaehler()!.textContent!.trim()).toBe('3');
      expect(ziel('fangkorb').querySelector('.ziel-icon-rahmen .zaehler')).toBeNull();
      expect(ziel('fangkorb').querySelector('.ziel-text + .zaehler')).not.toBeNull();
    });

    it('zeigt ohne Neues nichts', () => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 0 });
      bauen('kopf');

      expect(zaehler()).toBeNull();
      expect(ziel('fangkorb').querySelector('.visually-hidden')!.textContent).toBe('');
    });

    it('verschwindet, sobald der Fangkorb offen war', fakeAsync(() => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 2 });
      bauen('leiste');
      expect(zaehler()).not.toBeNull();

      oeffnen('/fangkorb');

      expect(zaehler()).toBeNull();
      // Die Kachel auf der Startseite verschwindet weiter nur nach ihrem eigenen Klick
      expect(TestBed.inject(SeitLetztemBesuchService).erledigt$.value.has('einwuerfe')).toBeFalse();
    }));
  });

  describe('Zeichen leise auf der Bühne', () => {
    it('zeigt Zähler und Punkt nicht, solange eine andere Stimme spricht, und nicht auf dem Kernweg', fakeAsync(() => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 2, antworten_auf_eigene_aussagen: 1 });
      bauen('leiste');
      const zeichen = (): number => fixture.nativeElement.querySelectorAll('.zaehler, .punkt').length;
      expect(zeichen()).toBe(2);

      const buehne = TestBed.inject(BuehneService);
      buehne.melden('seit-letztem-besuch', 'eigenes');
      fixture.detectChanges();
      expect(zeichen()).toBe(0);
      // Der zugängliche Name nennt das Neue weiter
      expect(ziel('fangkorb').querySelector('.visually-hidden')!.textContent).toBe(', 2 neue Fundstücke');
      buehne.abmelden('seit-letztem-besuch');
      fixture.detectChanges();
      expect(zeichen()).toBe(2);

      oeffnen('/result?searchQuery=x');
      expect(zeichen()).toBe(0);
    }));
  });

  describe('Punkt an „Meine“ (#760)', () => {
    function punkt(): HTMLElement | null {
      return ziel('meine').querySelector('[data-testid="antworten-punkt"]');
    }

    it('zeigt neue Antworten auf eigene Aussagen als Punkt, im zugänglichen Namen als Text', () => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 2 });
      bauen('leiste');

      expect(punkt()!.getAttribute('aria-hidden')).toBe('true');
      expect(ziel('meine').textContent).toContain('neue Antworten auf deine Aussagen');
    });

    it('zeigt auch Echo und Danke als Punkt, im zugänglichen Namen benannt (ux-offen RK 3)', () => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 0, neu_oeffentlich_gepostet: 2 });
      bauen('leiste');
      expect(punkt()).not.toBeNull();
      expect(ziel('meine').textContent).toContain('deine Beiträge wurden öffentlich gepostet');
      expect(ziel('meine').textContent).not.toContain('neue Antworten');

      besuch$.next({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 1, neu_danke: 1 });
      fixture.detectChanges();
      expect(punkt()).not.toBeNull();
      expect(ziel('meine').textContent).toContain('neue Antworten auf deine Aussagen, neues Danke für deine Beiträge');
    });

    it('zeigt ohne Schalter (null) und ohne Neues nichts', () => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: null, neu_oeffentlich_gepostet: null, neu_danke: null });
      bauen('kopf');
      expect(punkt()).toBeNull();
      expect(ziel('meine').textContent).not.toContain('neue Antworten');

      besuch$.next({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 0 });
      fixture.detectChanges();
      expect(punkt()).toBeNull();
    });

    it('verschwindet, sobald Meine Antworten offen war', fakeAsync(() => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 1 });
      bauen('leiste');
      expect(punkt()).not.toBeNull();

      oeffnen('/fangkorb');
      expect(punkt()).not.toBeNull();

      oeffnen('/contributions');

      expect(punkt()).toBeNull();
    }));

    it('kommt nach einem Kontowechsel mit neuem Besuchsstand wieder', fakeAsync(() => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 1 });
      bauen('leiste');
      oeffnen('/contributions');
      expect(punkt()).toBeNull();

      person$.next({ ...ANGEMELDET, userId: 'anderes-konto' });
      besuch$.next({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 2 });
      fixture.detectChanges();

      expect(punkt()).not.toBeNull();
    }));
  });

  describe('Fortschritt (Sebastian 01.12.)', () => {
    function abzeichen(): HTMLElement | null {
      return ziel('fortschritt').querySelector('[data-testid="punkte-abzeichen"]');
    }
    function meilensteinPunkt(): HTMLElement | null {
      return ziel('fortschritt').querySelector('[data-testid="meilenstein-punkt"]');
    }

    it('steht immer da, ohne neuen Meilenstein ohne Punkt', () => {
      bauen('leiste');

      expect(ziel('fortschritt').getAttribute('href')).toBe('/fortschritt');
      expect(abzeichen()).toBeNull();
      expect(meilensteinPunkt()).toBeNull();
    });

    it('zeigt keine Punktzahl am Eintrag, auch nicht vorgelesen („sieht aus wie Notifications“)', () => {
      punkte$.next(42);
      bauen('kopf');
      expect(abzeichen()).toBeNull();
      expect(ziel('fortschritt').querySelector('.zaehler')).toBeNull();
      expect(ziel('fortschritt').textContent).not.toContain('42');
    });

    it('auch in der Leiste am Handy keine Punktzahl', () => {
      punkte$.next(42);
      bauen('leiste');
      expect(ziel('fortschritt').querySelector('.zaehler')).toBeNull();
      expect(ziel('fortschritt').textContent).not.toContain('Punkte');
    });

    it('zeigt einen neuen Meilenstein als Punkt und sagt „neuer Meilenstein“', () => {
      punkte$.next(3);
      neuerMeilenstein$.next(true);
      bauen('leiste');

      expect(meilensteinPunkt()!.getAttribute('aria-hidden')).toBe('true');
      expect(ziel('fortschritt').textContent).toContain('neuer Meilenstein');

      neuerMeilenstein$.next(false);
      fixture.detectChanges();
      expect(meilensteinPunkt()).toBeNull();
    });

    it('fragt den Stand beim Seitenwechsel nach, nur angemeldet', fakeAsync(() => {
      bauen('leiste');
      oeffnen('/fangkorb');
      expect(fortschritt.aktualisieren).toHaveBeenCalled();

      fortschritt.aktualisieren.calls.reset();
      person$.next(BESUCHER);
      fixture.detectChanges();
      oeffnen('/search');
      expect(fortschritt.aktualisieren).not.toHaveBeenCalled();
    }));
  });
});

describe('oeffnetTastatur', () => {
  it('erkennt Textfelder, nicht Knoepfe oder Haken', () => {
    const text = document.createElement('input');
    const haken = document.createElement('input');
    haken.type = 'checkbox';
    const editierbar = document.createElement('div');
    editierbar.contentEditable = 'true';
    document.body.appendChild(editierbar);

    expect(oeffnetTastatur(text)).toBeTrue();
    expect(oeffnetTastatur(document.createElement('textarea'))).toBeTrue();
    expect(oeffnetTastatur(editierbar)).toBeTrue();
    expect(oeffnetTastatur(haken)).toBeFalse();
    expect(oeffnetTastatur(document.createElement('button'))).toBeFalse();
    expect(oeffnetTastatur(null)).toBeFalse();
    editierbar.remove();
  });
});

describe('fangkorbZusatz', () => {
  it('nennt die Zahl in Ein- und Mehrzahl, ohne Neues nichts', () => {
    expect(fangkorbZusatz(0)).toBe('');
    expect(fangkorbZusatz(1)).toBe(', 1 neues Fundstück');
    expect(fangkorbZusatz(5)).toBe(', 5 neue Fundstücke');
  });
});

/** Wegweiser (Schalter start_einfach, Entwurf 17.12.2026): Die Navigation folgt den Richtungen. */
describe('HauptnavigationComponent mit Wegweiser', () => {
  let fixture: ComponentFixture<HauptnavigationComponent>;
  let router: Router;
  const nav = signal<ReadonlySet<string> | null>(new Set(['suchen']));
  const neu = signal<ReadonlySet<string>>(new Set());
  const geoeffnet = jasmine.createSpy('geoeffnet');
  const besuchWeg$ = new BehaviorSubject<BesuchResponse | null>(null);

  beforeEach(async () => {
    nav.set(new Set(['suchen']));
    neu.set(new Set());
    geoeffnet.calls.reset();
    besuchWeg$.next(null);
    await TestBed.configureTestingModule({
      imports: [HauptnavigationComponent],
      providers: [
        provideRouter(['search', 'fangkorb', 'contributions', 'fortschritt'].map((path) => ({ path, component: LeerComponent }))),
        provideNoopAnimations(),
        { provide: AuthService, useValue: { userInfo$: new BehaviorSubject<UserInfo | null>(ANGEMELDET).asObservable() } },
        { provide: UsageTrackingService, useValue: { besuchStand$: besuchWeg$ } },
        { provide: NavigationService, useValue: jasmine.createSpyObj('NavigationService', ['navigateHome', 'navigiereZu']) },
        {
          provide: FortschrittStandService,
          useValue: { punkte$: new BehaviorSubject(null), neuerMeilenstein$: new BehaviorSubject(false), aktualisieren: () => undefined },
        },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: RichtungService, useValue: { nav, neu, geoeffnet } },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(HauptnavigationComponent);
    fixture.componentInstance.modus = 'leiste';
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  const ziele = () => Array.from(fixture.nativeElement.querySelectorAll('a.ziel')).map((a) => (a as HTMLElement).getAttribute('data-ziel'));

  it('Finden: nur Suchen; Mitschreiben bringt Fundstücke und Meine mit Neu-Punkt und „neu“ im Namen', () => {
    expect(ziele()).toEqual(['suchen']);
    nav.set(new Set(['suchen', 'fangkorb', 'meine', 'beitragen']));
    neu.set(new Set(['fangkorb', 'meine', 'beitragen']));
    fixture.detectChanges();
    expect(ziele()).toEqual(['suchen', 'fangkorb', 'meine']);
    const punkte = fixture.nativeElement.querySelectorAll('[data-testid="nav-neu-punkt"]');
    expect(punkte.length).toBe(2);
    expect(punkte[0].classList).toContain('neu-punkt');
    expect((fixture.nativeElement.querySelector('[data-ziel="fangkorb"]') as HTMLElement).textContent).toContain(', neu');
    expect(fixture.nativeElement.querySelector('[data-ziel="fangkorb"]').getAttribute('data-rundgang')).toBe('fundstuecke');
  });

  it('die offene Seite steht auch ohne ihre Richtung da, und ihr Neu-Punkt erlischt', fakeAsync(() => {
    router.navigateByUrl('/fortschritt');
    tick();
    fixture.detectChanges();
    expect(ziele()).toEqual(['suchen', 'fortschritt']);
    expect(geoeffnet).toHaveBeenCalledWith('fortschritt');
  }));

  it('trägt „Fundstücke“ den Zähler, steht dort kein Neu-Punkt darüber', () => {
    besuchWeg$.next({ nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 3 });
    nav.set(new Set(['suchen', 'fangkorb', 'meine', 'beitragen']));
    neu.set(new Set(['fangkorb', 'meine']));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-ziel="fangkorb"] [data-testid="nav-neu-punkt"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-ziel="meine"] [data-testid="nav-neu-punkt"]')).not.toBeNull();
  });

  it('„, neu“ für Screenreader nur, wenn der Punkt sichtbar ist (Review #1088 Befund 11)', () => {
    nav.set(new Set(['suchen', 'fangkorb', 'meine', 'beitragen']));
    neu.set(new Set(['fangkorb', 'meine']));
    const buehne = TestBed.inject(BuehneService);
    buehne.melden('seit-letztem-besuch', 'eigenes');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="nav-neu-punkt"]')).toBeNull();
    expect((fixture.nativeElement.querySelector('[data-ziel="meine"]') as HTMLElement).textContent).not.toContain(', neu');
    buehne.abmelden('seit-letztem-besuch');
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('[data-ziel="meine"]') as HTMLElement).textContent).toContain(', neu');
  });

  it('ohne Schalter (nav null) alle Ziele wie bisher', () => {
    nav.set(null);
    fixture.detectChanges();
    expect(ziele()).toEqual(['suchen', 'fangkorb', 'meine', 'fortschritt']);
  });
});
