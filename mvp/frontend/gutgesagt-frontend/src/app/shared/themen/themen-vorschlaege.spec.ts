import { Component } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Art9EinwilligungZustand } from '../../services/art9-einwilligung-zustand';
import { ThemenVorschlaege, VORSCHLAG_PAUSE_MS } from './themen-vorschlaege';

@Component({ standalone: true, template: '' })
class WirtComponent {
  geaendert = 0;
  readonly vorschlaege = new ThemenVorschlaege(2, () => this.geaendert++);
}

describe('ThemenVorschlaege (#401)', () => {
  let http: HttpTestingController;
  let wirt: WirtComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(Art9EinwilligungZustand).setzen('eingewilligt');
    wirt = TestBed.createComponent(WirtComponent).componentInstance;
  });

  afterEach(() => http.verify());

  function anfrage() {
    return http.expectOne((r) => r.url.endsWith('/api/v1/statement/themen/vorschlaege'));
  }

  /** Die Themenliste meldet, ob Vorschlaege an sind; einmal je Sitzung. */
  function liste(vorschlaege: boolean | undefined) {
    http.expectOne((r) => r.method === 'GET' && r.url.endsWith('/api/v1/statement/themen')).flush({ themen: [], vorschlaege });
  }

  it('fragt nicht, wenn Vorschlaege im Dienst aus sind (Standard)', fakeAsync(() => {
    wirt.vorschlaege.text('Das Tempolimit bringt nichts');
    tick(VORSCHLAG_PAUSE_MS);
    liste(false);

    http.expectNone((r) => r.url.endsWith('/vorschlaege'));
    expect(wirt.vorschlaege.vorschlaege).toEqual([]);
  }));

  for (const ohne of ['fehlt', 'unbekannt'] as const) {
    it(`schickt keinen Entwurf, solange die Art.-9-Einwilligung ${ohne} ist, danach ohne Neuladen`, fakeAsync(() => {
      TestBed.inject(Art9EinwilligungZustand).setzen(ohne);
      wirt.vorschlaege.text('Das Tempolimit bringt nichts');
      tick(VORSCHLAG_PAUSE_MS);
      http.expectNone(() => true);

      TestBed.inject(Art9EinwilligungZustand).setzen('eingewilligt');
      liste(true);
      anfrage().flush({ themen: ['verkehr'] });
      expect(wirt.vorschlaege.vorschlaege).toEqual(['verkehr']);
    }));
  }

  it('fragt nicht bei einem aelteren Dienst ohne Angabe', fakeAsync(() => {
    wirt.vorschlaege.text('Das Tempolimit bringt nichts');
    tick(VORSCHLAG_PAUSE_MS);
    liste(undefined);

    http.expectNone((r) => r.url.endsWith('/vorschlaege'));
  }));

  it('fragt nach einer Pause beim Tippen, einmal fuer den letzten Text', fakeAsync(() => {
    wirt.vorschlaege.text('Das Tempolimit');
    tick(VORSCHLAG_PAUSE_MS / 2);
    wirt.vorschlaege.text('Das Tempolimit bringt nichts');
    tick(VORSCHLAG_PAUSE_MS);
    liste(true);

    const req = anfrage();
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ text: 'Das Tempolimit bringt nichts', hoechstens: 2 });
    req.flush({ themen: ['verkehr', 'klima'] });

    expect(wirt.vorschlaege.vorschlaege).toEqual(['verkehr', 'klima']);
    expect(wirt.geaendert).toBe(1);
  }));

  it('kurzer oder leerer Text: kein Vorschlag, keine Anfrage', fakeAsync(() => {
    wirt.vorschlaege.text('Das Tempolimit bringt nichts');
    tick(VORSCHLAG_PAUSE_MS);
    liste(true);
    anfrage().flush({ themen: ['verkehr'] });

    wirt.vorschlaege.text('Tempo');
    tick(VORSCHLAG_PAUSE_MS);

    http.expectNone((r) => r.url.endsWith('/vorschlaege'));
    expect(wirt.vorschlaege.vorschlaege).toEqual([]);
  }));

  it('scheitert die Abfrage, gibt es keinen Vorschlag und keinen Fehler', fakeAsync(() => {
    wirt.vorschlaege.text('Das Tempolimit bringt nichts');
    tick(VORSCHLAG_PAUSE_MS);
    liste(true);
    anfrage().flush('kaputt', { status: 500, statusText: 'Server Error' });

    expect(wirt.vorschlaege.vorschlaege).toEqual([]);
  }));

  it('derselbe Text fragt nicht erneut', fakeAsync(() => {
    wirt.vorschlaege.text('Das Tempolimit bringt nichts');
    tick(VORSCHLAG_PAUSE_MS);
    liste(true);
    anfrage().flush({ themen: ['verkehr'] });

    wirt.vorschlaege.text('Das Tempolimit bringt nichts ');
    tick(VORSCHLAG_PAUSE_MS);

    http.expectNone((r) => r.url.endsWith('/vorschlaege'));
  }));
});
