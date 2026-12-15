import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';

import { HAEPPCHEN_SERIE_URL, HaeppchenService, WochenSerie } from './haeppchen.service';
import { FunktionenService } from './funktionen.service';
import { STILLE_ABFRAGE } from '../shared/selbst-nachladen';

describe('HaeppchenService.serie (Schalter wochen_serie)', () => {
  let http: HttpTestingController;
  let schalter: boolean | null;

  function dienst(): HaeppchenService {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: { stand$: () => of(schalter) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    return TestBed.inject(HaeppchenService);
  }

  afterEach(() => http.verify());

  it('fragt nicht, solange der Schalter sicher aus ist', () => {
    schalter = false;
    let ergebnis: WochenSerie | null | undefined;
    dienst().serie().subscribe((s) => (ergebnis = s));
    http.expectNone(HAEPPCHEN_SERIE_URL);
    expect(ergebnis).toBeNull();
  });

  it('liest still; nicht sichtbar oder aus heißt null', () => {
    schalter = null;
    const d = dienst();
    for (const antwort of [{ aktiv: false }, { aktiv: true, sichtbar: false }]) {
      let ergebnis: WochenSerie | null | undefined;
      d.serie().subscribe((s) => (ergebnis = s));
      const anfrage = http.expectOne(HAEPPCHEN_SERIE_URL);
      expect(anfrage.request.context.get(STILLE_ABFRAGE)).toBeTrue();
      anfrage.flush(antwort);
      expect(ergebnis).toBeNull();
    }
  });

  it('übernimmt Zahl, Rekord, Pause und nur bekannte Wochen; ein Fehler heißt null', () => {
    schalter = true;
    const d = dienst();
    let ergebnis: WochenSerie | null | undefined;
    d.serie().subscribe((s) => (ergebnis = s));
    http.expectOne(HAEPPCHEN_SERIE_URL).flush({ aktiv: true, sichtbar: true, zahl: 3, rekord: 5, pause_genutzt: true, wochen: ['ja', 'pause', 'x', 'offen'] });
    expect(ergebnis).toEqual({ zahl: 3, rekord: 5, pause_genutzt: true, wochen: ['ja', 'pause', 'offen'] });

    d.serie().subscribe((s) => (ergebnis = s));
    http.expectOne(HAEPPCHEN_SERIE_URL).flush('weg', { status: 500, statusText: 'Fehler' });
    expect(ergebnis).toBeNull();
  });
});
