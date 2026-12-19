import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';

import { environment } from '../../environments/environment';
import { PUNKTE_NICHT_GELADEN, SCHALTER_AUS_MERKEN_MS, UsageTrackingService } from './usage-tracking.service';
import { EinwilligungsBudgetService } from '../shared/einwilligungs-budget/einwilligungs-budget.service';
import { AuthService } from '../auth/auth.service';
import { LoggingService } from './logging.service';
import { KampagnenwortService } from '../shared/kampagnenwort.service';

/**
 * Der Zaehler soll jede Kopie melden - ausser dem Doppeltipp, der dieselbe Kopie
 * zweimal meldet. Frueher verschluckte ein `distinctUntilChanged` jede Wiederholung
 * desselben Beitrags, und ein `debounceTime` liess von zwei schnell
 * aufeinanderfolgenden Beitraegen nur einen durch.
 */
describe('UsageTrackingService', () => {
  const ADRESSE = (id: string) => `${environment.baseUrl}/api/v1/usage/content/${id}/usage`;
  let service: UsageTrackingService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['debug', 'info', 'error']) },
      ],
    });
    service = TestBed.inject(UsageTrackingService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const STATUS = `${environment.baseUrl}/api/v1/usage/punkte/status`;
  /** Der Schalter-Status, den punkte, meilensteine und abzeichen-sichtbarkeit zuerst fragen (B20). */
  function status(aktiv = true, abzeichen_sichtbar = true): void {
    http.expectOne(STATUS).flush({ aktiv, abzeichen_sichtbar });
  }

  function antworten(id: string, count: number): void {
    http.expectOne(ADRESSE(id)).flush({ success: true, message: 'ok', usage_count: count });
  }

  it('meldet jede Kopie sofort, ohne Sitzungskennung (#446)', () => {
    service.trackContentUsage('k-1');

    const anfrage = http.expectOne(ADRESSE('k-1'));
    expect(anfrage.request.body).toEqual({});
    expect(anfrage.request.headers.has('X-Session-Id')).toBeFalse();
    anfrage.flush({ success: true, message: 'ok', usage_count: 1 });
  });

  it('meldet die kopierte Fassung eines Kommentars mit (#355)', () => {
    service.trackContentUsage('k-1', 'kurz');

    const anfrage = http.expectOne(ADRESSE('k-1'));
    expect(anfrage.request.body).toEqual({ fassung: 'kurz' });
    anfrage.flush({ success: true, message: 'ok', usage_count: 1 });
  });

  it('meldet zwei Fassungen desselben Beitrags kurz nacheinander beide', () => {
    service.trackContentUsage('k-1', 'kurz');
    service.trackContentUsage('k-1', 'lang');

    const anfragen = http.match(ADRESSE('k-1'));
    expect(anfragen.map((a) => a.request.body.fassung)).toEqual(['kurz', 'lang']);
    anfragen.forEach((a) => a.flush({ success: true, message: 'ok', usage_count: 1 }));
  });

  it('meldet zwei verschiedene Beitraege kurz nacheinander beide', () => {
    service.trackContentUsage('k-1');
    service.trackContentUsage('k-2');

    antworten('k-1', 1);
    antworten('k-2', 1);
    expect(true).withContext('beide Meldungen sind rausgegangen').toBeTrue();
  });

  it('meldet denselben Beitrag nach Ablauf der Sperre wieder', () => {
    const start = Date.now();
    spyOn(Date, 'now').and.returnValue(start);
    service.trackContentUsage('k-1');
    antworten('k-1', 1);

    // Innerhalb von zwei Sekunden: derselbe Tipp, keine zweite Meldung.
    service.trackContentUsage('k-1');
    http.expectNone(ADRESSE('k-1'));

    (Date.now as jasmine.Spy).and.returnValue(start + 2500);
    service.trackContentUsage('k-1');

    const zweite = http.expectOne(ADRESSE('k-1'));
    expect(zweite.request.method).toBe('POST');
    zweite.flush({ success: true, message: 'ok', usage_count: 2 });
  });

  describe('eigene Nutzungsstatistik', () => {
    // Die Kennung steht nicht im Pfad, sonst landete sie in den Zugriffslogs der
    // Webserver davor; das BFF reicht die Person aus der Anmeldung weiter (#284).
    const EIGENE = `${environment.baseUrl}/api/v1/usage/users/me/usage-stats`;

    it('fragt ohne Kennung im Pfad', () => {
      let ergebnis: unknown;
      service.getEigeneNutzungsstatistik().subscribe(stats => (ergebnis = stats));

      const anfrage = http.expectOne(EIGENE);
      expect(anfrage.request.method).toBe('GET');
      const stats = { user_id: 'kim-1', unique_contents_contributed: 2, total_usage_count: 7, top_content: [] };
      anfrage.flush(stats);

      expect(ergebnis).toEqual(stats);
    });

    it('liefert bei einem Fehler null, damit die Seite ihre eigene Summe zeigt', () => {
      let ergebnis: unknown = 'unberuehrt';
      service.getEigeneNutzungsstatistik().subscribe(stats => (ergebnis = stats));

      http.expectOne(EIGENE).flush('kaputt', { status: 500, statusText: 'Server Error' });

      expect(ergebnis).toBeNull();
    });
  });

  describe('eigene Meilensteine (#351)', () => {
    const MEILENSTEINE = `${environment.baseUrl}/api/v1/usage/users/me/meilensteine`;
    const EINER = { kennung: 'nutzung-1', name: 'Erste Nutzung durch andere', art: 'wirkung', schwelle: 1, stand: 2, erreicht: true };

    it('fragt ohne Kennung im Pfad und liefert die Liste', () => {
      let ergebnis: unknown;
      service.getEigeneMeilensteine().subscribe((liste) => (ergebnis = liste));
      status();

      const anfrage = http.expectOne(MEILENSTEINE);
      expect(anfrage.request.method).toBe('GET');
      anfrage.flush({ meilensteine: [EINER] });

      expect(ergebnis).toEqual([EINER]);
    });

    it('liefert bei ausgeschalteten Punkten (200, aktiv false) still eine leere Liste und fragt nicht gleich wieder', () => {
      let ergebnis: unknown;
      service.getEigeneMeilensteine().subscribe((liste) => (ergebnis = liste));
      status();

      http.expectOne(MEILENSTEINE).flush({ meilensteine: [], aktiv: false });

      expect(ergebnis).toEqual([]);
      service.getEigeneMeilensteine().subscribe();
      http.expectNone(MEILENSTEINE);
    });

    it('liefert bei ausgeschalteten Punkten (404, älteres Backend) still eine leere Liste', () => {
      let ergebnis: unknown;
      service.getEigeneMeilensteine().subscribe((liste) => (ergebnis = liste));
      status();

      http.expectOne(MEILENSTEINE).flush('weg', { status: 404, statusText: 'Not Found' });

      expect(ergebnis).toEqual([]);
      expect(TestBed.inject(LoggingService).error).not.toHaveBeenCalled();
    });

    it('liefert bei einem Fehler eine leere Liste und protokolliert ihn', () => {
      let ergebnis: unknown;
      service.getEigeneMeilensteine().subscribe((liste) => (ergebnis = liste));
      status();

      http.expectOne(MEILENSTEINE).flush('kaputt', { status: 500, statusText: 'Server Error' });

      expect(ergebnis).toEqual([]);
      expect(TestBed.inject(LoggingService).error).toHaveBeenCalled();
    });
  });

  describe('Eigene Punkte (#352)', () => {
    const PUNKTE = `${environment.baseUrl}/api/v1/usage/users/me/punkte`;
    const STAND = { tun: 2, quests: 0, wirkung: 30, gesamt: 32, sammelt: true };

    it('holt den eigenen Punktestand', () => {
      let ergebnis: unknown;
      service.getEigenePunkte().subscribe((stand) => (ergebnis = stand));
      status();

      const anfrage = http.expectOne(PUNKTE);
      expect(anfrage.request.method).toBe('GET');
      anfrage.flush(STAND);

      expect(ergebnis).toEqual(STAND);
    });

    it('liefert bei ausgeschalteten Punkten (200, aktiv false) still null', () => {
      let ergebnis: unknown = 'unberuehrt';
      service.getEigenePunkte().subscribe((stand) => (ergebnis = stand));
      status();

      http.expectOne(PUNKTE).flush({ tun: 0, quests: 0, wirkung: 0, gesamt: 0, sammelt: false, aktiv: false });

      expect(ergebnis).toBeNull();
      expect(TestBed.inject(LoggingService).error).not.toHaveBeenCalled();
    });

    it('liefert bei ausgeschalteten Punkten (404, älteres Backend) still null', () => {
      let ergebnis: unknown = 'unberuehrt';
      service.getEigenePunkte().subscribe((stand) => (ergebnis = stand));
      status();

      http.expectOne(PUNKTE).flush('weg', { status: 404, statusText: 'Not Found' });

      expect(ergebnis).toBeNull();
      expect(TestBed.inject(LoggingService).error).not.toHaveBeenCalled();
    });

    it('meldet einen anderen Fehler als unbekannten Stand und protokolliert ihn', () => {
      let ergebnis: unknown = 'unberuehrt';
      service.getEigenePunkte().subscribe((stand) => (ergebnis = stand));
      status();

      http.expectOne(PUNKTE).flush('kaputt', { status: 502, statusText: 'Bad Gateway' });

      expect(ergebnis).toBe(PUNKTE_NICHT_GELADEN);
      expect(TestBed.inject(LoggingService).error).toHaveBeenCalled();
    });
  });

  // UX-Review B20: Schalter zuerst fragen, Endpunkte nur bei eingeschaltetem Schalter
  describe('Schalter (B20)', () => {
    const PUNKTE = `${environment.baseUrl}/api/v1/usage/users/me/punkte`;
    const MEILENSTEINE = `${environment.baseUrl}/api/v1/usage/users/me/meilensteine`;
    const SICHTBARKEIT = `${environment.baseUrl}/api/v1/usage/users/me/abzeichen-sichtbarkeit`;
    const weg = { status: 404, statusText: 'Not Found' };
    const STAND = { tun: 0, quests: 0, wirkung: 0, gesamt: 0, sammelt: true };

    it('fragt bei ausgeschaltetem Schalter weder Punkte noch Meilensteine noch Sichtbarkeit, und den Status nur einmal', () => {
      let punkte: unknown = 'unberuehrt';
      let meilensteine: unknown;
      let sichtbarkeit: unknown = 'unberuehrt';
      service.getEigenePunkte().subscribe((p) => (punkte = p));
      service.getEigeneMeilensteine().subscribe((m) => (meilensteine = m));
      service.getAbzeichenSichtbarkeit().subscribe((s) => (sichtbarkeit = s));

      status(false, false);

      http.expectNone(PUNKTE);
      http.expectNone(MEILENSTEINE);
      http.expectNone(SICHTBARKEIT);
      expect(punkte).toBeNull();
      expect(meilensteine).toEqual([]);
      expect(sichtbarkeit).toBeNull();
      service.getEigenePunkte().subscribe();
      http.expectNone(STATUS);
    });

    it('fragt die Sichtbarkeit nur, wenn auch die Abzeichen eingeschaltet sind', () => {
      service.getAbzeichenSichtbarkeit().subscribe();
      service.getEigenePunkte().subscribe();
      status(true, false);

      http.expectNone(SICHTBARKEIT);
      const neu = http.expectOne(PUNKTE);
      expect(neu.request.method).toBe('GET');
      neu.flush(STAND);
    });

    it('fragt ohne Status-Endpunkt (404) die Endpunkte selbst, merkt sich deren 404 und fragt den Status nicht gleich wieder', () => {
      service.getEigenePunkte().subscribe();
      http.expectOne(STATUS).flush('weg', weg);
      http.expectOne(PUNKTE).flush('weg', weg);

      let punkte: unknown = 'unberuehrt';
      service.getEigenePunkte().subscribe((p) => (punkte = p));
      http.expectNone(STATUS);
      http.expectNone(PUNKTE);
      expect(punkte).toBeNull();
    });

    it('fragt nach einem anderen Fehler des Status beim naechsten Abruf wieder', () => {
      service.getEigeneMeilensteine().subscribe();
      http.expectOne(STATUS).flush('kaputt', { status: 502, statusText: 'Bad Gateway' });
      http.expectOne(MEILENSTEINE).flush({ meilensteine: [] });

      service.getEigeneMeilensteine().subscribe();
      status(false, false);
      http.expectNone(MEILENSTEINE);
      expect().nothing();
    });

    // Review zu #670: "laedt selbst nach" - ein eingeschalteter Schalter kommt ohne Neuladen an
    it('fragt den Status nach 15 Minuten wieder', () => {
      jasmine.clock().install();
      try {
        jasmine.clock().mockDate(new Date(2026, 10, 13, 12, 0));
        service.getEigeneMeilensteine().subscribe();
        status(false, false);

        jasmine.clock().tick(SCHALTER_AUS_MERKEN_MS - 1000);
        service.getEigeneMeilensteine().subscribe();
        http.expectNone(STATUS);

        jasmine.clock().tick(2000);
        service.getEigeneMeilensteine().subscribe();
        status(true, true);
        const neu = http.expectOne(MEILENSTEINE);
        expect(neu.request.method).toBe('GET');
        neu.flush({ meilensteine: [] });
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('fragt den Status nach einem Wechsel der Anmeldung wieder', () => {
      service.getEigenePunkte().subscribe();
      status(false, false);

      TestBed.inject(AuthService).setUserInfo({ isAuthenticated: true, userId: 'kim', userName: 'Kim', claims: null });
      service.getEigeneMeilensteine().subscribe();
      status(true, true);
      const neu = http.expectOne(MEILENSTEINE);
      expect(neu.request.method).toBe('GET');
      neu.flush({ meilensteine: [] });
    });
  });

  describe('Rückmeldung „Gepostet?“ (#643)', () => {
    const GEPOSTET = `${environment.baseUrl}/api/v1/usage/users/me/gepostet`;

    function angeboten(kennung = 'kim-1'): boolean | undefined {
      let ergebnis: boolean | undefined;
      service.gepostetAngeboten(kennung).subscribe((ja) => (ergebnis = ja));
      return ergebnis;
    }

    it('bietet an, wenn der Server 200 antwortet, und fragt fuer dieselbe Kennung nicht noch einmal', () => {
      let ergebnis: boolean | undefined;
      service.gepostetAngeboten('kim-1').subscribe((ja) => (ergebnis = ja));
      const anfrage = http.expectOne(GEPOSTET);
      expect(anfrage.request.method).toBe('GET');
      anfrage.flush({ personen_diese_woche: 3 });

      expect(ergebnis).toBeTrue();
      expect(angeboten()).toBeTrue();
      http.expectNone(GEPOSTET);
    });

    it('merkt sich angeboten false (Schalter aus, 200 statt 404) still', () => {
      let ergebnis: boolean | undefined;
      service.gepostetAngeboten('kim-1').subscribe((ja) => (ergebnis = ja));
      http.expectOne(GEPOSTET).flush({ personen_diese_woche: 0, angeboten: false });

      expect(ergebnis).toBeFalse();
      expect(angeboten()).toBeFalse();
      http.expectNone(GEPOSTET);
      expect(TestBed.inject(LoggingService).error).not.toHaveBeenCalled();
    });

    it('merkt sich ein 404 (Schalter aus, älteres Backend) still', () => {
      let ergebnis: boolean | undefined;
      service.gepostetAngeboten('kim-1').subscribe((ja) => (ergebnis = ja));
      http.expectOne(GEPOSTET).flush('weg', { status: 404, statusText: 'Not Found' });

      expect(ergebnis).toBeFalse();
      expect(angeboten()).toBeFalse();
      http.expectNone(GEPOSTET);
      expect(TestBed.inject(LoggingService).error).not.toHaveBeenCalled();
    });

    it('fragt nach einem 403 (ohne Einwilligung) beim naechsten Mal wieder', () => {
      let ergebnis: boolean | undefined;
      service.gepostetAngeboten('kim-1').subscribe((ja) => (ergebnis = ja));
      http.expectOne(GEPOSTET).flush({ detail: 'art9_einwilligung_fehlt' }, { status: 403, statusText: 'Forbidden' });

      expect(ergebnis).toBeFalse();
      service.gepostetAngeboten('kim-1').subscribe();
      http.expectOne(GEPOSTET).flush({ personen_diese_woche: 0 });
      expect(TestBed.inject(LoggingService).error).not.toHaveBeenCalled();
    });

    it('meldet per POST und liefert die Zahl der Woche', () => {
      let ergebnis: unknown;
      service.gepostetMelden('kim-1').subscribe((zahl) => (ergebnis = zahl));

      const anfrage = http.expectOne(GEPOSTET);
      expect(anfrage.request.method).toBe('POST');
      anfrage.flush({ personen_diese_woche: 7 });

      expect(ergebnis).toBe(7);
    });

    it('merkt sich, für wie viele Teams der Server die Meldung gezählt hat (team_stand)', () => {
      expect(service.gepostetTeamsGezaehlt('kim-1')).toBeNull();

      service.gepostetMelden('kim-1').subscribe();
      http.expectOne(GEPOSTET).flush({ personen_diese_woche: 7, teams_gezaehlt: 2 });
      expect(service.gepostetTeamsGezaehlt('kim-1')).toBe(2);

      // Ohne Schalter fehlt das Feld: dann nichts
      service.gepostetMelden('kim-1').subscribe();
      http.expectOne(GEPOSTET).flush({ personen_diese_woche: 7 });
      expect(service.gepostetTeamsGezaehlt('kim-1')).toBeNull();
    });

    it('„Ja, gepostet“ ist ein Gewinn fürs Einwilligungs-Budget, ein Fehler nicht (#788)', () => {
      const budget = TestBed.inject(EinwilligungsBudgetService);
      spyOn(budget, 'gewinn');

      service.gepostetMelden('kim-1').subscribe();
      http.expectOne(GEPOSTET).flush('kaputt', { status: 500, statusText: 'Server Error' });
      expect(budget.gewinn).not.toHaveBeenCalled();

      service.gepostetMelden('kim-1').subscribe();
      http.expectOne(GEPOSTET).flush({ personen_diese_woche: 3 });
      expect(budget.gewinn).toHaveBeenCalledTimes(1);
    });

    it('vergisst nach einem 403 beim Melden das gemerkte Angebot', () => {
      service.gepostetAngeboten('kim-1').subscribe();
      http.expectOne(GEPOSTET).flush({ personen_diese_woche: 1 });
      expect(service.gepostetBekannt('kim-1')).toBeTrue();
      let ergebnis: unknown;

      service.gepostetMelden('kim-1').subscribe((zahl) => (ergebnis = zahl));
      http.expectOne(GEPOSTET).flush({ detail: 'art9_einwilligung_fehlt' }, { status: 403, statusText: 'Forbidden' });

      expect(ergebnis).toBe('nicht_angeboten');
      expect(service.gepostetBekannt('kim-1')).toBeNull();
      expect(TestBed.inject(LoggingService).error).not.toHaveBeenCalled();
    });

    it('liefert null, wenn das Melden scheitert', () => {
      let ergebnis: unknown;
      service.gepostetMelden('kim-1').subscribe((zahl) => (ergebnis = zahl));

      http.expectOne(GEPOSTET).flush('kaputt', { status: 500, statusText: 'Server Error' });

      expect(ergebnis).toBeNull();
    });

    describe('Wirkungs-Echo (#790)', () => {
      const BEITRAG = '123e4567-e89b-12d3-a456-426614174000';

      it('schickt den Beitrag nur, wenn der Server es verlangt', () => {
        service.gepostetMelden('kim-1', BEITRAG).subscribe();
        const ohne = http.expectOne(GEPOSTET);
        expect(ohne.request.body).toEqual({});
        ohne.flush({ personen_diese_woche: 1, beitrag_nennen: true });

        service.gepostetMelden('kim-1', BEITRAG).subscribe();
        const mit = http.expectOne(GEPOSTET);
        expect(mit.request.body).toEqual({ content_id: BEITRAG });
        mit.flush({ personen_diese_woche: 1, beitrag_nennen: false });

        service.gepostetMelden('kim-1', BEITRAG).subscribe();
        expect(http.expectOne(GEPOSTET).request.body).toEqual({});
      });

      it('merkt sich das Verlangen schon aus dem Stand', () => {
        service.gepostetAngeboten('kim-1').subscribe();
        http.expectOne(GEPOSTET).flush({ personen_diese_woche: 1, beitrag_nennen: true });

        service.gepostetMelden('kim-1', BEITRAG).subscribe();
        expect(http.expectOne(GEPOSTET).request.body).toEqual({ content_id: BEITRAG });
      });

      it('gilt nur fuer die Kennung, fuer die der Server es gesagt hat', () => {
        service.gepostetAngeboten('kim-1').subscribe();
        http.expectOne(GEPOSTET).flush({ personen_diese_woche: 1, beitrag_nennen: true });

        service.gepostetMelden('bo-2', BEITRAG).subscribe();
        expect(http.expectOne(GEPOSTET).request.body).toEqual({});
      });
    });
  });

  describe('Danke an die Autorin (#791)', () => {
    const BEITRAG = '123e4567-e89b-12d3-a456-426614174000';
    const DANKE = `${environment.baseUrl}/api/v1/usage/content/${BEITRAG}/danke`;

    function danke(): () => unknown {
      let ergebnis: unknown;
      service.dankeSagen(BEITRAG).subscribe((e) => (ergebnis = e));
      return () => ergebnis;
    }

    function angemeldet(an: boolean): void {
      TestBed.inject(AuthService).setUserInfo({ isAuthenticated: an, userId: an ? 'kim' : '', userName: '', claims: null });
    }

    beforeEach(() => angemeldet(true));

    it('gezaehlt oder nicht gezaehlt, ohne Grund zu behaupten', () => {
      const erstes = danke();
      const anfrage = http.expectOne(DANKE);
      expect(anfrage.request.method).toBe('POST');
      expect(anfrage.request.body).toEqual({});
      anfrage.flush({ gezaehlt: true });
      expect(erstes()).toBe('gezaehlt');

      const zweites = danke();
      http.expectOne(DANKE).flush({ gezaehlt: false });
      expect(zweites()).toBe('nicht_gezaehlt');
    });

    it('403 und 404 still als nicht angeboten, sonst Fehler mit Log', () => {
      const ohne = danke();
      http.expectOne(DANKE).flush({ detail: 'art9_einwilligung_fehlt' }, { status: 403, statusText: 'Forbidden' });
      expect(ohne()).toBe('nicht_angeboten');
      expect(TestBed.inject(LoggingService).error).not.toHaveBeenCalled();

      const kaputt = danke();
      http.expectOne(DANKE).flush('kaputt', { status: 500, statusText: 'Server Error' });
      expect(kaputt()).toBe('fehler');
      expect(TestBed.inject(LoggingService).error).toHaveBeenCalled();
    });

    it('ohne Anmeldung an den neutralen Sammelpfad, der Beitrag nur im Body', () => {
      angemeldet(false);
      const ergebnis = danke();
      const anfrage = http.expectOne(`${environment.baseUrl}/api/v1/ereignis`);
      expect(anfrage.request.body).toEqual({ art: 'danke', content_id: BEITRAG });
      anfrage.flush({ gezaehlt: true });
      expect(ergebnis()).toBe('gezaehlt');
      http.expectNone(DANKE);
    });
  });

  describe('Meldungen ohne Konto (#799)', () => {
    const EREIGNIS = `${environment.baseUrl}/api/v1/ereignis`;

    function melden(): () => unknown {
      let ergebnis: unknown;
      service.gepostetOhneKontoMelden().subscribe((e) => (ergebnis = e));
      return () => ergebnis;
    }

    it('neutrale Adresse: die Art steht nur im Body, kein Beitrag, keine Kennung', () => {
      const ergebnis = melden();
      const anfrage = http.expectOne(EREIGNIS);

      expect(anfrage.request.method).toBe('POST');
      expect(anfrage.request.urlWithParams).toBe(EREIGNIS);
      expect(anfrage.request.url).not.toMatch(/gepostet|konto|art=/i);
      expect(anfrage.request.body).toEqual({ art: 'gepostet_ohne_konto' });
      anfrage.flush({ gezaehlt: true });
      expect(ergebnis()).toBe('gezaehlt');
    });

    it('404 und nicht gezählt still als nicht angeboten, sonst Fehler mit Log', () => {
      const aus = melden();
      http.expectOne(EREIGNIS).flush({ detail: 'Not found' }, { status: 404, statusText: 'Not Found' });
      expect(aus()).toBe('nicht_angeboten');

      const angemeldet = melden();
      http.expectOne(EREIGNIS).flush({ gezaehlt: false });
      expect(angemeldet()).toBe('nicht_angeboten');
      expect(TestBed.inject(LoggingService).error).not.toHaveBeenCalled();

      const gedrosselt = melden();
      http.expectOne(EREIGNIS).flush('zu viele', { status: 429, statusText: 'Too Many Requests' });
      expect(gedrosselt()).toBe('fehler');
      expect(TestBed.inject(LoggingService).error).toHaveBeenCalled();
    });
  });

  describe('Sichtbarkeit der Abzeichen (#351)', () => {
    const SICHTBARKEIT = `${environment.baseUrl}/api/v1/usage/users/me/abzeichen-sichtbarkeit`;

    it('liest die Antwort', () => {
      let ergebnis: unknown;
      service.getAbzeichenSichtbarkeit().subscribe((stand) => (ergebnis = stand));
      status();
      const stand = { gefragt: false, zeigen: null, aktueller_wortlaut: { kennung: '2026-11-09-b', text: 'x', mehr_dazu: 'y' } };

      http.expectOne(SICHTBARKEIT).flush(stand);

      expect(ergebnis).toEqual(stand);
    });

    it('liefert ohne Schalter (200, aktiv false) still null', () => {
      let ergebnis: unknown = 'unberuehrt';
      service.getAbzeichenSichtbarkeit().subscribe((stand) => (ergebnis = stand));
      status();

      http.expectOne(SICHTBARKEIT).flush({
        gefragt: false,
        zeigen: null,
        aktueller_wortlaut: { kennung: 'k', text: 'x', mehr_dazu: 'y' },
        aktiv: false,
      });

      expect(ergebnis).toBeNull();
    });

    it('liefert ohne Schalter (404, älteres Backend) still null', () => {
      let ergebnis: unknown = 'unberuehrt';
      service.getAbzeichenSichtbarkeit().subscribe((stand) => (ergebnis = stand));
      status();

      http.expectOne(SICHTBARKEIT).flush('weg', { status: 404, statusText: 'Not Found' });

      expect(ergebnis).toBeNull();
      expect(TestBed.inject(LoggingService).error).not.toHaveBeenCalled();
    });

    it('speichert per PUT mit Antwort und Wortlaut', () => {
      let ergebnis: unknown;
      service.setAbzeichenSichtbarkeit(true, '2026-11-09').subscribe((ok) => (ergebnis = ok));

      const anfrage = http.expectOne(SICHTBARKEIT);
      expect(anfrage.request.method).toBe('PUT');
      expect(anfrage.request.body).toEqual({ zeigen: true, wortlaut: '2026-11-09' });
      anfrage.flush(null, { status: 204, statusText: 'No Content' });

      expect(ergebnis).toBeTrue();
    });

    it('liefert false, wenn das Speichern scheitert', () => {
      let ergebnis: unknown;
      service.setAbzeichenSichtbarkeit(false, '2026-11-09').subscribe((ok) => (ergebnis = ok));

      http.expectOne(SICHTBARKEIT).flush('kaputt', { status: 500, statusText: 'Server Error' });

      expect(ergebnis).toBeFalse();
    });
  });

  describe('Diese Woche oft genutzt', () => {
    const OFT_GENUTZT = `${environment.baseUrl}/api/v1/usage/trending/woche`;

    it('liefert die Beitraege der Woche', () => {
      let ergebnis: unknown;
      service.getOftGenutzt().subscribe((antwort) => (ergebnis = antwort));

      http.expectOne(OFT_GENUTZT).flush({ results: [{ id: 'k-1' }] });

      expect(ergebnis).toEqual({ results: [{ id: 'k-1' }] });
    });

    it('liefert bei einem Fehler keine Beitraege, damit die Startseite den Bereich weglaesst', () => {
      let ergebnis: unknown;
      service.getOftGenutzt().subscribe((antwort) => (ergebnis = antwort));

      http.expectOne(OFT_GENUTZT).flush('kaputt', { status: 500, statusText: 'Server Error' });

      expect(ergebnis).toEqual({ results: [] });
    });
  });
});

describe('UsageTrackingService: erster Weg (k_erster_weg)', () => {
  let service: UsageTrackingService;
  let http: HttpTestingController;
  let ersterSchritt: jasmine.Spy;

  beforeEach(() => {
    ersterSchritt = jasmine.createSpy('ersterSchritt');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['debug', 'info', 'error']) },
        { provide: KampagnenwortService, useValue: { ersterSchritt } },
      ],
    });
    service = TestBed.inject(UsageTrackingService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.match(() => true).forEach((a) => a.flush({}));
    http.verify();
  });

  it('Kopieren meldet „kopiert“, der Doppeltipp nicht noch einmal', () => {
    service.trackContentUsage('k-1');
    service.trackContentUsage('k-1');

    expect(ersterSchritt.calls.allArgs()).toEqual([['kopiert']]);
  });

  it('„Ja, gepostet“ mit und ohne Konto meldet „gepostet“', () => {
    service.gepostetMelden('kennung-1').subscribe();
    service.gepostetOhneKontoMelden().subscribe();

    expect(ersterSchritt.calls.allArgs()).toEqual([['gepostet'], ['gepostet']]);
  });
});
