import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideAnimations } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { SearchViewComponent } from './search-view.component';
import { AuthService } from '../auth/auth.service';
import { SearchComponent } from '../search/search.component';
import { By } from '@angular/platform-browser';
import { BesuchResponse, UsageTrackingService } from '../services/usage-tracking.service';
import { HaeppchenService } from '../services/haeppchen.service';
import { woche as haeppchenWoche } from '../haeppchen/haeppchen-test-daten';

describe('SearchViewComponent', () => {
  let component: SearchViewComponent;
  let fixture: ComponentFixture<SearchViewComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            params: of({}),
            queryParams: of({}),
            fragment: of(null),
            snapshot: {
              params: {},
              queryParams: {}
            }
          }
        }
      ],
      imports: [SearchViewComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(SearchViewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  // Startseite 16.11.: ohne Markenzeile darueber; seit den Zwei Türen (09.12.2026) nur der Slogan
  it('zeigt oben nur den Slogan, ohne Markenzeile und ohne Unterzeile', () => {
    const hero: HTMLElement = fixture.nativeElement.querySelector('.start-hero');

    expect(hero.children.length).toBe(1);
    expect(hero.querySelector('.hero-title')!.textContent!.trim()).toBe('Nie wieder sprachlos');
    expect(hero.textContent).not.toContain('Gut gesagt');
    expect(hero.textContent).not.toContain('ist deine die nächste?');
  });

  it('stellt unter den Slogan die Türen, die Suche steht in der Tür „Antwort finden“', () => {
    const hero: HTMLElement = fixture.nativeElement.querySelector('.start-hero');
    const tueren = hero.nextElementSibling as HTMLElement;

    expect(tueren.classList).toContain('tueren');
    expect(tueren.querySelector('section.tuer.kontern app-search')).toBeTruthy();
    // Ziel des Rundgangs „Antwort finden“: Feld und Knopf in der Tür
    expect(tueren.querySelector('[data-rundgang="startsuche"] .search-form')).toBeTruthy();
    // Kein eigenes Such-Band, keine Häppchen- oder Konter-Probe-Karte mehr
    expect(fixture.nativeElement.querySelector('.such-band-inhalt')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-haeppchen-einstieg')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-konter-probe-einstieg')).toBeNull();
    expect(tueren.textContent).not.toContain('Beispiel probieren');
  });

  it('stellt unter die Türen Team, Gruß, Willkommen, eigenes Neues und den Vorschlag, dann das nach unten Geschobene', () => {
    const tueren: HTMLElement = fixture.nativeElement.querySelector('.tueren');
    const reihe: string[] = [];
    for (let k = tueren.nextElementSibling; k && k.tagName.toLowerCase() !== 'app-recent-content'; k = k.nextElementSibling) {
      reihe.push(k.tagName.toLowerCase());
    }
    expect(reihe).toEqual([
      'app-team-zeile',
      'app-k-gruss',
      'app-rundgang-band',
      'app-seit-letztem-besuch',
      'app-naechster-schritt',
      'app-saal-spruch',
      'app-oft-genutzt',
    ]);
  });

  // Persona-Runde 18.11.: Der Weg ohne Konto (Community-Karten) kommt vor den Kacheln
  it('stellt die Kacheln unter "Frisch aus der Community"', () => {
    const community: HTMLElement = fixture.nativeElement.querySelector('app-recent-content');

    expect(community.nextElementSibling!.classList).toContain('start-kacheln');
  });

  // Zwei Türen 09.12.2026: der Kasten rückt nach unten, direkt vor „Frisch aus der Community“
  describe('Platz von "Im Fangkorb diese Woche"', () => {
    function kaesten(): HTMLElement[] {
      return Array.from(fixture.nativeElement.querySelectorAll('app-fangkorb-woche'));
    }

    for (const angemeldet of [false, true]) {
      it(`steht ${angemeldet ? 'mit' : 'ohne'} Konto einmal, direkt vor "Frisch aus der Community"`, () => {
        TestBed.inject(AuthService).setUserInfo({ isAuthenticated: angemeldet, userId: angemeldet ? 'u1' : null, userName: null, claims: null });
        fixture.detectChanges();

        expect(kaesten().length).toBe(1);
        expect(kaesten()[0].nextElementSibling!.tagName.toLowerCase()).toBe('app-recent-content');
      });
    }

    it('fehlt, solange die Anmeldung nicht geklaert ist', () => {
      expect(kaesten()).toEqual([]);
    });
  });

  it('laesst das Suchfeld in der Tür Hot Takes vortippen (Designrunde 17.11.)', () => {
    const suche = fixture.debugElement.query(By.css('.tuer.kontern app-search')).componentInstance as SearchComponent;

    expect(suche.beispielAnimation).toBeTrue();
  });

  // Startseite 28.11.: eine Kachelart fuer alle drei Aktionen, Themen im Ueberblick ohne Schalter
  it('fuehrt mit drei Kacheln derselben Art zum Einwerfen, zum Verfassen und zu den Themen', () => {
    const kacheln: HTMLAnchorElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.start-kacheln > app-start-kachel a.start-kachel'),
    );

    expect(kacheln.map((kachel) => kachel.getAttribute('href'))).toEqual(['/einwerfen', '/contribute', '/garten']);
    expect(kacheln.map((kachel) => kachel.querySelector('.kachel-icon img')?.getAttribute('src') ?? kachel.querySelector('.kachel-icon')!.textContent!.trim())).toEqual(['perlen/ablegen.svg', 'perlen/antwort.svg', '🗺️']);
  });

  it('stellt „Was hat dich gestört?“ als Zeile unter die Kacheln, die Traegerin zum Schluss', () => {
    const kacheln: HTMLElement = fixture.nativeElement.querySelector('.start-kacheln');

    expect(kacheln.nextElementSibling!.tagName.toLowerCase()).toBe('app-gestoert-einstieg');
    expect(kacheln.nextElementSibling!.nextElementSibling!.tagName.toLowerCase()).toBe('app-about-teaser');
    expect(fixture.nativeElement.querySelector('app-garten-hinweis')).toBeNull();
  });

  // Persona-Runde 18.11.: je ein kurzer Halbsatz sichtbar unter dem Titel
  it('zeigt an den Kacheln Titel und einen kurzen erklaerenden Halbsatz', () => {
    const kacheln: HTMLAnchorElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('a.start-kachel'),
    );

    expect(kacheln.map((kachel) => kachel.querySelector('.kachel-titel')!.textContent!.trim())).toEqual(['Fundstück ablegen', 'Beitragen', 'Themen im Überblick']);
    const saetze = kacheln.map((kachel) => kachel.querySelector('.kachel-satz') as HTMLElement);
    expect(saetze.map((satz) => satz.textContent!.trim())).toEqual([
      'Fundstück schicken',
      'Eigene Antwort schreiben',
      'Wo Antworten fehlen',
    ]);
    saetze.forEach((satz) => expect(satz.hidden).toBeFalse());
  });

  // R57 (#644): Anonym fuehrten die Kacheln kommentarlos auf die Anmeldung
  describe('Hinweis "mit Konto" an den Kacheln', () => {
    function hinweise(): string[] {
      return Array.from(fixture.nativeElement.querySelectorAll('.start-kachel .kachel-konto')).map(
        (e) => (e as HTMLElement).textContent!.trim(),
      );
    }

    it('steht anonym an Einwerfen und Beitragen, nicht an den Themen', () => {
      TestBed.inject(AuthService).setUserInfo({ isAuthenticated: false, userId: null, userName: null, claims: null });
      fixture.detectChanges();
      expect(hinweise()).toEqual(['mit Konto', 'mit Konto']);
      // Im zugaenglichen Namen getrennt vom Titel, nicht "Einwerfenmit Konto"
      const titel = fixture.nativeElement.querySelector('.start-kachel .kachel-titel') as HTMLElement;
      expect(titel.textContent!.replace(/\s+/g, ' ').trim()).toBe('Fundstück ablegen mit Konto');
    });

    it('fehlt angemeldet und solange die Anmeldung noch nicht geklaert ist', () => {
      expect(hinweise()).toEqual([]);
      TestBed.inject(AuthService).setUserInfo({ isAuthenticated: true, userId: 'u1', userName: 'Kim', claims: null });
      fixture.detectChanges();
      expect(hinweise()).toEqual([]);
    });
  });

  // R55 (#644): Ziel des Skip-Links und Autofokus nur am Desktop mit Maus
  it('gibt dem Suchfeld das Ziel des Skip-Links und den Autofokus nur passend zum Geraet', () => {
    const suche = fixture.debugElement.query(By.directive(SearchComponent)).componentInstance as SearchComponent;
    expect(suche.feldId).toBe('suche');
    expect(suche.autofokus).toBe(window.matchMedia('(min-width: 960px) and (hover: hover) and (pointer: fine)').matches);
  });

  it('zeigt keine Statistik-Kacheln; Metriken nur für die Bestandszahl in der Tür', () => {
    const http = TestBed.inject(HttpTestingController);

    expect(fixture.nativeElement.querySelector('.metric-card')).toBeNull();
    const anfragen = http.match((anfrage) => anfrage.url.includes('metrics'));
    expect(anfragen.map((anfrage) => anfrage.request.url)).toEqual([jasmine.stringMatching(/\/api\/v1\/metrics\/getMetrics$/)]);
  });
});

