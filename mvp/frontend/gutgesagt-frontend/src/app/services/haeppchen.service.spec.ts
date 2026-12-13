import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../environments/environment';
import { FunktionenService } from './funktionen.service';
import { HaeppchenService } from './haeppchen.service';
import { PunkteflugMeldungService } from '../shared/punkteflug/punkteflug-meldung.service';

const URL = `${environment.baseUrl}/api/v1/haeppchen/geuebt`;

describe('HaeppchenService.geuebt: Punkte-Aktion für die Einladungskarte (10.12.2026)', () => {
  let http: HttpTestingController;
  let dienst: HaeppchenService;
  let aktionen: number;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: { an: () => signal(true) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    dienst = TestBed.inject(HaeppchenService);
    aktionen = 0;
    spyOn(TestBed.inject(PunkteflugMeldungService), 'melden').and.callFake(() => { aktionen++; });
  });

  afterEach(() => http.verify());

  it('mit Schalter meldet ein geübtes Häppchen die Aktion, auch ohne punkteflug', () => {
    dienst.geuebt('2026-12-07', 'antworten', true).subscribe();
    http.expectOne(URL).flush({ aktiv: true, punkteflug: null });
    expect(aktionen).toBe(1);
  });

  it('mit Schalter aus (aktiv: false) gibt es für niemanden Punkte: keine Aktion', () => {
    dienst.geuebt('2026-12-07', 'antworten', true).subscribe();
    http.expectOne(URL).flush({ aktiv: false });
    expect(aktionen).toBe(0);
  });

  it('ein Fehler meldet keine Aktion', () => {
    dienst.geuebt('2026-12-07', 'antworten', true).subscribe();
    http.expectOne(URL).flush('kaputt', { status: 500, statusText: 'Server Error' });
    expect(aktionen).toBe(0);
  });
});
