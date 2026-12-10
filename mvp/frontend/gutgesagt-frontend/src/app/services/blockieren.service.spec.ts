import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { BlockiertAusblenden, BlockierenService } from './blockieren.service';

/** Sofort ausblenden nach „Person blockieren“ (Glossar „Blockieren“). */
describe('BlockierenService', () => {
  let dienst: BlockierenService;
  let karten: BlockiertAusblenden;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    dienst = TestBed.inject(BlockierenService);
    karten = TestBed.inject(BlockiertAusblenden);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('schickt die gezeigten Karten mit und blendet die genannten aus', () => {
    karten.anmelden('a');
    karten.anmelden('b');
    karten.anmelden('c');

    dienst.blockieren('a').subscribe();
    const anfrage = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/api/v1/blockieren'));
    expect(anfrage.request.body).toEqual({ inhalt_id: 'a', sichtbar: ['b', 'c'] });
    anfrage.flush({ id: 'x', name: null, angelegt_am: '', ausblenden: ['a', 'c'] });

    expect([...karten.ausgeblendet()]).toEqual(['a', 'c']);
    expect(dienst.geaendert()).toBe(1);
  });

  it('ohne Liste in der Antwort verschwindet nur die Karte selbst', () => {
    dienst.blockieren('a').subscribe();
    http.expectOne((r) => r.method === 'POST').flush({ id: 'x', name: null, angelegt_am: '' });

    expect([...karten.ausgeblendet()]).toEqual(['a']);
  });

  it('Aufheben zeigt nur die Karten dieser Blockierung wieder', () => {
    karten.ausblenden('x', ['a']);
    karten.ausblenden('y', ['b']);

    dienst.aufheben('x').subscribe();
    http.expectOne((r) => r.method === 'DELETE').flush(null);

    expect([...karten.ausgeblendet()]).toEqual(['b']);
  });

  it('eine zweimal gezeigte Karte bleibt angemeldet, bis beide weg sind', () => {
    karten.anmelden('a');
    karten.anmelden('a');
    karten.abmelden('a');
    expect(karten.gezeigte()).toEqual(['a']);
    karten.abmelden('a');
    expect(karten.gezeigte()).toEqual([]);
  });
});
