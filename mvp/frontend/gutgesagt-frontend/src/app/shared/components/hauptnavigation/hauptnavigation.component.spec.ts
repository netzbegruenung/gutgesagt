import { HaeppchenService } from '../../../services/haeppchen.service';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject, of } from 'rxjs';

import { HauptnavigationComponent, NavModus, oeffnetTastatur } from './hauptnavigation.component';
import { fangkorbZusatz } from './fangkorb-neu.service';
import { AuthService, UserInfo } from '../../../auth/auth.service';
import { NavigationService } from '../../../services/navigation.service';
import { BesuchResponse, UsageTrackingService } from '../../../services/usage-tracking.service';
import { SeitLetztemBesuchService } from '../../../seit-letztem-besuch/seit-letztem-besuch.service';
import { LeerComponent } from '../../../testing/routen-ohne-waechter';
import { FortschrittStandService } from '../../../fortschritt/fortschritt-navigation';

const ANGEMELDET: UserInfo = { isAuthenticated: true, userId: 'u1', userName: 'Kim', claims: null };
const BESUCHER: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null };

/**
 * Perlen-Navigation (v1.9.0, Sebastian 20.12.2026): untere Leiste am Handy, dieselben Perlen
 * im Kopf am Desktop, für alle von Anfang an: Finden · Üben · Mitschreiben · Profil (anonym
 * „Anmelden“). Messlatte Barrierefreiheit: Ziele >= 48 px, aria-current, aria-haspopup,
 * Zähler im zugänglichen Namen, Platz unter dem Inhalt, Leiste weicht der Tastatur.
 */
