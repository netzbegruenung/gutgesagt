import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';

import { HAEPPCHEN_REGELN_URL, HaeppchenService, SpickzettelRegel } from './haeppchen.service';
import { FunktionenService } from './funktionen.service';
import { STILLE_ABFRAGE } from '../shared/selbst-nachladen';

describe('HaeppchenService.regeln (Reiter Spickzettel, ADR 0007)', () => {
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
    let ergebnis: SpickzettelRegel[] | undefined;
    dienst().regeln().subscribe((r) => (ergebnis = r));
    http.expectNone(HAEPPCHEN_REGELN_URL);
    expect(ergebnis).toEqual([]);
  });

  it('liest still und lässt Einträge ohne Regel weg', () => {
    schalter = null;
    let ergebnis: SpickzettelRegel[] | undefined;
    dienst().regeln().subscribe((r) => (ergebnis = r));
    const anfrage = http.expectOne(HAEPPCHEN_REGELN_URL);
    expect(anfrage.request.context.get(STILLE_ABFRAGE)).toBeTrue();
    anfrage.flush({ aktiv: true, regeln: [{ regel: 'Frag nach dem Wie.', antwort: 'Wie genau?' }, { antwort: 'ohne Regel' }] });
    expect(ergebnis).toEqual([{ regel: 'Frag nach dem Wie.', antwort: 'Wie genau?' }]);
  });

  it('aus, 404 oder Fehler: leer', () => {
    schalter = true;
    const d = dienst();
    const ergebnisse: SpickzettelRegel[][] = [];
    d.regeln().subscribe((r) => ergebnisse.push(r));
    http.expectOne(HAEPPCHEN_REGELN_URL).flush({ aktiv: false });
    d.regeln().subscribe((r) => ergebnisse.push(r));
    http.expectOne(HAEPPCHEN_REGELN_URL).flush('weg', { status: 404, statusText: 'Not Found' });
    d.regeln().subscribe((r) => ergebnisse.push(r));
    http.expectOne(HAEPPCHEN_REGELN_URL).flush('kaputt', { status: 500, statusText: 'Server Error' });
    expect(ergebnisse).toEqual([[], [], []]);
  });
});
