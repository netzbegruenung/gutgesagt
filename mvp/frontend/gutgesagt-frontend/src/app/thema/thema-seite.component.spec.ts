import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, NEVER, Subject, of, throwError } from 'rxjs';

import { AuthService } from '../auth/auth.service';
import { BlockierenService } from '../services/blockieren.service';
import type { BeitragAnsicht } from '../services/content.service';
import { PassendesThema, ThemaUeberblick } from '../services/dtos/searchDtos';
import { UnbeantworteteAussage } from '../services/dtos/statementDtos';
import { SearchService } from '../services/search.service';
import { StatementService } from '../services/statement.service';
import { ThemaSeiteComponent } from './thema-seite.component';

const THEMA: PassendesThema = {
  schluessel: 'verkehr', name: 'Verkehr', motiv: '', anzahl_aussagen: 2,
  aussagen: [
    { statement_id: 'a-1', text: 'Tempo 30 ist Schikane', antworten: 5 },
    { statement_id: 'a-2', text: 'Parkplätze sind wichtig', antworten: 1 },
  ],
};

function antwort(id: string, titel: string): BeitragAnsicht {
  return {
    id, content_type: 'commentary', title: titel, text: 'Text', created: '2026-12-01T10:00:00Z',
    guete: 8, usage_count: 24, references: [], user_vote: null,
    aussage: { id: 'a-1', text: 'Tempo 30 ist Schikane' },
  } as unknown as BeitragAnsicht;
}

const UEBERBLICK: ThemaUeberblick = {
  aussagen: 2, antworten: 6, ohne_antwort: 4,
  beste_antworten: [antwort('b-1', 'Tempo 30 schützt'), antwort('b-2', 'Leiser wohnen')],
};

function offen(nr: number): UnbeantworteteAussage {
  return { statement_id: `o-${nr}`, statement_text: `Offen ${nr}`, personen_ohne_treffer: 3, themen: [] };
}