describe('SearchViewComponent mit Anker #recent-content', () => {
  it('setzt nach dem Sprung den Fokus auf „Frisch aus der Community“ (WCAG 2.4.3, 20.11.)', fakeAsync(() => {
    TestBed.configureTestingModule({
      providers: [
        provideAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { params: of({}), queryParams: of({}), fragment: of('recent-content'), snapshot: { params: {}, queryParams: {} } },
        },
      ],
      imports: [SearchViewComponent],
    });
    const fixture = TestBed.createComponent(SearchViewComponent);
    fixture.detectChanges();
    const ueberschrift: HTMLElement = fixture.nativeElement.querySelector('#recent-content h2');

    tick(100);

    expect(ueberschrift.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(ueberschrift);
  }));
});

describe('SearchViewComponent mit Anker #suchen', () => {
  it('setzt den Fokus ins Suchfeld und nimmt das Fragment aus der Adresse, nach „Antwort suchen“ (UX-Review 25.11., Vorschlag 5)', () => {
    TestBed.configureTestingModule({
      providers: [
        provideAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { params: of({}), queryParams: of({}), fragment: of('suchen'), snapshot: { params: {}, queryParams: {} } },
        },
      ],
      imports: [SearchViewComponent],
    });
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(SearchViewComponent);
    // Der erste Lauf zeichnet die Seite, afterNextRender setzt nach dem nächsten Rendern den Fokus.
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();

    expect(document.activeElement?.id).toBe('suche');
    // Danach ist das Fragment aus der Adresse, damit Zurück oder Neuladen nicht erneut fokussieren
    expect(navigate).toHaveBeenCalledWith([], {
      queryParamsHandling: 'preserve',
      fragment: undefined,
      replaceUrl: true,
    });
    fixture.destroy();
  });
});

