import { TestBed } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BehaviorSubject } from 'rxjs';

import { STILLE_ABFRAGE } from '../shared/selbst-nachladen';
import { Art9EinwilligungZustand, Art9Zustand } from './art9-einwilligung-zustand';
import { FunktionenService } from './funktionen.service';
import { SPICKZETTEL_KONTO_URL, SpickzettelKontoService } from './spickzettel-konto.service';

describe('SpickzettelKontoService (Jura 10.12.2026)', () => {
  let an: WritableSignal<boolean>;
  let zustand: BehaviorSubject<Art9Zustand>;
  let service: SpickzettelKontoService;
  let http: HttpTestingController;

  beforeEach(() => {
    an = signal(true);
    zustand = new BehaviorSubject<Art9Zustand>('eingewilligt');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: { an: () => an.asReadonly() } },
        { provide: Art9EinwilligungZustand, useValue: { zustand$: zustand.asObservable() } },
      ],
    });
    service = TestBed.inject(SpickzettelKontoService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('ohne Art.-9-Einwilligung oder ohne Schalter: nichts ins Konto, nichts gefragt', () => {
    zustand.next('fehlt');
    service.merken('2026-12-07', 'antworten');
    let liste: unknown;
    service.laden().subscribe((l) => (liste = l));
    expect(liste).toEqual([]);

    zustand.next('eingewilligt');
    an.set(false);
    service.merken('2026-12-07', 'antworten');

    http.expectNone(() => true);
    expect(service.bereit()).toBeFalse();
  });

  it('mit Einwilligung: merkt still Woche und Art, ohne Text', () => {
    service.merken('2026-12-07', 'antworten');

    const anfrage = http.expectOne(`${SPICKZETTEL_KONTO_URL}/2026-12-07/antworten`);
    expect(anfrage.request.method).toBe('PUT');
    expect(anfrage.request.body).toBeNull();
    expect(anfrage.request.context.get(STILLE_ABFRAGE)).toBeTrue();
    anfrage.flush(null, { status: 500, statusText: 'Fehler' });
  });

  it('lädt still und gibt bei Fehler eine leere Liste', () => {
    let liste: unknown;
    service.laden().subscribe((l) => (liste = l));
    http.expectOne(SPICKZETTEL_KONTO_URL).flush(null, { status: 500, statusText: 'Fehler' });
    expect(liste).toEqual([]);
  });

  it('Übernahme schickt nur Woche und Art', () => {
    let zahl = -1;
    service.uebernehmen([{ woche: '2026-12-07', art: 'einladen' }]).subscribe((n) => (zahl = n));
    const anfrage = http.expectOne(`${SPICKZETTEL_KONTO_URL}/uebernahme`);
    expect(anfrage.request.body).toEqual({ haeppchen: [{ woche: '2026-12-07', art: 'einladen' }] });
    anfrage.flush({ uebernommen: 1 });
    expect(zahl).toBe(1);
  });

  it('„Nein“ gilt bis zum nächsten Wechsel der Einwilligung', () => {
    service.ablehnen();
    expect(service.uebernahmeAbgelehnt()).toBeTrue();
    zustand.next('fehlt');
    expect(service.uebernahmeAbgelehnt()).toBeFalse();
  });

  it('Entfernen geht auch ohne Einwilligung', () => {
    zustand.next('fehlt');
    service.entfernen({ woche: '2026-12-07', art: 'antworten' }).subscribe();
    expect(http.expectOne(`${SPICKZETTEL_KONTO_URL}/2026-12-07/antworten`).request.method).toBe('DELETE');
  });
});