describe('HauptnavigationComponent', () => {
  let fixture: ComponentFixture<HauptnavigationComponent>;
  let router: Router;
  let navigation: jasmine.SpyObj<NavigationService>;
  let person$: BehaviorSubject<UserInfo | null>;
  let besuch$: BehaviorSubject<BesuchResponse | null>;
  let punkte$: BehaviorSubject<number | null>;
  let neuerMeilenstein$: BehaviorSubject<boolean>;
  let fortschritt: {
    punkte$: BehaviorSubject<number | null>;
    level$: BehaviorSubject<null>;
    neuerMeilenstein$: BehaviorSubject<boolean>;
    aktualisieren: jasmine.Spy;
  };

  beforeEach(async () => {
    person$ = new BehaviorSubject<UserInfo | null>(ANGEMELDET);
    besuch$ = new BehaviorSubject<BesuchResponse | null>(null);
    punkte$ = new BehaviorSubject<number | null>(null);
    neuerMeilenstein$ = new BehaviorSubject<boolean>(false);
    fortschritt = { punkte$, level$: new BehaviorSubject<null>(null), neuerMeilenstein$, aktualisieren: jasmine.createSpy('aktualisieren') };
    navigation = jasmine.createSpyObj('NavigationService', ['navigateHome', 'navigiereZu']);
    navigation.navigateHome.and.resolveTo();
    navigation.navigiereZu.and.resolveTo();

    await TestBed.configureTestingModule({
      imports: [HauptnavigationComponent],
      providers: [
        provideRouter(
          ['search', 'result', 'mitschreiben', 'einwerfen', 'fangkorb', 'contributions', 'ueben', 'haeppchen', 'fortschritt', 'hier-fehlt-eine-antwort', 'sortieren', 'login'].map((path) => ({
            path,
            component: LeerComponent,
          })),
        ),
        provideNoopAnimations(),
        { provide: AuthService, useValue: { userInfo$: person$.asObservable(), logout: () => undefined } },
        { provide: UsageTrackingService, useValue: { besuchStand$: besuch$ } },
        { provide: NavigationService, useValue: navigation },
        { provide: HaeppchenService, useValue: { woche: () => of(null) } },
        { provide: FortschrittStandService, useValue: fortschritt },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    fixture?.destroy();
    ['gutgesagt-besuchszahl-letzter-besuch', 'gutgesagt-mitschreiben-perle-angetippt-gesehen', 'gutgesagt-antwort-kopiert-gesehen'].forEach((k) => localStorage.removeItem(k));
    sessionStorage.removeItem('gutgesagt-besuch-gezaehlt-gesehen');
  });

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
    it('zeigt angemeldet Finden, Üben, Mitschreiben und Profil als Perlen', () => {
      bauen('leiste');

      expect(texte()).toEqual(['Finden', 'Üben', 'Ablegen', 'Mitschreiben', 'Profil']);
      expect(ziel('suchen')).toBeNull();
      expect(ziel('mehr')).toBeNull();
      for (const z of Array.from(fixture.nativeElement.querySelectorAll('.perle')) as HTMLElement[]) {
        expect(z.getAttribute('aria-hidden') === 'true' || !!z.querySelector('img')).toBeTrue();
      }
      expect(fixture.nativeElement.querySelector('nav')!.getAttribute('aria-label')).toBe('Hauptnavigation');
    });

    it('führt die Perlen auf ihre Adressen', () => {
      bauen('leiste');

      expect(ziel('finden').getAttribute('href')).toBe('/search');
      expect(ziel('mitschreiben').getAttribute('href')).toBe('/mitschreiben');
      expect(ziel('ueben').getAttribute('href')).toBe('/ueben');
    });

    it('hat Perlen von 48 px und Ziele von mindestens 48 x 48 px, fest am unteren Rand', () => {
      bauen('leiste');

      for (const z of ziele()) {
        const r = z.getBoundingClientRect();
        expect(r.height).withContext(z.textContent!).toBeGreaterThanOrEqual(48);
        expect(r.width).withContext(z.textContent!).toBeGreaterThanOrEqual(48);
      }
      expect(Math.round(fixture.nativeElement.querySelector('.perle').getBoundingClientRect().width)).toBe(48);
      expect(getComputedStyle(fixture.nativeElement).position).toBe('fixed');
    });

    it('zeigt Besuchern von Anfang an dieselben drei Perlen, statt des Profilbilds „Anmelden“', () => {
      person$.next(BESUCHER);
      bauen('leiste');

      expect(texte()).toEqual(['Finden', 'Üben', 'Ablegen', 'Mitschreiben', 'Anmelden']);
      expect(ziel('profil')).toBeNull();
    });

    it('Anmelden führt zur Anmeldung und merkt sich die Seite', fakeAsync(() => {
      person$.next(BESUCHER);
      bauen('leiste');
      oeffnen('/search');

      ziel('anmelden').click();
      tick();

      expect(router.url).toBe('/login?returnUrl=%2Fsearch');
    }));

    it('auf der Anmeldeseite bleibt „Anmelden“ in der Leiste, als aktiver Platz (Maintainer 22.12.2026)', fakeAsync(() => {
      person$.next(BESUCHER);
      bauen('leiste');
      fixture.componentRef.setInput('aufAnmeldeseite', true);
      oeffnen('/login?returnUrl=%2Fsearch');

      expect(ziel('anmelden').getAttribute('aria-current')).toBe('page');
      ziel('anmelden').click();
      tick();
      expect(router.url).toBe('/login?returnUrl=%2Fsearch');
    }));

    it('kennt weder „Mehr“ noch ein „+“', () => {
      bauen('kopf');

      expect(fixture.nativeElement.querySelector('.mehr-menue, [data-ziel="mehr"], .beitragen-knopf')).toBeNull();
    });

    it('zeigt am Profil das Bild als Perle und öffnet das Profilblatt', () => {
      bauen('leiste');
      const profil = ziel('profil');

      expect(profil.getAttribute('aria-haspopup')).toBe('dialog');
      expect(profil.getAttribute('aria-expanded')).toBe('false');
      expect(profil.querySelector('img.profile-avatar')).not.toBeNull();
      expect(profil.textContent).toContain('Profilmenü');
    });

    it('meldet ihre Hoehe als --unterleiste-hoehe und nimmt sie beim Abbau wieder weg', () => {
      bauen('leiste');
      const wert = () => document.documentElement.style.getPropertyValue('--unterleiste-hoehe');

      expect(parseInt(wert(), 10)).toBeGreaterThanOrEqual(64);
      fixture.destroy();
      expect(wert()).toBe('');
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

      expect(ziel('mitschreiben').getAttribute('aria-current')).toBe('page');
      expect(ziel('mitschreiben').classList).toContain('ziel--aktiv');
      expect(fixture.nativeElement.querySelectorAll('[aria-current]').length).toBe(1);
    }));

    it('zählt die Treffer zu Finden', fakeAsync(() => {
      bauen('kopf');
      oeffnen('/result?searchQuery=Wind');

      expect(ziel('finden').getAttribute('aria-current')).toBe('page');
    }));

    it('zählt Einwerfen, den Stapel und die Themen-Runde zu Mitschreiben, Häppchen zu Üben', fakeAsync(() => {
      bauen('leiste');
      // In der Leiste hat Ablegen seinen eigenen Platz
      oeffnen('/einwerfen');
      expect(ziel('ablegen').getAttribute('aria-current')).toBe('page');
      expect(ziel('mitschreiben').getAttribute('aria-current')).toBeNull();
      oeffnen('/fangkorb');
      expect(ziel('mitschreiben').getAttribute('aria-current')).toBe('page');
      oeffnen('/sortieren');
      expect(ziel('mitschreiben').getAttribute('aria-current')).toBe('page');
      expect(ziel('ueben').getAttribute('aria-current')).toBeNull();
      oeffnen('/haeppchen');
      expect(ziel('ueben').getAttribute('aria-current')).toBe('page');
    }));

    it('hebt das Profil hervor, wenn die Seite zu seinem Menü gehört, ohne aria-current an einer Perle', fakeAsync(() => {
      bauen('leiste');
      oeffnen('/fortschritt');

      expect(ziel('profil').classList).toContain('ziel--aktiv');
      expect(ziel('finden').getAttribute('aria-current')).toBeNull();
    }));
  });

  describe('aktives Ziel im Kopf am Desktop', () => {
    it('unterstreicht und fettet das aktive Wort, ohne Perlen; Profil mit ▾', fakeAsync(() => {
      bauen('kopf');
      oeffnen('/search');

      const aktiv = getComputedStyle(ziel('finden').querySelector('.ziel-text')!);
      const andere = getComputedStyle(ziel('ueben').querySelector('.ziel-text')!);
      expect(aktiv.fontWeight).toBe('700');
      expect(aktiv.borderBottomColor).not.toBe(andere.borderBottomColor);
      expect(ziel('finden').querySelector('.perle')).toBeNull();
      expect(ziel('profil').querySelector('.pfeil-unten')).not.toBeNull();
    }));

    it('zeigt anonym den Knopf „Anmelden“ statt des Profilbilds', () => {
      person$.next(BESUCHER);
      bauen('kopf');

      expect(ziel('anmelden').textContent!.trim()).toBe('Anmelden');
      expect(ziel('anmelden').querySelector('.perle')).toBeNull();
      expect(ziel('profil')).toBeNull();
    });
  });

  describe('Perlen: Scheibe mit Zeichnung, Schloss nur, was ein Konto braucht (v1.9.2)', () => {
    it('angemeldet trägt keine Perle ein Schloss; jede trägt ihre Zeichnung', fakeAsync(() => {
      bauen('leiste');
      oeffnen('/search');

      for (const id of ['finden', 'mitschreiben', 'ablegen', 'ueben']) {
        expect(getComputedStyle(ziel(id).querySelector('.perle')!).borderStyle).withContext(id).toBe('solid');
        expect(ziel(id).querySelector('img.perle-bild')!.getAttribute('src')).toBe(`perlen/${id}.svg`);
        expect(ziel(id).querySelector('img.perle-bild')!.getAttribute('alt')).toBe('');
      }
      expect(fixture.nativeElement.querySelector('.schloss')).toBeNull();
    }));

    it('ohne Konto tragen nur Mitschreiben und Ablegen ein Schloss, ohne gestrichelten Ring', fakeAsync(() => {
      person$.next(BESUCHER);
      bauen('leiste');
      oeffnen('/search');

      for (const id of ['finden', 'ueben', 'ablegen', 'mitschreiben']) {
        expect(getComputedStyle(ziel(id).querySelector('.perle')!).borderStyle).withContext(id).toBe('solid');
        expect(!!ziel(id).querySelector('.schloss')).withContext(id).toBe(['ablegen', 'mitschreiben'].includes(id));
      }
      expect(ziel('mitschreiben').textContent).toContain('mit Konto');
    }));

    it('hat fünf gleiche Spalten, 12 px Beschriftung ohne Umbruch', () => {
      bauen('leiste');
      const breiten = ziele().map((z) => Math.round(z.getBoundingClientRect().width));
      expect(new Set(breiten).size).toBe(1);
      const text = getComputedStyle(ziel('mitschreiben').querySelector('.ziel-text')!);
      expect(text.fontSize).toBe('12px');
      expect(text.whiteSpace).toBe('nowrap');
    });

    it('Start: nur die drei Ziele als Perlen, ohne Profil und Anmelden', () => {
      bauen('start');
      expect(texte()).toEqual(['Finden', 'Üben', 'Mitschreiben']);
      expect(fixture.nativeElement.querySelectorAll('.perle').length).toBe(3);
      expect(ziel('mitschreiben').getAttribute('data-rundgang')).toBeNull();
    });
  });

  describe('Navigieren', () => {
    it('führt über den NavigationService, damit offene Sätze gespeichert werden', () => {
      bauen('leiste');

      ziel('mitschreiben').click();
      ziel('finden').click();

      expect(navigation.navigiereZu).toHaveBeenCalledOnceWith('/mitschreiben');
      expect(navigation.navigateHome).toHaveBeenCalledTimes(1);
    });

    it('scrollt bei der aktiven Perle nach oben, statt auf dieselbe Adresse zu navigieren (R10)', fakeAsync(() => {
      bauen('leiste');
      oeffnen('/mitschreiben');
      const scrollen = spyOn(window, 'scrollTo');

      ziel('mitschreiben').click();

      expect(scrollen).toHaveBeenCalledTimes(1);
      expect((scrollen.calls.mostRecent().args[0] as ScrollToOptions).top).toBe(0);
      expect(navigation.navigiereZu).not.toHaveBeenCalled();
    }));

    it('navigiert von einer tieferen Seite derselben Perle normal, ohne zu scrollen', fakeAsync(() => {
      bauen('leiste');
      oeffnen('/einwerfen');
      const scrollen = spyOn(window, 'scrollTo');

      ziel('mitschreiben').click();

      expect(scrollen).not.toHaveBeenCalled();
      expect(navigation.navigiereZu).toHaveBeenCalledOnceWith('/mitschreiben');
    }));

    it('scrollt mit reduzierter Bewegung ohne sanftes Scrollen', fakeAsync(() => {
      bauen('leiste');
      oeffnen('/ueben');
      spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
      const scrollen = spyOn(window, 'scrollTo');

      ziel('ueben').click();

      expect((scrollen.calls.mostRecent().args[0] as ScrollToOptions).behavior).toBe('instant');
    }));

    it('lässt Strg-Klick als normalen Link durch (neuer Tab)', () => {
      bauen('kopf');
      const klick = new MouseEvent('click', { ctrlKey: true, cancelable: true, bubbles: true });
      // Den neuen Tab selbst verhindert der Test, nicht die Komponente
      document.addEventListener('click', (e) => e.preventDefault(), { once: true });

      ziel('ueben').dispatchEvent(klick);

      expect(navigation.navigiereZu).not.toHaveBeenCalled();
    });
  });

  describe('Zähler an Mitschreiben', () => {
    function zaehler(): HTMLElement | null {
      return ziel('mitschreiben').querySelector('.zaehler');
    }

    it('zeigt neue Einwürfe seit dem letzten Besuch, im zugänglichen Namen und stumm als Kreis', () => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 3 });
      bauen('leiste');

      expect(zaehler()!.textContent!.trim()).toBe('3');
      expect(zaehler()!.getAttribute('aria-hidden')).toBe('true');
      expect(ziel('mitschreiben').querySelector('.visually-hidden')!.textContent).toBe(', 3 neue Fundstücke');
    });

    it('zeigt ohne Neues nichts', () => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 0 });
      bauen('kopf');

      expect(zaehler()).toBeNull();
    });

    it('verschwindet, sobald der Stapel offen war', fakeAsync(() => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, neue_einwuerfe: 2 });
      bauen('leiste');
      expect(zaehler()).not.toBeNull();

      oeffnen('/fangkorb');

      expect(zaehler()).toBeNull();
      // Die Kachel auf der Startseite verschwindet weiter nur nach ihrem eigenen Klick
      expect(TestBed.inject(SeitLetztemBesuchService).erledigt$.value.has('einwuerfe')).toBeFalse();
    }));
  });

  describe('Punkt an Mitschreiben (#760)', () => {
    function punkt(): HTMLElement | null {
      return ziel('mitschreiben').querySelector('[data-testid="antworten-punkt"]');
    }

    it('zeigt neue Antworten auf eigene Aussagen als Punkt, im zugänglichen Namen als Text', () => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 2 });
      bauen('leiste');

      expect(punkt()!.getAttribute('aria-hidden')).toBe('true');
      expect(ziel('mitschreiben').textContent).toContain('neue Antworten auf deine Aussagen');
    });

    it('zeigt ohne Neues nichts', () => {
      besuch$.next({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 0 });
      bauen('leiste');

      expect(punkt()).toBeNull();
    });
  });

  describe('Profil und Fortschritt', () => {
    function meilensteinPunkt(): HTMLElement | null {
      return ziel('profil').querySelector('[data-testid="meilenstein-punkt"]');
    }

    it('zeigt keine Punktzahl an der Perle', () => {
      punkte$.next(42);
      bauen('leiste');

      expect(ziel('profil').textContent).not.toContain('42');
      expect(ziel('profil').querySelector('.zaehler')).toBeNull();
    });

    it('zeigt einen neuen Meilenstein als Punkt am Profilbild und sagt „neuer Meilenstein“', () => {
      punkte$.next(3);
      neuerMeilenstein$.next(true);
      bauen('leiste');

      expect(meilensteinPunkt()!.getAttribute('aria-hidden')).toBe('true');
      expect(ziel('profil').textContent).toContain('neuer Meilenstein');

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
