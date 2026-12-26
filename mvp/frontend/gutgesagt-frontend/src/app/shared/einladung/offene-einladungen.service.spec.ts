import { DestroyRef } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../auth/auth.service';
import { Art9EinwilligungService } from '../../services/art9-einwilligung.service';
import { OffeneEinladungenService } from './offene-einladungen.service';

const URL = `${environment.baseUrl}/api/v1/teams/offene-einladungen`;
const OFFEN = { einladungen: [{ code: 'Code123', team: { name: 'BDK 26 Berlin' } }] };

@Component({ template: '' })
class Leer {}

describe('OffeneEinladungenService', () => {
  let sitzung: BehaviorSubject<{ isAuthenticated: boolean; userId?: string } | null>;
  let router: Router;
  let http: HttpTestingController;
  let service: OffeneEinladungenService;
  let stand: Record<string, unknown>;

  beforeEach(() => {
    sitzung = new BehaviorSubject<{ isAuthenticated: boolean; userId?: string } | null>(null);
    // Nutzungsbedingungen zugestimmt und eingewilligt: keine Umleitung
    stand = { eingewilligt: true };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [
            'search', 'willkommen', 'datenschutz', 'nutzungsbedingungen', 'impressum', 'login', 'einladung',
            'einladung/anmelden', 'update-mail/abbestellen', 'teilen', 'einwerfen', 'probieren/uebernehmen',
          ].map(
            (path) => ({ path, component: Leer }),
          ),
        ),
        { provide: AuthService, useValue: { userInfo$: sitzung } },
        { provide: Art9EinwilligungService, useValue: { stand: () => of(stand) } },
      ],
    });
    router = TestBed.inject(Router);
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(OffeneEinladungenService);
    TestBed.runInInjectionContext(() => service.starten(TestBed.inject(DestroyRef)));
  });

  afterEach(() => http.verify());

  function gehen(pfad: string) {
    void router.navigateByUrl(pfad);
    tick();
  }

  const angemeldet = () => sitzung.next({ isAuthenticated: true, userId: 'konto-1' });

  it('fragt nicht, solange niemand angemeldet ist', fakeAsync(() => {
    gehen('/search');

    http.expectNone(URL);
  }));

  it('führt angemeldet mit offener Einladung zur Frage und merkt das Ziel', fakeAsync(() => {
    angemeldet();
    gehen('/willkommen');
    http.expectOne(URL).flush(OFFEN);
    tick();

    expect(router.url).toBe('/einladung');
    expect(service.anstehend().map((o) => o.code)).toEqual(['Code123']);
    expect(service.zielNehmen()).toBe('/willkommen');
    expect(service.zielNehmen()).toBeNull();
    // Einmal je Seitenaufruf: Wer weggeht, wird nicht zurückgeholt
    gehen('/search');
    expect(router.url).toBe('/search');
  }));

  for (const pfad of [
    '/datenschutz', '/nutzungsbedingungen', '/impressum', '/login', '/einladung/anmelden',
    '/update-mail/abbestellen', '/teilen', '/einwerfen', '/probieren/uebernehmen',
  ]) {
    it(`fragt nicht von ${pfad} aus`, fakeAsync(() => {
      angemeldet();
      gehen(pfad);

      http.expectNone(URL);
      expect(router.url).toBe(pfad);
    }));
  }

  it('fragt bei nichts Offenem genau einmal', fakeAsync(() => {
    angemeldet();
    gehen('/search');
    http.expectOne(URL).flush({ einladungen: [] });
    gehen('/willkommen');

    http.expectNone(URL);
    expect(router.url).toBe('/willkommen');
  }));

  it('wartet, solange noch eine Einwilligung aussteht', fakeAsync(() => {
    stand = { eingewilligt: false, nutzungsbedingungen: { zugestimmt: false } };
    angemeldet();
    gehen('/search');
    http.expectOne(URL).flush(OFFEN);
    tick();
    expect(router.url).toBe('/search');

    stand = { eingewilligt: true };
    gehen('/willkommen');

    expect(router.url).toBe('/einladung');
  }));

  it('hält bei einem gescheiterten Abruf niemanden auf', fakeAsync(() => {
    angemeldet();
    gehen('/search');
    http.expectOne(URL).flush('kaputt', { status: 500, statusText: 'Fehler' });
    gehen('/willkommen');

    expect(router.url).toBe('/willkommen');
  }));

  it('reißt Getipptes nicht weg: erst beim nächsten Seitenwechsel, einmal, mit ihm als Ziel', fakeAsync(() => {
    const feld = document.createElement('input');
    document.body.appendChild(feld);
    angemeldet();
    gehen('/search');
    feld.dispatchEvent(new Event('input', { bubbles: true }));
    http.expectOne(URL).flush(OFFEN);
    tick();
    expect(router.url).toBe('/search');
    // Nur die Query geändert: dieselbe Seite
    gehen('/search?q=1');
    expect(router.url).toBe('/search?q=1');

    gehen('/willkommen');
    tick();

    expect(router.url).toBe('/einladung');
    expect(service.zielNehmen()).toBe('/willkommen');
    gehen('/search');
    expect(router.url).toBe('/search');
    feld.remove();
  }));

  it('eine Taste außerhalb eines Felds hält nicht auf', fakeAsync(() => {
    angemeldet();
    gehen('/search');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    http.expectOne(URL).flush(OFFEN);
    tick();

    expect(router.url).toBe('/einladung');
  }));

  it('Kontowechsel: Die Liste des früheren Kontos bekommt das neue nicht, auch nicht verspätet', fakeAsync(() => {
    angemeldet();
    gehen('/datenschutz');
    service.laden().subscribe();
    const alt = http.expectOne(URL);
    sitzung.next({ isAuthenticated: true, userId: 'konto-1' });
    sitzung.next({ isAuthenticated: false });
    sitzung.next({ isAuthenticated: true, userId: 'konto-2' });
    tick();
    alt.flush(OFFEN);
    expect(service.anstehend()).toEqual([]);

    gehen('/search');
    http.expectOne(URL).flush({ einladungen: [] });
    tick();
    expect(router.url).toBe('/search');
    expect(service.anstehend()).toEqual([]);
  }));
});
