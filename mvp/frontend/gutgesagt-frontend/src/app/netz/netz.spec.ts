import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';

import { FunktionenService } from '../services/funktionen.service';
import {
  NACHBARN_URL,
  NachbarnService,
  VORRAT_MS,
  NetzNachbar,
  hoefe,
  kantenSatz,
  netzLage,
  ringFolge,
  umbrechen,
  vorlaeufig,
  wegZu,
} from './netz';
import { VerlaufService } from './verlauf.service';
import { STILLE_ABFRAGE } from '../shared/selbst-nachladen';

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
      http.expectOne(`${NACHBARN_URL}/aussage/a-1?tiefe=2`).flush({ aktiv: false });

      expect(ergebnis).toBeNull();
    });

    it('laesst unbekannte Kantenarten weg', () => {
      let nachbarn: unknown[] = [];
      TestBed.inject(NachbarnService)
        .aussage('a-1')
        .subscribe((e) => (nachbarn = e?.nachbarn ?? []));
      http.expectOne(`${NACHBARN_URL}/aussage/a-1?tiefe=2`).flush({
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
      http.expectOne(`${NACHBARN_URL}/beitrag/b-1?tiefe=2`).flush('x', { status: 500, statusText: 'Fehler' });

      expect(ergebnis).toBeNull();
    });

    it('laesst auch in der zweiten Ebene unbekannte Kantenarten weg', () => {
      let nachbarn: NetzNachbar[] = [];
      TestBed.inject(NachbarnService).beitrag('b-1').subscribe((e) => (nachbarn = e?.nachbarn ?? []));
      http.expectOne(`${NACHBARN_URL}/beitrag/b-1?tiefe=2`).flush({
        aktiv: true,
        nachbarn: [
          {
            id: 'a',
            art: 'aussage',
            text: 'A',
            kante: 'antwort',
            weiter: [
              { id: 'c', art: 'aussage', text: 'C', kante: 'thema' },
              { id: 'd', art: 'aussage', text: 'D', kante: 'widerspricht' },
            ],
          },
        ],
      });

      expect(nachbarn[0].weiter?.map((w) => w.id)).toEqual(['c']);
    });

    it('nimmt Naehe und Paare mit, begrenzt auf 0..1, und laesst Unvollstaendiges weg', () => {
      let netz: unknown = null;
      TestBed.inject(NachbarnService).beitrag('b-1').subscribe((e) => (netz = e));
      http.expectOne(`${NACHBARN_URL}/beitrag/b-1?tiefe=2`).flush({
        aktiv: true,
        nachbarn: [
          { id: 'a', art: 'aussage', text: 'A', kante: 'antwort', naehe: 1.4, weiter: [{ id: 'c', art: 'aussage', text: 'C', kante: 'thema', naehe: 'x' }] },
        ],
        paare: [{ a: 'a', b: 'c', naehe: 0.7 }, { a: 'a', naehe: 0.9 }],
      });

      expect(netz).toEqual({
        nachbarn: [
          {
            id: 'a',
            art: 'aussage',
            text: 'A',
            kante: 'antwort',
            naehe: 1,
            weiter: [{ id: 'c', art: 'aussage', text: 'C', kante: 'thema', naehe: null, weiter: [] }],
          },
        ],
        paare: [{ a: 'a', b: 'c', naehe: 0.7 }],
      });
    });

    const AUSSAGE = { aktiv: true, aussage: { id: 'a-1', text: 'T', themen: [] }, antworten: [], nachbarn: [], gesucht: null };

    it('ohne Vorladen fragt die Seite jedes Mal frisch (Antworten, Moderation)', () => {
      const service = TestBed.inject(NachbarnService);
      service.aussage('a-1').subscribe();
      http.expectOne(`${NACHBARN_URL}/aussage/a-1?tiefe=2`).flush(AUSSAGE);
      service.aussage('a-1').subscribe();
      http.expectOne(`${NACHBARN_URL}/aussage/a-1?tiefe=2`).flush(AUSSAGE);
    });

    it('laedt beim Zeigen vor; die Seite nimmt das Vorgeladene einmal, danach frisch', () => {
      const service = TestBed.inject(NachbarnService);
      service.vorladen({ id: 'b-2', art: 'commentary' });
      http.expectOne(`${NACHBARN_URL}/beitrag/b-2?tiefe=2`).flush({ aktiv: true, nachbarn: [] });

      let ergebnis: unknown = 'offen';
      service.beitrag('b-2').subscribe((e) => (ergebnis = e));
      http.expectNone(() => true);
      expect(ergebnis).toEqual({ nachbarn: [], paare: [] });

      service.beitrag('b-2').subscribe();
      http.expectOne(`${NACHBARN_URL}/beitrag/b-2?tiefe=2`).flush({ aktiv: true, nachbarn: [] });
    });

    it('fragt beim Vorladen dasselbe nicht doppelt und still (kein Sprung zur Anmeldung)', () => {
      const service = TestBed.inject(NachbarnService);
      service.vorladen({ id: 'a-1', art: 'aussage' });
      service.vorladen({ id: 'a-1', art: 'aussage' });
      const anfrage = http.expectOne(`${NACHBARN_URL}/aussage/a-1?tiefe=2`);
      expect(anfrage.request.context.get(STILLE_ABFRAGE)).toBeTrue();
      anfrage.flush(AUSSAGE);
    });

    it('Vorgeladenes verfaellt nach kurzer Zeit', () => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 11, 9, 12, 0, 0));
      try {
        const service = TestBed.inject(NachbarnService);
        service.vorladen({ id: 'a-1', art: 'aussage' });
        http.expectOne(`${NACHBARN_URL}/aussage/a-1?tiefe=2`).flush(AUSSAGE);
        jasmine.clock().tick(VORRAT_MS + 1);
        service.aussage('a-1').subscribe();
        http.expectOne(`${NACHBARN_URL}/aussage/a-1?tiefe=2`).flush(AUSSAGE);
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('behaelt eine 404 einmal im Vorrat: die Seite fragt eine tote Adresse nicht noch einmal', () => {
      const service = TestBed.inject(NachbarnService);
      service.vorladen({ id: 'a-9', art: 'aussage' });
      http.expectOne(`${NACHBARN_URL}/aussage/a-9?tiefe=2`).flush('x', { status: 404, statusText: 'Fehlt' });
      let fehler: { status?: number } | null = null;
      service.aussage('a-9').subscribe({ error: (f) => (fehler = f) });
      http.expectNone(`${NACHBARN_URL}/aussage/a-9?tiefe=2`);
      expect(fehler!.status).toBe(404);
    });

    it('behaelt andere Fehler nicht im Vorrat', () => {
      const service = TestBed.inject(NachbarnService);
      service.vorladen({ id: 'a-1', art: 'aussage' });
      http.expectOne(`${NACHBARN_URL}/aussage/a-1?tiefe=2`).flush('x', { status: 500, statusText: 'Fehler' });
      service.aussage('a-1').subscribe({ error: () => undefined });
      http.expectOne(`${NACHBARN_URL}/aussage/a-1?tiefe=2`);
    });

    it('vorladen schluckt Fehler', () => {
      TestBed.inject(NachbarnService).vorladen({ id: 'a-9', art: 'aussage' });
      expect(() =>
        http.expectOne(`${NACHBARN_URL}/aussage/a-9?tiefe=2`).flush('x', { status: 404, statusText: 'Fehlt' }),
      ).not.toThrow();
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

  describe('Lage (netzLage)', () => {
    const mitte = { id: 'm', art: 'aussage', text: 'Mitte' };
    const n = (id: string, kante: NetzNachbar['kante'], weiter: NetzNachbar[] = []): NetzNachbar => ({
      id,
      art: 'aussage',
      text: id,
      kante,
      weiter,
    });

    it('stellt einen einzelnen Nachbarn ueber die Mitte', () => {
      const { knoten } = netzLage(mitte, [n('a', 'aehnlich')], 1000, 500);
      expect(knoten[1].y).toBeLessThan(knoten[0].y - 60);
      expect(Math.abs(knoten[1].x - knoten[0].x)).toBeLessThan(1);
    });

    it('legt Ring 1 um die Mitte und Ring 2 weiter aussen, hinter seinen Nachbarn', () => {
      const lage = netzLage(mitte, [n('a', 'antwort', [n('a1', 'thema'), n('a2', 'aehnlich')]), n('b', 'thema')], 1000, 500);
      expect(lage.knoten.map((k) => [k.id, k.tiefe])).toEqual([
        ['m', 0],
        ['a', 1],
        ['b', 1],
        ['a1', 2],
        ['a2', 2],
      ]);
      const abstand = (id: string) => {
        const k = lage.knoten.find((x) => x.id === id)!;
        return Math.hypot(k.x - lage.knoten[0].x, k.y - lage.knoten[0].y);
      };
      expect(abstand('a1')).toBeGreaterThan(abstand('a') + 50);
      expect(lage.kanten.map((k) => [k.von, k.zu, k.art, k.tiefe])).toEqual([
        ['m', 'a', 'antwort', 1],
        ['m', 'b', 'thema', 1],
        ['a', 'a1', 'thema', 2],
        ['a', 'a2', 'aehnlich', 2],
      ]);
    });

    it('zeigt keinen Knoten doppelt und die Mitte nie in Ring 2', () => {
      const lage = netzLage(mitte, [n('a', 'antwort', [n('m', 'antwort'), n('b', 'thema'), n('c', 'thema')]), n('b', 'thema', [n('c', 'thema')])], 1000, 500);
      const ids = lage.knoten.map((k) => k.id);
      expect(ids).toEqual(['m', 'a', 'b', 'c']);
    });

    it('deckelt am Handy: 6 im Ring, 2 je Nachbar; der Rest steht in der Liste', () => {
      const viele = Array.from({ length: 9 }, (_, i) =>
        n(`r${i}`, 'thema', [n(`r${i}x`, 'thema'), n(`r${i}y`, 'thema'), n(`r${i}z`, 'thema')]),
      );
      const lage = netzLage(mitte, viele, 360, 460);
      expect(lage.knoten.filter((k) => k.tiefe === 1).length).toBe(6);
      expect(lage.knoten.filter((k) => k.tiefe === 2).length).toBe(12);
      expect(lage.weitere).toBe(3);
    });

    it('blendet ausgeschaltete Arten in beiden Ebenen aus', () => {
      const lage = netzLage(mitte, [n('a', 'antwort', [n('a1', 'thema'), n('a2', 'antwort')]), n('b', 'thema')], 1000, 500, new Set(['thema']));
      expect(lage.knoten.map((k) => k.id)).toEqual(['m', 'a', 'a2']);
    });

    const abstandZurMitte = (lage: ReturnType<typeof netzLage>, id: string) => {
      const k = lage.knoten.find((x) => x.id === id)!;
      return Math.hypot(k.x - lage.knoten[0].x, k.y - lage.knoten[0].y);
    };
    const mit = (id: string, naehe: number | null, extra: Partial<NetzNachbar> = {}): NetzNachbar => ({
      ...n(id, 'aehnlich'),
      naehe,
      ...extra,
    });

    it('stellt Nahes dichter an die Mitte als Fernes (Naehe)', () => {
      const lage = netzLage(mitte, [mit('nah', 0.95), mit('fern', 0.05), mit('c', 0.5), mit('d', 0.5)], 1000, 500);
      // Gleicher Abstand in der Ellipse: nah bei Nahem, fern bei Fernem
      const ellipse = (id: string) => {
        const k = lage.knoten.find((x) => x.id === id)!;
        return Math.hypot(k.x - 500, (k.y - 240) / 0.68);
      };
      expect(ellipse('nah')).toBeLessThan(ellipse('fern') - 40);
      expect(lage.kanten.find((k) => k.zu === 'nah')?.naehe).toBe(0.95);
    });

    it('ohne Naehe liegen alle Nachbarn gleich weit von der Mitte (wie bisher)', () => {
      const lage = netzLage(mitte, [n('a', 'antwort'), n('b', 'antwort'), n('c', 'antwort'), n('d', 'antwort')], 1000, 500);
      const ellipse = lage.knoten.slice(1).map((k) => Math.round(Math.hypot(k.x - 500, (k.y - 240) / 0.68)));
      expect(new Set(ellipse).size).toBe(1);
    });

    it('legt verwandte Nachbarn nebeneinander, die beste bleibt vorn', () => {
      const ring = [mit('a', 0.5), mit('b', 0.5), mit('c', 0.5), mit('d', 0.5)];
      const paare = new Map([['a|c', 0.9], ['b|d', 0.8]]);
      expect(ringFolge(ring, paare).map((x) => x.id)).toEqual(['a', 'c', 'b', 'd']);
      // Gleiches Thema zaehlt auch, ohne Paar
      const themen = [mit('a', 0.5), mit('b', 0.5, { motiv: 'x' }), mit('c', 0.5), mit('d', 0.5, { motiv: 'x' })];
      expect(ringFolge(themen, new Map()).map((x) => x.id)).toEqual(['a', 'b', 'd', 'c']);
    });

    it('zieht starke Paare zusammen', () => {
      const ring = [mit('a', 0.5), mit('b', 0.5), mit('c', 0.5), mit('d', 0.5), mit('e', 0.5), mit('f', 0.5)];
      const ohne = netzLage(mitte, ring, 1000, 500);
      const mitPaar = netzLage(mitte, ring, 1000, 500, new Set(), [{ a: 'a', b: 'd', naehe: 0.9 }]);
      const abstand = (lage: ReturnType<typeof netzLage>) => {
        const a = lage.knoten.find((k) => k.id === 'a')!;
        const d = lage.knoten.find((k) => k.id === 'd')!;
        return Math.hypot(a.x - d.x, a.y - d.y);
      };
      expect(abstand(mitPaar)).toBeLessThan(abstand(ohne) * 0.6);
    });

    it('ist stabil: gleiche Daten, gleiches Bild', () => {
      const ring = [mit('a', 0.9, { motiv: 'x' }), mit('b', 0.2), mit('c', 0.6, { motiv: 'x' }), mit('d', null)];
      const paare = [{ a: 'b', b: 'd', naehe: 0.7 }, { a: 'a', b: 'c', naehe: 0.9 }, { a: 'c', b: 'd', naehe: 0.65 }];
      expect(netzLage(mitte, ring, 1000, 500, new Set(), paare)).toEqual(netzLage(mitte, ring, 1000, 500, new Set(), paare));
      // Dieselben Paare in anderer Reihenfolge: dasselbe Bild
      expect(netzLage(mitte, ring, 1000, 500, new Set(), [...paare].reverse())).toEqual(netzLage(mitte, ring, 1000, 500, new Set(), paare));
    });

    it('haelt Beschriftungen in Ring 1 auseinander, auch bei sehr nahen Paaren', () => {
      const ring = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => mit(id, 0.9));
      const paare = [{ a: 'a', b: 'b', naehe: 1 }, { a: 'c', b: 'd', naehe: 1 }, { a: 'e', b: 'f', naehe: 1 }];
      for (const breite of [1000, 360]) {
        const ring1 = netzLage(mitte, ring, breite, 500, new Set(), paare).knoten.filter((k) => k.tiefe === 1);
        for (const a of ring1) {
          for (const b of ring1) {
            if (a !== b) {
              expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(20);
            }
          }
        }
      }
    });

    it('legt einen Hof um Nachbarn mit gemeinsamem Thema, nicht um einzelne und nicht um Beitraege', () => {
      const lage = netzLage(
        mitte,
        [
          mit('a', 0.5, { motiv: 'themen/klima.svg' }),
          mit('b', 0.5, { kante: 'thema', motiv: 'themen/klima.svg', thema: { schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' } }),
          mit('c', 0.5, { motiv: 'themen/verkehr.svg' }),
          { ...n('k', 'antwort'), art: 'commentary' },
        ],
        1000,
        500,
      );
      const h = hoefe(lage.knoten);
      expect(h.length).toBe(1);
      expect(h[0].thema).toBe('themen/klima.svg');
      expect(h[0].name).toBe('Klima');
      expect(h[0].ton).toBeGreaterThanOrEqual(0);
      expect(h[0].ton).toBeLessThan(5);
    });

    it('nimmt die Naehe beim vorlaeufigen Umruecken in die andere Richtung mit', () => {
      const ring = [mit('a', 0.8, { weiter: [mit('a1', 0.4)] })];
      const neu = vorlaeufig(mitte, ring, 'a');
      expect(neu.nachbarn.map((x) => [x.id, x.naehe])).toEqual([
        ['m', 0.8],
        ['a1', 0.4],
      ]);
      const weiter = vorlaeufig(mitte, ring, 'a1');
      expect(weiter.nachbarn[0].naehe).toBe(0.4);
      expect(weiter.nachbarn[0].weiter?.[0].naehe).toBe(0.8);
    });

    it('rueckt beim Klick vorlaeufig um: die alte Mitte wird Nachbar, Ring 2 des Ziels wird Ring 1', () => {
      const ring = [n('a', 'aehnlich', [n('a1', 'thema'), n('m', 'aehnlich')]), n('b', 'thema')];
      const neu = vorlaeufig(mitte, ring, 'a');
      expect(neu.mitte).toEqual({ id: 'a', art: 'aussage', text: 'a' });
      expect(neu.nachbarn.map((x) => [x.id, x.kante])).toEqual([
        ['m', 'aehnlich'],
        ['a1', 'thema'],
      ]);
      // Die uebrigen alten Nachbarn haengen als Ring 2 an der alten Mitte
      expect(neu.nachbarn[0].weiter?.map((x) => x.id)).toEqual(['b']);
    });

    it('rueckt auch bei einem Knoten aus Ring 2 vorlaeufig um, ueber seinen Nachbarn', () => {
      const ring = [n('a', 'aehnlich', [n('a1', 'thema')])];
      const neu = vorlaeufig(mitte, ring, 'a1');
      expect(neu.mitte.id).toBe('a1');
      expect(neu.nachbarn.map((x) => [x.id, x.kante])).toEqual([['a', 'thema']]);
      expect(neu.nachbarn[0].weiter?.map((x) => [x.id, x.kante])).toEqual([['m', 'aehnlich']]);
    });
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
