import { DOCUMENT } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { FunktionenService } from '../services/funktionen.service';
import { KampagnenwortService, kampagnenwortAus, ohneKampagnenwort } from './kampagnenwort.service';
import { STILLE_ABFRAGE } from './selbst-nachladen';

describe('kampagnenwortAus', () => {
  it('liest ?k= klein geschrieben', () => {
    expect(kampagnenwortAus('?k=sticker')).toBe('sticker');
    expect(kampagnenwortAus('?searchQuery=x&k=BDK')).toBe('bdk');
    expect(kampagnenwortAus('?k=g1')).toBe('g1');
  });

  it('ignoriert fehlende und unpassende Wörter', () => {
    for (const suche of ['', '?', '?q=1', '?k=', '?k=a%20b', '?k=<b>', `?k=${'x'.repeat(21)}`, null, undefined]) {
      expect(kampagnenwortAus(suche)).withContext(String(suche)).toBeNull();
    }
  });
});

describe('KampagnenwortService', () => {
  let http: HttpTestingController;
  let stand: jasmine.Spy;

  function aufsetzen(suche: string, schalter: boolean | null): KampagnenwortService {
    stand = jasmine.createSpy('stand$').and.returnValue(of(schalter));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: DOCUMENT, useValue: { location: { search: suche } } },
        { provide: FunktionenService, useValue: { stand$: stand } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    return TestBed.inject(KampagnenwortService);
  }

  afterEach(() => http.verify());

  it('meldet die Ankunft mit dem Wort im Body, still und nur einmal je Seite', () => {
    const dienst = aufsetzen('?k=Sticker', true);

    dienst.ankunftMelden();
    dienst.ankunftMelden();

    const anfrage = http.expectOne((r) => r.url.endsWith('/api/v1/ankunft'));
    expect(anfrage.request.method).toBe('POST');
    expect(anfrage.request.body).toEqual({ k: 'sticker' });
    expect(anfrage.request.context.get(STILLE_ABFRAGE)).toBeTrue();
    expect(stand).toHaveBeenCalledOnceWith('k_ankuenfte');
    anfrage.flush({ gezaehlt: true });
  });

  it('fragt bei sicher ausgeschaltetem Schalter nicht', () => {
    const dienst = aufsetzen('?k=bdk', false);

    dienst.ankunftMelden();

    http.expectNone((r) => r.url.endsWith('/api/v1/ankunft'));
  });

  it('fragt bei unbekanntem Stand nicht: ein alter Server antwortete sonst 401/404 (#824)', () => {
    const dienst = aufsetzen('?k=bdk', null);

    dienst.ankunftMelden();

    http.expectNone((r) => r.url.endsWith('/api/v1/ankunft'));
  });

  it('ohne ?k= weder Schalter noch Endpunkt', () => {
    const dienst = aufsetzen('?searchQuery=x', true);

    dienst.ankunftMelden();

    expect(dienst.wort).toBeNull();
    expect(stand).not.toHaveBeenCalled();
    http.expectNone((r) => r.url.endsWith('/api/v1/ankunft'));
  });

  it('bleibt bei einem Fehler still', () => {
    const dienst = aufsetzen('?k=bdk', true);

    dienst.ankunftMelden();

    http
      .expectOne((r) => r.url.endsWith('/api/v1/ankunft'))
      .flush(null, { status: 429, statusText: 'Too Many Requests' });
  });

  it('speichert nichts im Browser', () => {
    const vorher = Object.keys(localStorage).length;
    const sitzung = Object.keys(sessionStorage).length;
    const dienst = aufsetzen('?k=sticker', true);

    dienst.ankunftMelden();
    http.expectOne((r) => r.url.endsWith('/api/v1/ankunft')).flush({ gezaehlt: true });

    expect(Object.keys(localStorage).length).toBe(vorher);
    expect(Object.keys(sessionStorage).length).toBe(sitzung);
  });

  describe('erster Weg (k_erster_weg)', () => {
    const ERSTER_WEG = (r: { url: string }) => r.url.endsWith('/api/v1/erster-weg');

    it('meldet nur den ersten Schritt der Seite, mit Wort und Schritt im Body, still', () => {
      const dienst = aufsetzen('?k=G1', true);

      dienst.ersterSchritt('perle_ueben');
      dienst.ersterSchritt('gesucht');
      dienst.ersterSchritt('kopiert');

      const anfrage = http.expectOne(ERSTER_WEG);
      expect(anfrage.request.method).toBe('POST');
      expect(anfrage.request.body).toEqual({ k: 'g1', schritt: 'perle_ueben' });
      expect(anfrage.request.context.get(STILLE_ABFRAGE)).toBeTrue();
      expect(stand).toHaveBeenCalledOnceWith('k_erster_weg');
      anfrage.flush({ gezaehlt: true });
    });

    it('Schalter aus oder unbekannt: nichts, und ein späterer Schritt ist kein erster', () => {
      for (const schalter of [false, null]) {
        TestBed.resetTestingModule();
        const dienst = aufsetzen('?k=bdk', schalter);

        dienst.ersterSchritt('gesucht');
        dienst.ersterSchritt('kopiert');

        http.expectNone(ERSTER_WEG);
        expect(stand).toHaveBeenCalledTimes(1);
      }
    });

    it('ohne ?k= weder Schalter noch Endpunkt', () => {
      const dienst = aufsetzen('?searchQuery=x', true);

      dienst.ersterSchritt('gesucht');

      expect(stand).not.toHaveBeenCalled();
      http.expectNone(ERSTER_WEG);
    });

    it('unabhängig von der Ankunft: beide melden je einmal', () => {
      const dienst = aufsetzen('?k=sticker', true);

      dienst.ankunftMelden();
      dienst.ersterSchritt('kopiert');

      http.expectOne((r) => r.url.endsWith('/api/v1/ankunft')).flush({ gezaehlt: true });
      http.expectOne(ERSTER_WEG).flush({ gezaehlt: true });
    });

    it('bleibt bei einem Fehler still und speichert nichts im Browser', () => {
      const vorher = Object.keys(localStorage).length;
      const sitzung = Object.keys(sessionStorage).length;
      const dienst = aufsetzen('?k=bdk', true);

      dienst.ersterSchritt('gepostet');
      http.expectOne(ERSTER_WEG).flush(null, { status: 429, statusText: 'Too Many Requests' });

      expect(Object.keys(localStorage).length).toBe(vorher);
      expect(Object.keys(sessionStorage).length).toBe(sitzung);
    });
  });
});

