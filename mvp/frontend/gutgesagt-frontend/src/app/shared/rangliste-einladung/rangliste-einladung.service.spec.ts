import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../environments/environment';
import { FunktionenService } from '../../services/funktionen.service';
import { AuthService } from '../../auth/auth.service';
import { EinwilligungsBudgetService } from '../einwilligungs-budget/einwilligungs-budget.service';
import { ABSTAND_NACH_LOB_MS } from '../einwilligungs-budget/einwilligungs-budget';
import { PunkteflugMeldungService } from '../punkteflug/punkteflug-meldung.service';
import { KARTE_WARTEN_MS, RanglisteEinladung, RanglisteEinladungService } from './rangliste-einladung.service';
import { BuehneService } from '../buehne/buehne.service';

const URL = `${environment.baseUrl}/api/v1/rangliste/einladung`;

const EINLADUNG: RanglisteEinladung = {
  zeigen: true,
  stufe: null,
  fortschritt: { teilnehmende: 7, ab: 6 },
  min_teilnehmende: 10,
};

describe('RanglisteEinladungService: einmal nach der ersten Punkte-Aktion (10.12.2026)', () => {
  let http: HttpTestingController;
  let dienst: RanglisteEinladungService;
  let meldung: PunkteflugMeldungService;
  let budget: EinwilligungsBudgetService;
  let jetzt: number;

  function bauen(schalter = true, angemeldet = true): void {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: { an: () => signal(schalter) } },
        { provide: AuthService, useValue: { getUserInfo: () => ({ isAuthenticated: angemeldet }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    budget = TestBed.inject(EinwilligungsBudgetService);
    jetzt = 1_000_000;
    budget.jetzt = () => jetzt;
    meldung = TestBed.inject(PunkteflugMeldungService);
    dienst = TestBed.inject(RanglisteEinladungService);
  }

  afterEach(() => http.verify());

  it('fragt nach einer Punkte-Aktion, zeigt die Karte und vermerkt sie gleich als gesehen', fakeAsync(() => {
    bauen();
    // Auch ohne punkteflug (Spielgefühl „Aus“ oder ohne Wahl) zählt die Aktion
    meldung.melden(null);
    tick(KARTE_WARTEN_MS - 1);
    http.expectNone(URL);
    tick(1);
    http.expectOne({ method: 'GET', url: URL }).flush(EINLADUNG);

    TestBed.tick();

    expect(dienst.sichtbar()).toEqual(EINLADUNG);
    http.expectOne({ method: 'POST', url: `${URL}/gesehen` }).flush(null, { status: 204, statusText: 'No Content' });
  }));

  it('wartet auf der Bühne, solange etwas anderes spricht; erst dann gilt sie als gesehen (Einführung A+)', fakeAsync(() => {
    bauen();
    const buehne = TestBed.inject(BuehneService);
    buehne.einmalig('punkteflug', 'rueckmeldung');
    meldung.melden(null);
    tick(KARTE_WARTEN_MS);
    http.expectOne(URL).flush(EINLADUNG);
    TestBed.tick();

    expect(dienst.karte()).toEqual(EINLADUNG);
    expect(dienst.sichtbar()).toBeNull();
    http.expectNone(`${URL}/gesehen`);

    buehne.abmelden('punkteflug');
    TestBed.tick();
    expect(dienst.sichtbar()).toEqual(EINLADUNG);
    http.expectOne(`${URL}/gesehen`).flush(null);

    // Einmal zu sehen, bleibt sie, auch wenn danach eine Rückmeldung spricht (Fokus darin)
    buehne.einmalig('punkteflug', 'rueckmeldung');
    TestBed.tick();
    expect(dienst.sichtbar()).toEqual(EINLADUNG);
  }));

  it('fragt höchstens einmal je Besuch, auch wenn der Server Nein sagt', fakeAsync(() => {
    bauen();
    meldung.melden(null);
    tick(KARTE_WARTEN_MS);
    http.expectOne(URL).flush({ ...EINLADUNG, zeigen: false });
    expect(dienst.karte()).toBeNull();

    meldung.melden(null);
    tick(KARTE_WARTEN_MS);
    http.expectNone(URL);
    expect(dienst.karte()).toBeNull();
  }));

  it('ohne Schalter fragt sie nie', fakeAsync(() => {
    bauen(false);
    meldung.melden(null);
    tick(KARTE_WARTEN_MS);
    http.expectNone(URL);
    expect(dienst.karte()).toBeNull();
  }));

  it('ohne Anmeldung fragt sie nicht (etwa „Ja, gepostet“ ohne Konto)', fakeAsync(() => {
    bauen(true, false);
    meldung.melden(null);
    tick(KARTE_WARTEN_MS);
    http.expectNone(URL);
    expect(dienst.karte()).toBeNull();
  }));

  it('stand in diesem Besuch schon eine Einwilligungsfrage, wartet sie auf einen späteren Besuch', fakeAsync(() => {
    bauen();
    budget.gezeigt('art9');
    meldung.melden(null);
    tick(KARTE_WARTEN_MS);
    http.expectNone(URL);
    expect(dienst.karte()).toBeNull();
  }));

  it('kommt eine Frage, während sie wartet, bleibt die Karte weg und nichts wird vermerkt', fakeAsync(() => {
    bauen();
    meldung.melden(null);
    budget.gezeigt('punkte');
    tick(KARTE_WARTEN_MS);
    http.expectOne(URL).flush(EINLADUNG);
    expect(dienst.karte()).toBeNull();
    http.expectNone(`${URL}/gesehen`);
  }));

  it('nach einem Lob wartet sie, bis es nicht mehr frisch ist', fakeAsync(() => {
    bauen();
    budget.gewinn();
    meldung.melden(null);
    tick(ABSTAND_NACH_LOB_MS - 1);
    http.expectNone(URL);
    tick(1);
    http.expectOne(URL).flush({ ...EINLADUNG, zeigen: false });
    expect(dienst.karte()).toBeNull();
  }));

  it('scheitert der Abruf, kommt keine Karte und kein Fehler', fakeAsync(() => {
    bauen();
    meldung.melden(null);
    tick(KARTE_WARTEN_MS);
    http.expectOne(URL).flush('kaputt', { status: 500, statusText: 'Server Error' });
    expect(dienst.karte()).toBeNull();
  }));

  it('schliessen nimmt die Karte weg', fakeAsync(() => {
    bauen();
    meldung.melden(null);
    tick(KARTE_WARTEN_MS);
    http.expectOne(URL).flush(EINLADUNG);
    TestBed.tick();
    http.expectOne(`${URL}/gesehen`).flush(null);

    dienst.schliessen();
    expect(dienst.karte()).toBeNull();
  }));
});
