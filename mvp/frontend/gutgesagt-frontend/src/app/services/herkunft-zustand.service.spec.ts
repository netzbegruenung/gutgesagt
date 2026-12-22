import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { environment } from '../../environments/environment';
import { FunktionenService } from './funktionen.service';
import { GepruefteHerkunft, HerkunftZustandService } from './herkunft-zustand.service';

const URL = `${environment.baseUrl}/api/v1/herkunft-zustand`;

describe('HerkunftZustandService (#1094)', () => {
  let http: HttpTestingController;
  let schalter: boolean | null;
  let ergebnis: ReadonlyMap<string, GepruefteHerkunft> | undefined;

  function fragen(ids: string[]): void {
    TestBed.inject(HerkunftZustandService).zustaende(ids).subscribe((z) => (ergebnis = z));
  }

  beforeEach(() => {
    schalter = true;
    ergebnis = undefined;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: { stand$: () => of(schalter) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('fragt mit den Kennungen und ordnet je Herkunft zu', () => {
    fragen(['r-1', 'r-2']);
    const anfrage = http.expectOne((r) => r.url === URL);
    expect(anfrage.request.params.getAll('id')).toEqual(['r-1', 'r-2']);
    anfrage.flush({ aktiv: true, zustaende: [{ herkunft_id: 'r-1', zustand: 'geht', geprueft_am: '2026-12-22T03:00:00Z' }] });
    expect(ergebnis!.get('r-1')!.zustand).toBe('geht');
    expect(ergebnis!.has('r-2')).toBeFalse();
  });

  for (const wert of [false, null]) {
    it(`fragt nicht, wenn der Schalter ${wert === null ? 'unbekannt' : 'aus'} ist`, () => {
      schalter = wert;
      fragen(['r-1']);
      http.expectNone((r) => r.url === URL);
      expect(ergebnis!.size).toBe(0);
    });
  }

  it('fragt ohne Links nicht und bleibt bei einem Fehler leer', () => {
    fragen([]);
    expect(ergebnis!.size).toBe(0);
    ergebnis = undefined;
    fragen(['r-1']);
    http.expectOne((r) => r.url === URL).flush(null, { status: 500, statusText: 'x' });
    expect(ergebnis!.size).toBe(0);
  });
});
