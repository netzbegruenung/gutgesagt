import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { UEBUNG_WUNSCH_STAND_URL, UEBUNG_WUNSCH_URL, UebungWunschService } from './uebung-wunsch.service';

describe('UebungWunschService', () => {
  function starten(): { service: UebungWunschService; http: HttpTestingController } {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { service: TestBed.inject(UebungWunschService), http: TestBed.inject(HttpTestingController) };
  }

  it('gibt den Stand des Servers weiter', () => {
    const { service, http } = starten();
    let ergebnis: unknown = 'offen';
    service.stand().subscribe((s) => (ergebnis = s));
    http.expectOne(UEBUNG_WUNSCH_STAND_URL).flush({ angemeldet: true, meine: false, anzahl: null });
    expect(ergebnis).toEqual({ angemeldet: true, meine: false, anzahl: null });
  });

  it('gibt bei einem HTTP-Fehler null', () => {
    const { service, http } = starten();
    let ergebnis: unknown = 'offen';
    service.stand().subscribe((s) => (ergebnis = s));
    http.expectOne(UEBUNG_WUNSCH_STAND_URL).flush(null, { status: 500, statusText: 'Fehler' });
    expect(ergebnis).toBeNull();
  });

  it('setzt per PUT und nimmt per DELETE zurück', () => {
    const { service, http } = starten();
    service.setzen(true).subscribe();
    expect(http.expectOne(UEBUNG_WUNSCH_URL).request.method).toBe('PUT');
    service.setzen(false).subscribe();
    expect(http.expectOne(UEBUNG_WUNSCH_URL).request.method).toBe('DELETE');
  });
});