describe('SearchViewComponent: Reihenfolge der Türen (Trichter #934, Zwei Türen 09.12.2026)', () => {
  let besuch: BehaviorSubject<BesuchResponse | null>;

  function seite(angemeldet: boolean): ComponentFixture<SearchViewComponent> {
    TestBed.configureTestingModule({
      providers: [
        provideAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { params: of({}), queryParams: of({}), fragment: of(null), snapshot: { params: {}, queryParams: {} } },
        },
        {
          provide: AuthService,
          useValue: { userInfo$: new BehaviorSubject({ isAuthenticated: angemeldet, userId: 'kim', userName: null, claims: null }), getCurrentUserId: () => 'kim' },
        },
        { provide: HaeppchenService, useValue: { woche: () => of(haeppchenWoche()), serie: () => of(null) } },
      ],
      imports: [SearchViewComponent],
    });
    // Der echte Dienst für alles andere der Startseite, nur der Besuch ist vorgegeben
    besuch = TestBed.inject(UsageTrackingService).besuchStand$ as BehaviorSubject<BesuchResponse | null>;
    const fixture = TestBed.createComponent(SearchViewComponent);
    fixture.detectChanges();
    return fixture;
  }

  function reihe(el: HTMLElement): string[] {
    return Array.from(el.querySelectorAll('.tueren section.tuer')).map((t) => (t.classList.contains('spielen') ? 'spielen' : 'kontern'));
  }

  it('wer angemeldet wiederkommt, sieht zuerst „Üben“', () => {
    const fixture = seite(true);
    besuch.next({ nutzung_seit_letztem_besuch: 0, erster_besuch: false } as BesuchResponse);
    fixture.detectChanges();
    expect(reihe(fixture.nativeElement)).toEqual(['spielen', 'kontern']);
    expect(fixture.nativeElement.textContent).not.toContain('🥨');
  });

  it('beim ersten Besuch und ohne Konto zuerst „Antwort finden“', () => {
    for (const [angemeldet, erster] of [[true, true], [false, false]]) {
      TestBed.resetTestingModule();
      const fixture = seite(angemeldet);
      besuch.next({ nutzung_seit_letztem_besuch: 0, erster_besuch: erster } as BesuchResponse);
      fixture.detectChanges();
      expect(reihe(fixture.nativeElement)).toEqual(['kontern', 'spielen']);
    }
  });

  it('die Tür „Antwort finden“ bleibt beim Umstellen dieselbe: ein angefangener Suchtext bleibt', () => {
    const fixture = seite(true);
    const vorher = fixture.nativeElement.querySelector('.tuer.kontern');
    besuch.next({ nutzung_seit_letztem_besuch: 0, erster_besuch: false } as BesuchResponse);
    fixture.detectChanges();
    expect(reihe(fixture.nativeElement)).toEqual(['spielen', 'kontern']);
    expect(fixture.nativeElement.querySelector('.tuer.kontern')).toBe(vorher);
  });
});
