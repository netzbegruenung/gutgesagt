import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { FunktionenService } from './funktionen.service';
import { UEBUNG_WUNSCH_STAND_URL, UEBUNG_WUNSCH_URL, UebungWunschService } from './uebung-wunsch.service';

describe('UebungWunschService', () => {
  function starten(an: boolean | null): { service: UebungWunschService; http: HttpTestingController } {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: { stand$: () => of(an) } },
      ],
    });
    return { service: TestBed.inject(UebungWunschService), http: TestBed.inject(HttpTestingController) };
  }

  it('fragt bei sicher ausgeschaltetem Schalter nichts', () => {
    const { service, http } = starten(false);
    let ergebnis: unknown = 'offen';
    service.stand().subscribe((s) => (ergebnis = s));
    http.expectNone(UEBUNG_WUNSCH_STAND_URL);
    expect(ergebnis).toBeNull();
  });

  it('gibt bei aktiv: false null', () => {
    const { service, http } = starten(true);
    let ergebnis: unknown = 'offen';
    service.stand().subscribe((s) => (ergebnis = s));
    http.expectOne(UEBUNG_WUNSCH_STAND_URL).flush({ aktiv: false, gespeichert: true, angemeldet: true, meine: false, anzahl: null });
    expect(ergebnis).toBeNull();
  });

  it('gibt bei einem HTTP-Fehler null', () => {
    const { service, http } = starten(null);
    let ergebnis: unknown = 'offen';
    service.stand().subscribe((s) => (ergebnis = s));
    http.expectOne(UEBUNG_WUNSCH_STAND_URL).flush(null, { status: 500, statusText: 'Fehler' });
    expect(ergebnis).toBeNull();
  });

  it('setzt per PUT und nimmt per DELETE zurück', () => {
    const { service, http } = starten(true);
    service.setzen(true).subscribe();
    expect(http.expectOne(UEBUNG_WUNSCH_URL).request.method).toBe('PUT');
    service.setzen(false).subscribe();
    expect(http.expectOne(UEBUNG_WUNSCH_URL).request.method).toBe('DELETE');
  });
});
