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

  // Startseite 16.11.: ohne Markenzeile darueber, das Logo im Kopf nennt den Namen
  it('zeigt Ueberschrift und Untertitel ohne Markenzeile darueber', () => {
    const hero: HTMLElement = fixture.nativeElement.querySelector('.start-hero');

    expect(hero.firstElementChild).toBe(hero.querySelector('.hero-title'));
    expect(hero.querySelector('.hero-title')!.textContent!.trim()).toBe('Nie wieder sprachlos');
    expect(hero.querySelector('.hero-subtitle')!.textContent!.trim()).toBe('Bewährte Argumente aus der Community.');
    expect(hero.textContent).not.toContain('Gut gesagt');
  });

  it('stellt unter Titel und Untertitel das Such-Band mit Suchfeld, ohne Erklaer- und Beispielzeile', () => {
    const hero: HTMLElement = fixture.nativeElement.querySelector('.start-hero');
    const band: HTMLElement = fixture.nativeElement.querySelector('.such-band');

    expect(hero.querySelector('.hero-title')).toBeTruthy();
    expect(hero.nextElementSibling).toBe(band);
    expect(band.querySelector('.such-band-inhalt')!.firstElementChild!.tagName.toLowerCase()).toBe('app-search');
    expect(band.textContent).not.toContain('Antwort finden – verwenden');
    // Designrunde 17.11.: Statt „Beispiel probieren“ tippt das Feld Hot Takes vor
    expect(band.textContent).not.toContain('Beispiel probieren');
  });

  it('stellt Willkommen und "Seit deinem letzten Besuch" unter das Suchfeld (Nutzerfuehrung 13.11.)', () => {
    const band: HTMLElement = fixture.nativeElement.querySelector('.such-band');
    // Direkt unter der Suche die stille Team-Zeile (Rückkehr-Rundgang 07.12.2026, Hebel 3)
    const team = band.nextElementSibling as HTMLElement;
    expect(team.tagName.toLowerCase()).toBe('app-team-zeile');
    // Dann der Gruß zur Sticker-Aktion (Schalter k_gruss), dann das Willkommen
    const gruss = team.nextElementSibling as HTMLElement;
    expect(gruss.tagName.toLowerCase()).toBe('app-k-gruss');
    const willkommen = gruss.nextElementSibling as HTMLElement;

    expect(willkommen.tagName.toLowerCase()).toBe('app-rundgang-band');
    // Dazwischen der Saal-Spruch (Schalter saal_spruch), nur an Tagen mit Spruch
    const spruch = willkommen.nextElementSibling as HTMLElement;
    expect(spruch.tagName.toLowerCase()).toBe('app-saal-spruch');
    expect(spruch.nextElementSibling!.tagName.toLowerCase()).toBe('app-seit-letztem-besuch');
  });

  // Persona-Runde 18.11.: Der Weg ohne Konto (Community-Karten) kommt vor den Kacheln
  it('stellt die Kacheln unter "Frisch aus der Community"', () => {
    const community: HTMLElement = fixture.nativeElement.querySelector('app-recent-content');

    expect(community.nextElementSibling!.classList).toContain('start-kacheln');
  });

  // UX-Blick 08.12.2026: drei Bildschirme tief sah den Kasten niemand
  describe('Platz von "Im Fangkorb diese Woche"', () => {
    function kaesten(): HTMLElement[] {
      return Array.from(fixture.nativeElement.querySelectorAll('app-fangkorb-woche'));
    }

    it('steht ohne Konto direkt unter "Neu hier?" und vor "Frisch aus der Community"', () => {
      TestBed.inject(AuthService).setUserInfo({ isAuthenticated: false, userId: null, userName: null, claims: null });
      fixture.detectChanges();

      expect(kaesten().length).toBe(1);
      const kasten = kaesten()[0];
      expect(kasten.previousElementSibling!.tagName.toLowerCase()).toBe('app-rundgang-band');
      const community: HTMLElement = fixture.nativeElement.querySelector('app-recent-content');
      expect(kasten.compareDocumentPosition(community) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('steht mit Konto direkt unter "Seit deinem letzten Besuch"', () => {
      TestBed.inject(AuthService).setUserInfo({ isAuthenticated: true, userId: 'u1', userName: 'Kim', claims: null });
      fixture.detectChanges();

      expect(kaesten().length).toBe(1);
      expect(kaesten()[0].previousElementSibling!.tagName.toLowerCase()).toBe('app-seit-letztem-besuch');
    });

    it('fehlt, solange die Anmeldung nicht geklaert ist', () => {
      expect(kaesten()).toEqual([]);
    });
  });

  it('laesst nur das Suchfeld auf dem Start Hot Takes vortippen (Designrunde 17.11.)', () => {
    const suche = fixture.debugElement.query(By.css('.such-band app-search')).componentInstance as SearchComponent;

    expect(suche.beispielAnimation).toBeTrue();
  });

  // Startseite 28.11.: eine Kachelart fuer alle drei Aktionen, Themen im Ueberblick ohne Schalter
  it('fuehrt mit drei Kacheln derselben Art zum Einwerfen, zum Verfassen und zu den Themen', () => {
    const kacheln: HTMLAnchorElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.start-kacheln > app-start-kachel a.start-kachel'),
    );

    expect(kacheln.map((kachel) => kachel.getAttribute('href'))).toEqual(['/einwerfen', '/contribute', '/garten']);
    expect(kacheln.map((kachel) => kachel.querySelector('.kachel-icon')!.textContent!.trim())).toEqual(['📥', '🖋️', '🗺️']);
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

    expect(kacheln.map((kachel) => kachel.querySelector('.kachel-titel')!.textContent!.trim())).toEqual(['Einwerfen', 'Beitragen', 'Themen im Überblick']);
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
      expect(titel.textContent!.replace(/\s+/g, ' ').trim()).toBe('Einwerfen mit Konto');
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

  it('zeigt keine Statistik-Kacheln; Metriken nur für die Bestandszahl der Unterzeile', () => {
    const http = TestBed.inject(HttpTestingController);

    expect(fixture.nativeElement.querySelector('.metric-card')).toBeNull();
    const anfragen = http.match((anfrage) => anfrage.url.includes('metrics'));
    expect(anfragen.map((anfrage) => anfrage.request.url)).toEqual([jasmine.stringMatching(/\/api\/v1\/metrics\/getMetrics$/)]);
    // Die Unterzeile traegt die Schrift der Startseite (Klasse hero-subtitle)
    expect(fixture.nativeElement.querySelector('.start-hero app-hero-unterzeile.hero-subtitle')).toBeTruthy();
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

describe('SearchViewComponent: Trichter für Rückkehrende (#934)', () => {
  function seite(angemeldet: boolean, ersterBesuch: boolean): HTMLElement {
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
          useValue: { userInfo$: new BehaviorSubject({ isAuthenticated: angemeldet, userId: 'kim', userName: null, claims: null }) },
        },
        { provide: HaeppchenService, useValue: { woche: () => of(haeppchenWoche()) } },
      ],
      imports: [SearchViewComponent],
    });
    // Der echte Dienst für alles andere der Startseite, nur der Besuch ist vorgegeben
    TestBed.inject(UsageTrackingService).besuchStand$.next({ nutzung_seit_letztem_besuch: 0, erster_besuch: ersterBesuch } as BesuchResponse);
    const fixture = TestBed.createComponent(SearchViewComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  const vorDerSuche = (el: HTMLElement, knoten: Element | null) =>
    !!knoten && !!(knoten.compareDocumentPosition(el.querySelector('.such-band')!) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('wer wiederkommt, sieht zuerst das Häppchen der Woche, die Suche darunter', () => {
    const el = seite(true, false);
    const karte = el.querySelector('[data-testid="haeppchen-einstieg"]');
    expect(karte?.classList).toContain('trichter');
    expect(vorDerSuche(el, karte)).toBeTrue();
    expect(el.querySelectorAll('[data-testid="haeppchen-einstieg"]').length).toBe(1);
    expect(karte?.textContent).toContain('🥨 In 1 Minute kontern');
    expect(karte?.textContent).not.toContain('üben');
  });

  it('die Trichter-Karte ist kompakt: keine Mindesthöhe, nicht mittig im Bildschirm (Sebastian 08.12.2026)', () => {
    seite(true, false);
    // Unabhängig von der Fensterbreite des Testbrowsers: alle Regeln für die Trichter-Karte,
    // auch in Media-Queries, dürfen sie weder strecken noch mittig setzen
    const regeln: CSSStyleRule[] = [];
    const sammeln = (liste: CSSRuleList) => {
      for (const r of Array.from(liste)) {
        if (r instanceof CSSStyleRule && r.selectorText.includes('.diese-woche.trichter')) {
          regeln.push(r);
        } else if (r instanceof CSSGroupingRule) {
          sammeln(r.cssRules);
        }
      }
    };
    for (const blatt of Array.from(document.styleSheets)) {
      sammeln(blatt.cssRules);
    }
    expect(regeln.length).toBeGreaterThan(0);
    for (const r of regeln) {
      expect(r.style.minHeight).withContext(r.cssText).toBe('');
      expect(r.style.justifyContent).withContext(r.cssText).not.toBe('center');
    }
  });

  it('beim ersten Besuch und ohne Konto zuerst die Suche wie bisher', () => {
    for (const [angemeldet, erster] of [[true, true], [false, false]]) {
      TestBed.resetTestingModule();
      const el = seite(angemeldet, erster);
      const karte = el.querySelector('[data-testid="haeppchen-einstieg"]');
      expect(karte?.classList).not.toContain('trichter');
      expect(vorDerSuche(el, karte)).toBeFalse();
    }
  });
});
