import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';

import { FunktionenService } from '../services/funktionen.service';
import { NACHBARN_URL, NachbarnService, kantenSatz, kreisLage, umbrechen, wegZu } from './netz';
import { VerlaufService } from './verlauf.service';

describe('Netz', () => {
  describe('NachbarnService', () => {
    let http: HttpTestingController;
    let stand: boolean | null;

    beforeEach(() => {
      stand = null;
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: FunktionenService, useValue: { stand$: () => of(stand) } },
        ],
      });
      http = TestBed.inject(HttpTestingController);
    });

    it('fragt nicht, wenn der Schalter sicher aus ist', () => {
      stand = false;
      let ergebnis: unknown = 'offen';
      TestBed.inject(NachbarnService).aussage('a-1').subscribe((e) => (ergebnis = e));

      http.expectNone(() => true);
      expect(ergebnis).toBeNull();
    });

    it('liest aktiv:false als aus', () => {
      let ergebnis: unknown = 'offen';
      TestBed.inject(NachbarnService).aussage('a-1').subscribe((e) => (ergebnis = e));
      http.expectOne(`${NACHBARN_URL}/aussage/a-1`).flush({ aktiv: false });

      expect(ergebnis).toBeNull();
    });

    it('laesst unbekannte Kantenarten weg', () => {
      let nachbarn: unknown[] = [];
      TestBed.inject(NachbarnService)
        .aussage('a-1')
        .subscribe((e) => (nachbarn = e?.nachbarn ?? []));
      http.expectOne(`${NACHBARN_URL}/aussage/a-1`).flush({
        aktiv: true,
        aussage: { id: 'a-1', text: 'T', themen: [] },
        antworten: [],
        nachbarn: [
          { id: 'b', art: 'commentary', text: 'B', kante: 'antwort' },
          { id: 'c', art: 'aussage', text: 'C', kante: 'widerspricht' },
        ],
        gesucht: null,
      });

      expect(nachbarn.length).toBe(1);
    });

    it('nimmt Fehler beim Beitrag als "kein Netz"', () => {
      let ergebnis: unknown = 'offen';
      TestBed.inject(NachbarnService).beitrag('b-1').subscribe((e) => (ergebnis = e));
      http.expectOne(`${NACHBARN_URL}/beitrag/b-1`).flush('x', { status: 500, statusText: 'Fehler' });

      expect(ergebnis).toBeNull();
    });
  });

  it('fuehrt Aussagen auf ihre Seite und Beitraege auf ihre', () => {
    expect(wegZu({ id: 'a', art: 'aussage' })).toEqual(['/aussage', 'a']);
    expect(wegZu({ id: 'b', art: 'commentary' })).toEqual(['/beitrag', 'b']);
  });

  it('sagt die Art der Verbindung aus Sicht der Mitte', () => {
    const antwort = { id: 'x', art: 'commentary', text: 'T', kante: 'antwort' as const };
    expect(kantenSatz(antwort, true)).toBe('Antwort darauf');
    expect(kantenSatz({ ...antwort, art: 'aussage' }, false)).toBe('Die Aussage dazu');
    expect(
      kantenSatz({ ...antwort, kante: 'thema', thema: { schluessel: 'e', name: 'Energie', motiv: '' } }, true),
    ).toBe('Gleiches Thema: Energie');
  });

  it('stellt einen einzelnen Nachbarn ueber die Mitte, nicht auf ihre Beschriftung', () => {
    const { zentrum, nachbarn } = kreisLage(1, 600, 460);
    expect(nachbarn[0].y).toBeLessThan(zentrum.y - 60);
    expect(Math.abs(nachbarn[0].x - zentrum.x)).toBeLessThan(1);
  });

  it('legt die Nachbarn im Kreis um die Mitte, den ersten oben', () => {
    const { zentrum, nachbarn } = kreisLage(4, 600, 460);
    expect(nachbarn.length).toBe(4);
    expect(nachbarn[0].y).toBeLessThan(zentrum.y);
    for (const p of nachbarn) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(600);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(460);
    }
  });

  it('bricht in hoechstens zwei Zeilen um', () => {
    expect(umbrechen('Kurz', 20)).toEqual(['Kurz']);
    const zeilen = umbrechen('Windräder zerstören die Landschaft und bringen gar nichts', 14);
    expect(zeilen.length).toBe(2);
    expect(zeilen[1].endsWith('…')).toBeTrue();
  });

  describe('Verlauf', () => {
    it('kuerzt den Weg, wenn man auf einen frueheren Knoten zurueckkommt', () => {
      const verlauf = new VerlaufService();
      const schritt = (id: string) => {
        verlauf.sprungAusDemNetz();
        verlauf.merken({ id, art: 'aussage', text: id });
      };
      verlauf.merken({ id: 'a', art: 'aussage', text: 'A' });
      schritt('b');
      schritt('c');
      schritt('b');

      expect(verlauf.eintraege().map((e) => e.id)).toEqual(['a', 'b']);
      expect(verlauf.vorheriger()?.id).toBe('a');
    });
  });
});