describe('ohneKampagnenwort', () => {
  it('nimmt nur k heraus, andere Parameter und Anker bleiben', () => {
    expect(ohneKampagnenwort('/search?k=m1')).toBe('/search');
    expect(ohneKampagnenwort('/search?k=m1&rundgang=antwort-finden')).toBe('/search?rundgang=antwort-finden');
    expect(ohneKampagnenwort('/search?q=1&k=m2#suche')).toBe('/search?q=1#suche');
  });

  it('ohne k: null, nichts zu tun', () => {
    for (const url of ['/', '/search', '/search?q=1', '/search#k=m1']) {
      expect(ohneKampagnenwort(url)).withContext(url).toBeNull();
    }
  });
});

describe('KampagnenwortService: ?k= aus der Adresse nehmen', () => {
  function aufsetzen(suche: string, url: string) {
    const events = new Subject<unknown>();
    const router = { events, url, navigateByUrl: jasmine.createSpy('navigateByUrl').and.resolveTo(true) };
    TestBed.configureTestingModule({
      providers: [
        { provide: DOCUMENT, useValue: { location: { search: suche } } },
        { provide: FunktionenService, useValue: { stand$: () => of(false) } },
        { provide: Router, useValue: router },
      ],
    });
    const dienst = TestBed.inject(KampagnenwortService);
    dienst.ausAdresseNehmen(TestBed.inject(DestroyRef));
    return { dienst, events, router };
  }

  it('nach der ersten Navigation ohne neuen Verlaufseintrag, das Wort bleibt im Speicher', () => {
    const { dienst, events, router } = aufsetzen('?k=m1', '/search?k=m1');

    expect(router.navigateByUrl).not.toHaveBeenCalled();
    events.next(new NavigationEnd(1, '/?k=m1', '/search?k=m1'));
    events.next(new NavigationEnd(2, '/search', '/search'));

    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/search', { replaceUrl: true });
    expect(dienst.wort).toBe('m1');
  });

  it('ohne Wort: hört gar nicht hin', () => {
    const { events, router } = aufsetzen('', '/search');
    events.next(new NavigationEnd(1, '/', '/search'));
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });
});