describe('ThemaSeiteComponent', () => {
  let dienst: jasmine.SpyObj<SearchService>;
  let statements: jasmine.SpyObj<StatementService>;
  let anmeldung: BehaviorSubject<{ isAuthenticated: boolean } | null>;
  const geaendert = signal(0);
  const adresse = new BehaviorSubject(convertToParamMap({}));
  let fixture: ComponentFixture<ThemaSeiteComponent>;

  beforeEach(() => {
    dienst = jasmine.createSpyObj<SearchService>('SearchService', ['aussagenDerThemenseite', 'themaUeberblick']);
    dienst.aussagenDerThemenseite.and.returnValue(of({ thema: THEMA }));
    dienst.themaUeberblick.and.returnValue(of(UEBERBLICK));
    statements = jasmine.createSpyObj<StatementService>('StatementService', ['ohneAntwortVorschau']);
    statements.ohneAntwortVorschau.and.returnValue(of([1, 2, 3, 4].map(offen)));
    anmeldung = new BehaviorSubject<{ isAuthenticated: boolean } | null>({ isAuthenticated: false });
  });

  function zeigen(schluessel = 'verkehr'): HTMLElement {
    adresse.next(convertToParamMap({ schluessel }));
    TestBed.configureTestingModule({
      imports: [ThemaSeiteComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SearchService, useValue: dienst },
        { provide: StatementService, useValue: statements },
        { provide: AuthService, useValue: { userInfo$: anmeldung, getUserInfo: () => anmeldung.value, getCurrentUserId: () => null } },
        { provide: BlockierenService, useValue: { geaendert } },
        { provide: ActivatedRoute, useValue: { paramMap: adresse } },
      ],
    });
    fixture = TestBed.createComponent(ThemaSeiteComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const titel = (el: HTMLElement) => Array.from(el.querySelectorAll('h2')).map((h) => h.textContent?.trim());

  it('listet alle Aussagen des Themas und verlinkt auf die Aussageseite', () => {
    const el = zeigen();
    expect(dienst.aussagenDerThemenseite).toHaveBeenCalledOnceWith('verkehr');
    const karten = Array.from(el.querySelectorAll<HTMLAnchorElement>('.liste .karte'));
    expect(karten.map((k) => k.getAttribute('href'))).toEqual(['/aussage/a-1?thema=verkehr', '/aussage/a-2?thema=verkehr']);
    expect(karten[0].textContent).toContain('5 Antworten');
    expect(karten[1].textContent).toContain('1 Antwort');
  });

  it('zeigt Besuchern Zahlen und beste Antworten, Aussagen ohne Antwort nur als Zahl', () => {
    const el = zeigen();
    expect(titel(el)).toEqual(['Beste Antworten', 'Alle Aussagen']);
    expect(el.querySelector('.zahlen')?.textContent?.replace(/\s+/g, ' ').trim())
      .toBe('2 Aussagen mit 6 Antworten · 4 Aussagen ohne Antwort');
    const beste = el.querySelectorAll('.beste app-beitragskarte');
    expect(beste.length).toBe(2);
    expect(beste[0].textContent).toContain('Tempo 30 schützt');
    expect(beste[0].querySelector('[aria-expanded="false"]')).not.toBeNull();
    expect(statements.ohneAntwortVorschau).not.toHaveBeenCalled();
  });

  it('zeigt Angemeldeten höchstens drei Aussagen ohne Antwort, ohne die Zahl der Suchenden', () => {
    anmeldung.next({ isAuthenticated: true });
    const el = zeigen();
    expect(titel(el)).toEqual(['Beste Antworten', 'Hier fehlt eine Antwort', 'Alle Aussagen']);
    expect(statements.ohneAntwortVorschau).toHaveBeenCalledOnceWith('verkehr');
    const karten = el.querySelectorAll('.offene app-aussagekarte');
    expect(karten.length).toBe(3);
    expect(karten[0].textContent).not.toContain('suchten');
    const ziel = karten[0].querySelector<HTMLAnchorElement>('a.antworten')?.getAttribute('href');
    expect(ziel).toContain('aussage=o-1');
    expect(ziel).toContain('thema=verkehr');
    expect(ziel).not.toContain('gesucht');
    expect(el.querySelector('.alle-offenen')?.getAttribute('href')).toBe('/hier-fehlt-eine-antwort?thema=verkehr');
  });

  it('lässt leere Abschnitte weg', () => {
    anmeldung.next({ isAuthenticated: true });
    statements.ohneAntwortVorschau.and.returnValue(of([]));
    dienst.themaUeberblick.and.returnValue(of({ aussagen: 2, antworten: 6, ohne_antwort: 0, beste_antworten: [] }));
    const el = zeigen();
    expect(titel(el)).toEqual(['Alle Aussagen']);
    expect(el.querySelector('.zahlen')?.textContent).not.toContain('ohne Antwort');
  });

  it('zeigt eingeklappt vor dem Titel, worauf geantwortet wird', () => {
    const karte = zeigen().querySelector('.beste app-beitragskarte')!;
    const text = karte.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Antwort auf: „Tempo 30 ist Schikane“');
    expect(text.indexOf('Tempo 30 ist Schikane')).toBeLessThan(text.indexOf('Tempo 30 schützt'));
  });

  it('führt von einem leeren Thema zur Suche', () => {
    dienst.aussagenDerThemenseite.and.returnValue(of({ thema: { ...THEMA, anzahl_aussagen: 0, aussagen: [] } }));
    dienst.themaUeberblick.and.returnValue(of({ aussagen: 0, antworten: 0, ohne_antwort: 0, beste_antworten: [] }));
    const el = zeigen();
    expect(titel(el)).toEqual([]);
    const knopf = el.querySelector('.leer-hinweis a');
    expect(knopf?.textContent?.trim()).toBe('Antwort suchen');
    expect(knopf?.getAttribute('href')).toBe('/search');
  });

  it('lässt bei einem Ausfall die Abschnitte stehen, damit die Liste nicht rückt', () => {
    dienst.themaUeberblick.and.returnValue(throwError(() => new Error('weg')));
    const el = zeigen();
    expect(titel(el)).toEqual(['Beste Antworten', 'Alle Aussagen']);
    expect(el.querySelector('.beste')?.textContent).toContain('Lässt sich gerade nicht laden.');
    expect(el.querySelector('.zahlen')?.textContent?.trim()).toBe('2 Aussagen');
    expect(el.querySelectorAll('.liste .karte').length).toBe(2);
  });

  it('nennt den Ausfall der Aussagen ohne Antwort, wenn es laut Zahl welche gibt', () => {
    anmeldung.next({ isAuthenticated: true });
    statements.ohneAntwortVorschau.and.returnValue(throwError(() => new Error('weg')));
    const el = zeigen();
    expect(el.querySelector('.offene')?.textContent).toContain('Lässt sich gerade nicht laden.');
  });

  it('wechselt sauber zwischen zwei Themen', () => {
    anmeldung.next({ isAuthenticated: true });
    const el = zeigen();
    const spaet = new Subject<ThemaUeberblick>();
    dienst.aussagenDerThemenseite.and.returnValue(of({ thema: { ...THEMA, schluessel: 'klima', name: 'Klima', aussagen: [THEMA.aussagen[1]] } }));
    dienst.themaUeberblick.and.returnValue(spaet);
    adresse.next(convertToParamMap({ schluessel: 'klima' }));
    fixture.detectChanges();
    // Nichts vom vorigen Thema bleibt stehen
    expect(el.querySelectorAll('.liste .karte').length).toBe(1);
    expect(el.querySelectorAll('.beste app-beitragskarte').length).toBe(0);
    expect(el.querySelector('.zahlen')?.textContent?.trim()).toBe('');

    spaet.next({ ...UEBERBLICK, beste_antworten: [antwort('k-1', 'Klima zuerst')] });
    fixture.detectChanges();
    expect(dienst.themaUeberblick.calls.allArgs()).toEqual([['verkehr'], ['klima']]);
    expect(el.querySelector('.beste')?.textContent).toContain('Klima zuerst');
    // Dieselbe Aussage führt jetzt zum neuen Thema zurück
    expect(el.querySelector('.offene a.antworten')?.getAttribute('href')).toContain('thema=klima');
  });

  it('zeigt die Liste sofort und hält den Platz darüber frei, bis der Rest da ist', () => {
    const ueberblick = new Subject<ThemaUeberblick>();
    dienst.themaUeberblick.and.returnValue(ueberblick);
    anmeldung.next(null);
    const el = zeigen();
    expect(el.querySelectorAll('.liste .karte').length).toBe(2);
    // Platz für Aussagen ohne Antwort erst, wenn die Zahl sagt, dass es welche gibt
    expect(titel(el)).toEqual(['Beste Antworten', 'Alle Aussagen']);
    expect(el.querySelectorAll('.platz').length).toBe(3);

    ueberblick.next(UEBERBLICK);
    fixture.detectChanges();
    expect(el.querySelectorAll('.platz--aussage').length).toBe(3);
    anmeldung.next({ isAuthenticated: true });
    fixture.detectChanges();
    expect(el.querySelectorAll('.platz').length).toBe(0);
    expect(el.querySelectorAll('.beste app-beitragskarte').length).toBe(2);
    expect(el.querySelectorAll('.offene app-aussagekarte').length).toBe(3);
    expect(dienst.aussagenDerThemenseite).toHaveBeenCalledTimes(1);
  });

  it('holt nach dem Blockieren neu und lässt die Seite solange stehen', () => {
    const el = zeigen();
    dienst.themaUeberblick.and.returnValue(NEVER);
    geaendert.update((n) => n + 1);
    fixture.detectChanges();
    expect(dienst.themaUeberblick).toHaveBeenCalledTimes(2);
    expect(el.querySelectorAll('.beste app-beitragskarte').length).toBe(2);
  });

  it('fragt bei einem unbekannten Thema nur einmal und sagt es', () => {
    anmeldung.next({ isAuthenticated: true });
    dienst.aussagenDerThemenseite.and.returnValue(throwError(() => new Error('404')));
    const el = zeigen('gibt-es-nicht');
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    expect(dienst.themaUeberblick).not.toHaveBeenCalled();
    expect(statements.ohneAntwortVorschau).not.toHaveBeenCalled();
  });
});
