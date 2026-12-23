import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { Einwurf, EinwurfService, EinwurfSeite, ThemenErgebnis } from './einwurf.service';
import { LoggingService } from './logging.service';
import { environment } from '../../environments/environment';
import { CONSENT_HINWEIS, CONSENT_HINWEIS_SATZ } from '../shared/consent-hinweis';

function einwurf(overrides: Partial<Einwurf> = {}): Einwurf {
  return {
    id: 'id-1',
    content: 'ein Satz',
    url: null,
    image_url: null,
    submitted_by: 'testuser',
    source_channel: 'web',
    status: 'open',
    created_at: '2026-08-19T12:00:00Z',
    own_draft: null,
    ...overrides,
  };
}

import { STILLE_ABFRAGE } from '../shared/selbst-nachladen';
describe('EinwurfService', () => {
  let service: EinwurfService;
  let httpMock: HttpTestingController;

  const basis = `${environment.baseUrl}/api/v1/rawinput`;

  beforeEach(() => {
    const loggingSpy = jasmine.createSpyObj('LoggingService', ['debug', 'error', 'warn']);

    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [EinwurfService, { provide: LoggingService, useValue: loggingSpy }],
    });

    service = TestBed.inject(EinwurfService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('schickt einen Einwurf an addRawInput, mit der Kennung des CC0-Hinweises', () => {
    service.einwerfen({ url: 'https://example.org/post' }).subscribe((antwort) => {
      expect(antwort.id).toBe('abc');
    });

    const anfrage = httpMock.expectOne(`${basis}/addRawInput`);
    expect(anfrage.request.method).toBe('POST');
    expect(anfrage.request.body).toEqual({
      url: 'https://example.org/post',
      cc0_wortlaut: CONSENT_HINWEIS.kennung,
    });
    anfrage.flush({ id: 'abc' });
  });

  it('holt den Fangkorb mit Seitenangaben', () => {
    const antwort: EinwurfSeite = {
      results_count: 0,
      results: [],
      total_records_count: 0,
    };

    service.fangkorbLaden(2, 50).subscribe((daten) => {
      expect(daten).toEqual(antwort);
    });

    const anfrage = httpMock.expectOne(
      (req) => req.url === `${basis}/getRawInputs`,
    );
    expect(anfrage.request.method).toBe('GET');
    expect(anfrage.request.params.get('page')).toBe('2');
    expect(anfrage.request.params.get('page_size')).toBe('50');
    anfrage.flush(antwort);
  });

  it('holt die eigenen Einwuerfe mit Seitenangaben', () => {
    service.eigeneLaden(2, 24).subscribe();

    const anfrage = httpMock.expectOne((req) => req.url === `${basis}/getOwnRawInputs`);
    expect(anfrage.request.method).toBe('GET');
    expect(anfrage.request.params.get('page')).toBe('2');
    expect(anfrage.request.params.get('page_size')).toBe('24');
    anfrage.flush({ results_count: 0, results: [], total_records_count: 0 });
  });

  it('fragt die Kette am Beitrag still ab: kein Sprung auf /login bei abgelaufener Sitzung', () => {
    service.zuBeitrag('b-1').subscribe();

    const anfrage = httpMock.expectOne(`${basis}/zuBeitrag/b-1`);
    expect(anfrage.request.method).toBe('GET');
    expect(anfrage.request.context.get(STILLE_ABFRAGE)).toBeTrue();
    anfrage.flush([]);
  });

  describe('Destillieren', () => {
    it('holt einen einzelnen Einwurf', () => {
      service.einwurfLaden('id-1').subscribe((daten) => expect(daten.id).toBe('id-1'));

      const anfrage = httpMock.expectOne(`${basis}/id-1`);
      expect(anfrage.request.method).toBe('GET');
      anfrage.flush(einwurf());
    });

    it('speichert den Satz per PUT, mit der Kennung des Hinweises beim Satz', () => {
      service.satzSpeichern('id-1', 'Mein Satz').subscribe();

      const anfrage = httpMock.expectOne(`${basis}/id-1/draft`);
      expect(anfrage.request.method).toBe('PUT');
      expect(anfrage.request.body).toEqual({
        sentence: 'Mein Satz',
        cc0_wortlaut: CONSENT_HINWEIS_SATZ.kennung,
      });
      anfrage.flush({ raw_input_id: 'id-1', sentence: 'Mein Satz', updated_at: null });
    });

    it('sichert den Satz per fetch mit keepalive', () => {
      const fetchSpy = spyOn(window, 'fetch').and.returnValue(Promise.resolve(new Response()));

      service.satzSpeichernKeepalive('id-1', 'Mein Satz');

      const [url, optionen] = fetchSpy.calls.mostRecent().args as [string, RequestInit];
      expect(url).toBe(`${basis}/id-1/draft`);
      expect(optionen.method).toBe('PUT');
      expect(optionen.keepalive).toBeTrue();
      expect(optionen.credentials).toBe('include');
      expect(JSON.parse(optionen.body as string)).toEqual({
        sentence: 'Mein Satz',
        cc0_wortlaut: CONSENT_HINWEIS_SATZ.kennung,
      });
    });

    it('verwirft per PATCH ohne content_id', () => {
      service.updateStatus('id-1', 'discarded').subscribe();

      const anfrage = httpMock.expectOne(`${basis}/id-1/status`);
      expect(anfrage.request.method).toBe('PATCH');
      expect(anfrage.request.body).toEqual({ status: 'discarded' });
      anfrage.flush(einwurf({ status: 'discarded' }));
    });

    it('verknuepft mit dem Beitrag und seinem Typ', () => {
      service.updateStatus('id-1', 'processed', 'beitrag-1', 'commentary').subscribe();

      const anfrage = httpMock.expectOne(`${basis}/id-1/status`);
      expect(anfrage.request.body).toEqual({
        status: 'processed',
        content_id: 'beitrag-1',
        content_type: 'commentary',
      });
      anfrage.flush(einwurf({ status: 'processed' }));
    });

    it('schickt den gewaehlten Satz als draft_id mit, ohne ihn keinen (Entscheidung 28.11.2026)', () => {
      service.updateStatus('id-1', 'processed', 'beitrag-1', 'commentary', 's-fremd').subscribe();
      service.updateStatus('id-1', 'processed', 'beitrag-1', 'commentary', null).subscribe();

      const [mit, ohne] = httpMock.match(`${basis}/id-1/status`);
      expect(mit.request.body).toEqual({
        status: 'processed',
        content_id: 'beitrag-1',
        content_type: 'commentary',
        draft_id: 's-fremd',
      });
      expect(ohne.request.body).not.toEqual(jasmine.objectContaining({ draft_id: jasmine.anything() }));
      mit.flush(einwurf({ status: 'processed' }));
      ohne.flush(einwurf({ status: 'processed' }));
    });

    it('laesst den Typ weg, wenn keiner bekannt ist', () => {
      service.updateStatus('id-1', 'processed', 'beitrag-1').subscribe();

      const anfrage = httpMock.expectOne(`${basis}/id-1/status`);
      expect(anfrage.request.body).toEqual({ status: 'processed', content_id: 'beitrag-1' });
      anfrage.flush(einwurf({ status: 'processed' }));
    });

    it('bietet als naechstes nur offene Einwuerfe ohne eigenen Satz an', () => {
      let naechster: Einwurf | null | undefined;
      service.naechsterOffenerEinwurf('id-aktuell').subscribe((e) => (naechster = e));

      httpMock.expectOne((req) => req.url === `${basis}/getRawInputs`).flush({
        results_count: 5,
        total_records_count: 5,
        results: [
          einwurf({ id: 'id-aktuell' }),
          einwurf({ id: 'id-verworfen', status: 'discarded' }),
          einwurf({ id: 'id-spaeter', own_draft: 'zurueckgestellt' }),
          einwurf({ id: 'id-ausformuliert', status: 'processed' }),
          einwurf({ id: 'id-naechster' }),
        ],
      });

      expect(naechster?.id).toBe('id-naechster');
    });

    it('bietet in der Serie beim Ausformulieren nur Destilliertes an, den eigenen Satz zuerst', () => {
      let naechster: Einwurf | null | undefined;
      service.naechsterZumAusformulieren('id-aktuell').subscribe((e) => (naechster = e));
      const satz = { id: 's', user_id: null, sentence: 'Ein Satz', updated_at: '2026-11-13T10:00:00Z' };

      httpMock.expectOne((req) => req.url === `${basis}/getRawInputs`).flush({
        results_count: 5,
        total_records_count: 5,
        results: [
          einwurf({ id: 'id-roh' }),
          einwurf({ id: 'id-aktuell', status: 'in_progress', own_draft: 'meiner', drafts: [satz] }),
          einwurf({ id: 'id-fremd', status: 'in_progress', drafts: [satz] }),
          einwurf({ id: 'id-verworfen', status: 'discarded', own_draft: 'weg', drafts: [satz] }),
          einwurf({ id: 'id-eigen', status: 'in_progress', own_draft: 'meiner', drafts: [satz] }),
        ],
      });

      expect(naechster?.id).toBe('id-eigen');
    });

    it('bietet auch Destilliertes an, solange es keinen eigenen Satz gibt', () => {
      let naechster: Einwurf | null | undefined;
      service.naechsterOffenerEinwurf().subscribe((e) => (naechster = e));

      httpMock.expectOne((req) => req.url === `${basis}/getRawInputs`).flush({
        results_count: 2,
        total_records_count: 2,
        results: [
          einwurf({ id: 'id-eigener-satz', status: 'in_progress', own_draft: 'meiner' }),
          einwurf({ id: 'id-fremder-satz', status: 'in_progress' }),
        ],
      });

      expect(naechster?.id).toBe('id-fremder-satz');
    });

    it('bietet in dieser Runde Zurueckgestelltes nicht wieder an - auch ohne Satz', () => {
      // Zwei offene Einwuerfe ohne Satz: "Spaeter" auf A, dann auf B. Frueher
      // bot die zweite Abfrage wieder A an, und so fort.
      const liste = {
        results_count: 2,
        total_records_count: 2,
        results: [einwurf({ id: 'id-a' }), einwurf({ id: 'id-b' })],
      };
      let naechster: Einwurf | null | undefined;

      service.zurueckstellen('id-a');
      service.naechsterOffenerEinwurf('id-a').subscribe((e) => (naechster = e));
      httpMock.expectOne((req) => req.url === `${basis}/getRawInputs`).flush(liste);
      expect(naechster?.id).toBe('id-b');

      service.zurueckstellen('id-b');
      service.naechsterOffenerEinwurf('id-b').subscribe((e) => (naechster = e));
      httpMock.expectOne((req) => req.url === `${basis}/getRawInputs`).flush(liste);
      expect(naechster).toBeNull();
    });

    it('bietet nach neuer Runde Zurueckgestelltes wieder an', () => {
      let naechster: Einwurf | null | undefined;
      service.zurueckstellen('id-a');

      service.rundeBeginnen();
      service.naechsterOffenerEinwurf().subscribe((e) => (naechster = e));
      httpMock.expectOne((req) => req.url === `${basis}/getRawInputs`).flush({
        results_count: 1,
        total_records_count: 1,
        results: [einwurf({ id: 'id-a' })],
      });

      expect(naechster?.id).toBe('id-a');
    });

    it('meldet null, wenn nichts mehr offen ist', () => {
      let naechster: Einwurf | null | undefined;
      service.naechsterOffenerEinwurf().subscribe((e) => (naechster = e));

      httpMock.expectOne((req) => req.url === `${basis}/getRawInputs`).flush({
        results_count: 1,
        total_records_count: 1,
        results: [einwurf({ status: 'processed' })],
      });

      expect(naechster).toBeNull();
    });
  });

  describe('gleicher Link (#263)', () => {
    it('fragt den Fangkorb nach Einwuerfen mit gleichem Link', () => {
      let gefunden: Einwurf[] | undefined;
      service.mitGleichemLink('https://example.org/a?x=1&y=2').subscribe((e) => (gefunden = e));

      const anfrage = httpMock.expectOne(`${basis}/gleicherLink`);
      expect(anfrage.request.method).toBe('POST');
      expect(anfrage.request.body).toEqual({ url: 'https://example.org/a?x=1&y=2' });
      anfrage.flush({ results: [einwurf({ status: 'processed' })] });

      expect(gefunden?.map((e) => e.status)).toEqual(['processed']);
    });
  });

  describe('Braunbrocken-Weg (Jura 18.12.2026)', () => {
    it('schickt die Einwurf-ID im Body, nicht in der Adresse', () => {
      service.wegWaehlen('e-7', 'ignorieren').subscribe();

      const anfrage = httpMock.expectOne(`${basis}/weg`);
      expect(anfrage.request.method).toBe('POST');
      expect(anfrage.request.body).toEqual({ einwurf_id: 'e-7', weg: 'ignorieren', zaehlen: true });
      expect(anfrage.request.url).not.toContain('e-7');
      anfrage.flush(einwurf({ id: 'e-7' }));
    });
  });

  describe('Themen aendern (Warteschlange je Einwurf)', () => {
    const KLIMA = { schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' };
    const VERKEHR = { schluessel: 'verkehr', name: 'Verkehr', motiv: 'themen/verkehr.svg' };

    it('schickt schnelle Klicks der Reihe nach, der letzte gilt', () => {
      const ergebnisse: ThemenErgebnis[] = [];
      service.themenAendern('e-1', ['klima'], (e) => ergebnisse.push(e));
      service.themenAendern('e-1', ['klima', 'verkehr'], (e) => ergebnisse.push(e));

      // Erst nach der ersten Antwort geht der zweite Auftrag raus
      const erste = httpMock.expectOne(`${basis}/e-1/themen`);
      expect(erste.request.method).toBe('PUT');
      expect(erste.request.body).toEqual({ themen: ['klima'] });
      httpMock.expectNone(`${basis}/e-1/themen`);
      erste.flush({ id: 'e-1', themen: [KLIMA] });
      const zweite = httpMock.expectOne(`${basis}/e-1/themen`);
      expect(zweite.request.body).toEqual({ themen: ['klima', 'verkehr'] });
      zweite.flush({ id: 'e-1', themen: [KLIMA, VERKEHR] });

      expect(ergebnisse).toEqual([
        { offen: 1, themen: [KLIMA], fehler: null },
        { offen: 0, themen: [KLIMA, VERKEHR], fehler: null },
      ]);
    });

    it('meldet einen Fehler und arbeitet danach weiter', () => {
      const ergebnisse: ThemenErgebnis[] = [];
      service.themenAendern('e-1', ['klima'], (e) => ergebnisse.push(e));
      service.themenAendern('e-1', ['verkehr'], (e) => ergebnisse.push(e));

      httpMock.expectOne(`${basis}/e-1/themen`).flush('kaputt', { status: 500, statusText: 'Server Error' });
      httpMock.expectOne(`${basis}/e-1/themen`).flush({ id: 'e-1', themen: [VERKEHR] });

      expect(ergebnisse[0].themen).toBeNull();
      expect(ergebnisse[0].offen).toBe(1);
      expect(ergebnisse[1]).toEqual({ offen: 0, themen: [VERKEHR], fehler: null });
    });

    it('meldet themenGespeichert erst, wenn alles beantwortet ist, ohne Auftrag sofort', () => {
      let sofort = false;
      service.themenGespeichert('e-2').subscribe(() => (sofort = true));
      expect(sofort).toBeTrue();

      let fertig = false;
      service.themenAendern('e-1', ['klima'], () => undefined);
      service.themenGespeichert('e-1').subscribe(() => (fertig = true));
      expect(fertig).toBeFalse();
      httpMock.expectOne(`${basis}/e-1/themen`).flush({ id: 'e-1', themen: [KLIMA] });
      expect(fertig).toBeTrue();
    });

    it('haelt die Einwuerfe auseinander', () => {
      service.themenAendern('e-1', ['klima'], () => undefined);
      service.themenAendern('e-2', ['verkehr'], () => undefined);

      // Beide gleichzeitig unterwegs: je Einwurf eine eigene Reihe
      httpMock.expectOne(`${basis}/e-1/themen`).flush({ id: 'e-1', themen: [KLIMA] });
      httpMock.expectOne(`${basis}/e-2/themen`).flush({ id: 'e-2', themen: [VERKEHR] });
    });
  });
});
