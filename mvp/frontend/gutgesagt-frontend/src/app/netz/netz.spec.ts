import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';

import { FunktionenService } from '../services/funktionen.service';
import {
  BeitragNetz,
  DETAILSTUFEN,
  HINWEIS_ID,
  NACHBARN_URL,
  NachbarnService,
  PLAETZE,
  detailstufe,
  kernUndRand,
  mitAntworten,
  naechsterMassstab,
  VORRAT_MS,
  NetzNachbar,
  hoefe,
  kantenSatz,
  netzLage,
  ringFolge,
  umbrechen,
  AussageNetz,
  PLAETZE_BRUECKE,
  brueckenLage,
  brueckenRing,
  hoeheBrueckeSchmal,
  BRUECKE_NAH_AB,
  GETEILT_HOECHSTENS,
  NAEHE_BAND_AB,
  freieWinkel,
  naeheBaender,
  streckeOhneKaesten,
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
        sternbild: null,
        sternbilder: [],
        sternbildPaare: [],
      });
    });

    it('nimmt auf dem Beitrag das Sternbild seiner Aussage mit, mit Antworten und Nutzung', () => {
      let netz: BeitragNetz | null = null;
      TestBed.inject(NachbarnService).beitrag('b-1').subscribe((e) => (netz = e));
      http.expectOne(`${NACHBARN_URL}/beitrag/b-1?tiefe=2`).flush({
        aktiv: true,
        nachbarn: [{ id: 'a', art: 'aussage', text: 'A', kante: 'antwort' }],
        sternbild: {
          aussage: { id: 'a', text: 'A' },
          antworten: [{ id: 'b-1', content_type: 'commentary', titel: 'B', nutzung: 3 }],
          nachbarn: [{ id: 'b-1', art: 'commentary', text: 'B', kante: 'antwort' }, { id: 'x', art: 'aussage', text: 'X', kante: 'kaputt' }],
        },
      });
      const stern = netz!.sternbild!;
      expect(stern.aussage).toEqual({ id: 'a', text: 'A', themen: [] });
      expect(stern.antworten.map((x) => [x.id, x.nutzung])).toEqual([['b-1', 3]]);
      // Unbekannte Kanten fallen auch im Sternbild weg
      expect(stern.nachbarn.map((x) => x.id)).toEqual(['b-1']);
    });

    it('nimmt bei mehreren Aussagen je Aussage ein Sternbild mit und laesst Unlesbares weg', () => {
      let netz: BeitragNetz | null = null;
      TestBed.inject(NachbarnService).beitrag('b-1').subscribe((e) => (netz = e));
      const bild = (id: string) => ({
        aussage: { id, text: id.toUpperCase() },
        antworten: [{ id: `k-${id}`, content_type: 'commentary', titel: 'K', nutzung: 2 }],
        nachbarn: [{ id: `k-${id}`, art: 'commentary', text: 'K', kante: 'antwort' }],
      });
      http.expectOne(`${NACHBARN_URL}/beitrag/b-1?tiefe=2`).flush({
        aktiv: true,
        nachbarn: [],
        sternbild: bild('a'),
        sternbilder: [bild('a'), { aussage: null }, bild('c')],
        sternbild_paare: [{ a: 'a', b: 'c', naehe: 0.8 }, { a: 'a', b: 'x', naehe: 'kaputt' }],
      });
      expect(netz!.sternbilder.map((s) => s.aussage.id)).toEqual(['a', 'c']);
      expect(netz!.sternbildPaare).toEqual([{ a: 'a', b: 'c', naehe: 0.8 }]);
      expect(netz!.sternbilder[1].antworten[0].nutzung).toBe(2);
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
      expect(ergebnis).toEqual({ nachbarn: [], paare: [], sternbild: null, sternbilder: [], sternbildPaare: [] });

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

    it('legt das Sternbild: Antworten als Kern um die Mitte, Nachbarn als Rand aussen, dahinter deren Nachbarn', () => {
      const lage = netzLage(mitte, [n('a', 'antwort', [n('a1', 'thema')]), n('b', 'thema', [n('b1', 'thema'), n('b2', 'aehnlich')])], 1000, 500);
      // Die Antworten der Mitte bekommen keine zweite Ebene: Das Sternbild zeigt sie nicht
      expect(lage.knoten.map((k) => [k.id, k.tiefe, k.rolle])).toEqual([
        ['m', 0, 'mitte'],
        ['a', 1, 'kern'],
        ['b', 1, 'rand'],
        ['b1', 2, 'weiter'],
        ['b2', 2, 'weiter'],
      ]);
      const abstand = (id: string) => {
        const k = lage.knoten.find((x) => x.id === id)!;
        return Math.hypot(k.x - lage.knoten[0].x, (k.y - lage.knoten[0].y) / 0.68);
      };
      expect(abstand('b')).toBeGreaterThan(abstand('a') + 60);
      expect(abstand('b1')).toBeGreaterThan(abstand('b') + 30);
      expect(lage.kanten.map((k) => [k.von, k.zu, k.art, k.tiefe, k.rolle])).toEqual([
        ['m', 'a', 'antwort', 1, 'kern'],
        ['m', 'b', 'thema', 1, 'rand'],
        ['b', 'b1', 'thema', 2, 'weiter'],
        ['b', 'b2', 'aehnlich', 2, 'weiter'],
      ]);
    });

    it('ordnet den Kern nach Nutzung ab oben im Uhrzeigersinn, die Groesse folgt der Nutzung', () => {
      const ring = [
        { ...n('selten', 'antwort'), nutzung: 1 },
        { ...n('oft', 'antwort'), nutzung: 16 },
        { ...n('mittel', 'antwort'), nutzung: 4 },
      ];
      const kern = netzLage(mitte, ring, 360, 560).knoten.filter((k) => k.rolle === 'kern');
      expect(kern.map((k) => k.id)).toEqual(['oft', 'mittel', 'selten']);
      expect(kern[0].y).toBeLessThan(netzLage(mitte, ring, 360, 560).knoten[0].y - 60);
      expect(kern.map((k) => k.gewicht)).toEqual([1, 0.5, 0.25]);
    });

    it('stellt den Beitrag dieser Seite in Ebene 1, auch wenn er wenig genutzt ist', () => {
      const ring = Array.from({ length: 12 }, (_, i) => ({ ...n(`k${i}`, 'antwort'), nutzung: 20 - i }));
      const ohne = netzLage(mitte, ring, 1000, 500).knoten.find((k) => k.id === 'k11')!;
      expect(ohne.ebene).toBe(2);
      const lage = netzLage(mitte, ring, 1000, 500, [], 'k11');
      const ebene1 = lage.knoten.filter((k) => k.rolle === 'kern' && k.ebene === 1).map((k) => k.id);
      expect(ebene1.length).toBe(PLAETZE.kern.ebene1[1]);
      expect(ebene1).toContain('k11');
      // Seine eigenen Nachbarn (Varianten) haengen an ihm, auch wenn die Mitte eine Aussage ist
      const mitVariante = ring.map((x) => (x.id === 'k11' ? { ...x, weiter: [n('v', 'variante')] } : x));
      expect(netzLage(mitte, mitVariante, 1000, 500, [], 'k11').knoten.find((k) => k.id === 'v')?.eltern).toBe('k11');
    });

    it('zeigt keinen Knoten doppelt und die Mitte nie in Ring 2', () => {
      const lage = netzLage(mitte, [n('a', 'antwort', [n('m', 'antwort'), n('b', 'thema'), n('c', 'thema')]), n('b', 'thema', [n('c', 'thema')])], 1000, 500);
      const ids = lage.knoten.map((k) => k.id);
      expect(ids).toEqual(['m', 'a', 'b', 'c']);
    });

    it('waehlt aus: Ebene 1 zeigt am Handy 6 Antworten und 4 Nachbarn, Ebene 2 mehr, der Rest steht in der Liste', () => {
      const antworten = Array.from({ length: 12 }, (_, i) => n(`k${i}`, 'antwort'));
      const nachbarn = Array.from({ length: 12 }, (_, i) => n(`r${i}`, 'thema', [n(`r${i}x`, 'thema'), n(`r${i}y`, 'thema'), n(`r${i}z`, 'thema')]));
      const lage = netzLage(mitte, [...antworten, ...nachbarn], 360, 560);
      const zahl = (rolle: string, ebene: number) => lage.knoten.filter((k) => k.rolle === rolle && k.ebene === ebene && !k.hinweis).length;
      expect([zahl('kern', 1), zahl('kern', 2), zahl('rand', 1), zahl('rand', 2)]).toEqual([6, 4, 4, 6]);
      // Am Handy je Randknoten der ersten Ebene 2 Nachbarn
      expect(lage.knoten.filter((k) => k.tiefe === 2).length).toBe(8);
      // Draussen liegt mehr: der stumme Hinweis, ohne Zahl
      const hinweis = lage.knoten.filter((k) => k.hinweis);
      expect(hinweis.map((k) => [k.id, k.text, k.ebene])).toEqual([[HINWEIS_ID, '', 1]]);
      // Was erst in Ebene 2 kommt, liegt weiter draussen (Rand) bzw. verdichtet innen (Kern)
      const r = (k: { x: number; y: number }) => Math.hypot(k.x - 180, (k.y - 270) / 1.18);
      const max = (rolle: string, ebene: number) => Math.max(...lage.knoten.filter((k) => k.rolle === rolle && k.ebene === ebene && !k.hinweis).map(r));
      const min = (rolle: string, ebene: number) => Math.min(...lage.knoten.filter((k) => k.rolle === rolle && k.ebene === ebene && !k.hinweis).map(r));
      expect(min('rand', 2)).toBeGreaterThan(max('rand', 1));
      expect(max('kern', 2)).toBeLessThan(min('kern', 1));
    });

    it('ohne Verborgenes kein Randhinweis', () => {
      expect(netzLage(mitte, [n('a', 'antwort'), n('b', 'thema')], 360, 560).knoten.some((k) => k.hinweis)).toBeFalse();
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
      // Im Rand (neben einer Antwort); der Kern ordnet nach Nutzung
      const lage = netzLage(mitte, [n('k', 'antwort'), mit('nah', 0.95), mit('fern', 0.05), mit('c', 0.5), mit('d', 0.5)], 1000, 500);
      // Gleicher Abstand in der Ellipse: nah bei Nahem, fern bei Fernem
      const ellipse = (id: string) => {
        const k = lage.knoten.find((x) => x.id === id)!;
        return Math.hypot(k.x - 500, (k.y - 240) / 0.68);
      };
      expect(ellipse('nah')).toBeLessThan(ellipse('fern') - 25);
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
      const ring = [n('k', 'antwort'), mit('a', 0.5), mit('b', 0.5), mit('c', 0.5), mit('d', 0.5), mit('e', 0.5), mit('f', 0.5)];
      const ohne = netzLage(mitte, ring, 1000, 500);
      const mitPaar = netzLage(mitte, ring, 1000, 500, [{ a: 'a', b: 'd', naehe: 0.9 }]);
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
      expect(netzLage(mitte, ring, 1000, 500, paare)).toEqual(netzLage(mitte, ring, 1000, 500, paare));
      // Dieselben Paare in anderer Reihenfolge: dasselbe Bild
      expect(netzLage(mitte, ring, 1000, 500, [...paare].reverse())).toEqual(netzLage(mitte, ring, 1000, 500, paare));
    });

    it('haelt Beschriftungen in Ring 1 auseinander, auch bei sehr nahen Paaren', () => {
      const ring = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => mit(id, 0.9));
      const paare = [{ a: 'a', b: 'b', naehe: 1 }, { a: 'c', b: 'd', naehe: 1 }, { a: 'e', b: 'f', naehe: 1 }];
      for (const breite of [1000, 360]) {
        const ring1 = netzLage(mitte, ring, breite, 500, paare).knoten.filter((k) => k.tiefe === 1);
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

    it('kehrt beim vorlaeufigen Umruecken auch „beruht auf“ um', () => {
      const original = { ...n('o', 'variante'), original: true };
      const variante = { ...n('v', 'variante'), original: false };
      expect(vorlaeufig(mitte, [original], 'o').nachbarn[0]).toEqual(jasmine.objectContaining({ id: 'm', original: false }));
      expect(vorlaeufig(mitte, [variante], 'v').nachbarn[0]).toEqual(jasmine.objectContaining({ id: 'm', original: true }));
      // Ohne Variante bleibt die alte Mitte ohne Angabe
      expect('original' in vorlaeufig(mitte, [n('a', 'aehnlich')], 'a').nachbarn[0]).toBeFalse();
    });

    it('nennt das Original als solches, Varianten bleiben „Variante“', () => {
      expect(kantenSatz({ ...n('o', 'variante'), original: true }, false)).toBe('Das Original, auf dem dies beruht');
      expect(kantenSatz(n('v', 'variante'), false)).toBe('Variante');
    });

    it('stellt den Beitrag dieser Seite immer in Ebene 1, auch als wenigstgenutzte von vielen (letzter Platz)', () => {
      const antworten = Array.from({ length: 20 }, (_, i) => ({ ...n(`k${i}`, 'antwort'), art: 'commentary', nutzung: 100 - i }));
      for (const breite of [360, 1200]) {
        const lage = netzLage(mitte, antworten, breite, 600, [], 'k19');
        const erste = lage.knoten.filter((k) => k.rolle === 'kern' && k.ebene === 1);
        const plaetze = PLAETZE.kern.ebene1[breite < 600 ? 0 : 1];
        expect(erste.length).toBe(plaetze);
        expect(erste.map((k) => k.id)).toContain('k19');
        // Er ersetzt den letzten Platz, die meistgenutzten davor bleiben
        expect(erste.map((k) => k.id).filter((id) => id !== 'k19')).toEqual(antworten.slice(0, plaetze - 1).map((x) => x.id));
      }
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

  describe('Mehrere Sternbilder (brueckenLage)', () => {
    const beitrag = { id: 'b', art: 'commentary', text: 'Der Beitrag' };
    const bild = (a: string, antworten: [string, number][]): AussageNetz => ({
      aussage: { id: a, text: `Aussage ${a}`, themen: [{ schluessel: 't', name: 'T', motiv: 'themen/t.svg' }] },
      antworten: antworten.map(([id, nutzung]) => ({ id, content_type: 'commentary', titel: `Antwort ${id}`, nutzung })),
      nachbarn: [],
      paare: [],
      gesucht: null,
      mehr_antworten: false,
    });
    const zwei = [
      bild('a1', [['x1', 3], ['b', 9], ['x2', 12], ['x3', 1], ['x4', 5], ['x5', 2], ['x6', 4], ['x7', 8]]),
      bild('a2', [['y1', 7], ['x2', 1], ['b', 2]]),
    ];
    const varianteN: NetzNachbar = { id: 'v', art: 'commentary', text: 'Variante', kante: 'variante' };
    const ring = brueckenRing([{ id: 'a1', art: 'aussage', text: 'A1', kante: 'antwort', naehe: 0.7 }, varianteN], zwei, 'b');

    it('baut je Aussage einen Nachbarn, ihre Antworten meistgenutzt zuerst, ohne den Beitrag', () => {
      expect(ring.map((n) => [n.id, n.kante])).toEqual([
        ['a1', 'antwort'],
        ['a2', 'antwort'],
        ['v', 'variante'],
      ]);
      expect(ring[0].weiter!.map((w) => w.id)).toEqual(['x2', 'x7', 'x4', 'x6', 'x1', 'x5', 'x3']);
      expect(ring[0].naehe).toBe(0.7);
      expect(ring[1].motiv).toBe('themen/t.svg');
      expect(ring[1].weiter!.map((w) => w.id)).toEqual(['y1', 'x2']);
    });

    it('legt den Beitrag als Bruecke zwischen die Sternbilder, mit jeder Aussage verbunden; kein Knoten doppelt', () => {
      const lage = brueckenLage(beitrag, ring, 1400, 760);
      const ids = lage.knoten.map((k) => k.id);
      expect(new Set(ids).size).toBe(ids.length);
      const mitte = lage.knoten[0];
      expect(mitte.rolle).toBe('mitte');
      const [k1, k2] = ['a1', 'a2'].map((id) => lage.knoten.find((k) => k.id === id)!);
      expect(k1.kopf && k2.kopf).toBeTrue();
      // Breit nebeneinander, die Bruecke dazwischen
      expect(k1.x).toBeLessThan(mitte.x - 200);
      expect(k2.x).toBeGreaterThan(mitte.x + 200);
      expect(lage.kanten.filter((k) => k.von === 'b' && k.art === 'antwort').map((k) => k.zu)).toEqual(['a1', 'a2']);
    });

    it('stellt eine geteilte Antwort einmal zwischen beide Aussagen, mit je einer Linie zu beiden', () => {
      for (const [breite, hoehe] of [[1440, 760], [360, hoeheBrueckeSchmal(2)]]) {
        const lage = brueckenLage(beitrag, ring, breite, hoehe);
        const mitte = lage.knoten[0];
        const [k1, k2] = ['a1', 'a2'].map((id) => lage.knoten.find((k) => k.id === id)!);
        const x2 = lage.knoten.filter((k) => k.id === 'x2');
        expect(x2.length).toBe(1);
        expect([x2[0].eltern, x2[0].auch, x2[0].ebene, x2[0].rolle]).toEqual(['a1', ['a2'], 1, 'kern']);
        expect(lage.kanten.filter((k) => k.zu === 'x2').map((k) => [k.von, k.art])).toEqual([
          ['a1', 'antwort'],
          ['a2', 'antwort'],
        ]);
        // Zwischen beiden: naeher an der Mitte zwischen ihnen als an jeder der beiden, frei von der Bruecke
        const zwischen = { x: (k1.x + k2.x) / 2, y: (k1.y + k2.y) / 2 };
        const zu = (p: { x: number; y: number }) => Math.hypot(x2[0].x - p.x, x2[0].y - p.y);
        expect(zu(zwischen)).withContext(`${breite}`).toBeLessThan(Math.min(zu(k1), zu(k2)));
        expect(zu(mitte)).withContext(`${breite}`).toBeGreaterThanOrEqual(80);
        // Nicht auf einer Linie zur Bruecke
        for (const k of [k1, k2]) {
          const t = Math.max(0, Math.min(1, ((x2[0].x - mitte.x) * (k.x - mitte.x) + (x2[0].y - mitte.y) * (k.y - mitte.y)) / ((k.x - mitte.x) ** 2 + (k.y - mitte.y) ** 2)));
          expect(Math.hypot(x2[0].x - (mitte.x + t * (k.x - mitte.x)), x2[0].y - (mitte.y + t * (k.y - mitte.y)))).toBeGreaterThanOrEqual(36);
        }
      }
    });

    it('nimmt die geteilte aus den eigenen Plaetzen; ohne geteilte gibt es kein „auch“', () => {
      const lage = brueckenLage(beitrag, ring, 1440, 760);
      expect(lage.knoten.filter((k) => k.eltern === 'a2' && !k.auch).map((k) => k.id)).toEqual(['y1']);
      const ohne = brueckenRing([], [zwei[0], bild('a2', [['y1', 7]])], 'b');
      expect(brueckenLage(beitrag, ohne, 1440, 760).knoten.some((k) => k.auch)).toBeFalse();
    });

    it('kappt je Sternbild wie PLAETZE_BRUECKE, weitere liegen innen erst ab Ebene 2, ein stummer Hinweis', () => {
      const lage = brueckenLage(beitrag, ring, 1400, 760);
      const von = (bild: number, ebene: number) => lage.knoten.filter((k) => k.bild === bild && !k.kopf && !k.auch && k.ebene === ebene).length;
      expect(von(0, 1)).toBe(PLAETZE_BRUECKE[2].ebene1[1]);
      // Die geteilte x2 steht zwischen den Sternbildern: Fuer Ebene 2 bleibt eine der sieben eigenen
      expect(von(0, 2)).toBe(1);
      expect(lage.knoten.some((k) => k.hinweis)).toBeTrue();
      const schmal = brueckenLage(beitrag, ring, 360, hoeheBrueckeSchmal(2));
      expect(schmal.knoten.filter((k) => k.bild === 0 && !k.kopf && !k.auch && k.ebene === 1).length).toBe(PLAETZE_BRUECKE[2].ebene1[0]);
    });

    it('haelt die Antworten um ihre Aussage, die Luecke zur Bruecke hin frei', () => {
      const lage = brueckenLage(beitrag, ring, 1400, 760);
      const mitte = lage.knoten[0];
      const kopf = lage.knoten.find((k) => k.id === 'a1')!;
      const zurBruecke = Math.atan2(mitte.y - kopf.y, mitte.x - kopf.x);
      for (const k of lage.knoten.filter((x) => x.bild === 0 && !x.kopf && !x.auch && x.ebene === 1)) {
        expect(k.eltern).toBe('a1');
        const w = Math.atan2(k.y - kopf.y, k.x - kopf.x);
        const abstand = Math.abs(Math.atan2(Math.sin(w - zurBruecke), Math.cos(w - zurBruecke)));
        expect(abstand).toBeGreaterThan(0.6);
      }
    });

    it('steht am Handy untereinander und im Feld; drei Sternbilder brauchen mehr Hoehe', () => {
      const lage = brueckenLage(beitrag, ring, 340, hoeheBrueckeSchmal(2));
      const [k1, k2] = ['a1', 'a2'].map((id) => lage.knoten.find((k) => k.id === id)!);
      expect(k2.y - k1.y).toBeGreaterThan(300);
      for (const k of lage.knoten) {
        expect(k.x).toBeGreaterThan(0);
        expect(k.x).toBeLessThan(340);
        expect(k.y).toBeGreaterThan(0);
        expect(k.y).toBeLessThan(hoeheBrueckeSchmal(2));
      }
      expect(hoeheBrueckeSchmal(3)).toBeGreaterThan(hoeheBrueckeSchmal(2));
      const drei = brueckenRing([], [...zwei, bild('a3', [['z1', 1]])], 'b');
      // Am Handy hoechstens zwei Sternbilder (19.12.): die dritte Aussage steht leise am Rand
      const lage3 = brueckenLage(beitrag, drei, 340, hoeheBrueckeSchmal(2));
      expect(lage3.knoten.filter((k) => k.kopf).map((k) => k.id)).toEqual(['a1', 'a2']);
      const a3 = lage3.knoten.find((k) => k.id === 'a3')!;
      expect([a3.tiefe, a3.rolle]).toEqual([2, 'weiter']);
      expect(lage3.kanten.some((k) => k.von === 'b' && k.zu === 'a3')).toBeTrue();
      for (const k of lage3.knoten) {
        expect(k.x).toBeGreaterThan(0);
        expect(k.x).toBeLessThan(340);
        expect(k.y).toBeLessThan(hoeheBrueckeSchmal(2));
      }
      // Am Desktop bleibt das Dreieck
      expect(brueckenLage(beitrag, drei, 1400, 760).knoten.filter((k) => k.kopf).length).toBe(3);
    });

    it('ist ohne Zufall: gleiche Daten, gleiche Lage; die Variante haengt blass am Beitrag', () => {
      const a = brueckenLage(beitrag, ring, 1400, 760);
      const b = brueckenLage(beitrag, ring, 1400, 760);
      expect(a).toEqual(b);
      const v = a.knoten.find((k) => k.id === 'v')!;
      expect([v.tiefe, v.rolle, v.eltern]).toEqual([2, 'weiter', 'b']);
    });

    // Geteilte Antwort = nah (17.12.): Der Abstand der Sternbilder folgt der Naehe ihrer Aussagen
    const abstand = (lage: ReturnType<typeof brueckenLage>, a: string, b: string) => {
      const [p, q] = [a, b].map((id) => lage.knoten.find((k) => k.id === id)!);
      return Math.hypot(p.x - q.x, p.y - q.y);
    };

    it('legt nahe Sternbilder dichter zusammen, ferne und ohne Angabe am festen Platz', () => {
      for (const [breite, hoehe] of [[1400, 760], [360, hoeheBrueckeSchmal(2)]]) {
        const ohne = brueckenLage(beitrag, ring, breite, hoehe);
        const fern = brueckenLage(beitrag, ring, breite, hoehe, [{ a: 'a1', b: 'a2', naehe: 0 }]);
        const halb = brueckenLage(beitrag, ring, breite, hoehe, [{ a: 'a2', b: 'a1', naehe: 0.5 }]);
        const nah = brueckenLage(beitrag, ring, breite, hoehe, [{ a: 'a1', b: 'a2', naehe: 1 }]);
        const kaum = brueckenLage(beitrag, ring, breite, hoehe, [{ a: 'a1', b: 'a2', naehe: BRUECKE_NAH_AB }]);
        expect(fern).toEqual(ohne);
        expect(kaum).toEqual(ohne);
        expect(abstand(halb, 'a1', 'a2')).toBeLessThan(abstand(ohne, 'a1', 'a2'));
        expect(abstand(nah, 'a1', 'a2')).toBeLessThanOrEqual(abstand(halb, 'a1', 'a2'));
        // Die Bruecke bleibt, wo sie war
        expect([nah.knoten[0].x, nah.knoten[0].y]).toEqual([ohne.knoten[0].x, ohne.knoten[0].y]);
      }
    });

    it('rueckt auch ganz nah nicht ineinander: kein Knoten auf einem anderen, alles im Feld (360 und 1440)', () => {
      const drei = brueckenRing([], [...zwei, bild('a3', [['z1', 1], ['z2', 2], ['z3', 3], ['z4', 4]])], 'b');
      const alleNah = [{ a: 'a1', b: 'a2', naehe: 1 }, { a: 'a1', b: 'a3', naehe: 1 }, { a: 'a2', b: 'a3', naehe: 1 }];
      const faelle: [NetzNachbar[], number, number][] = [
        [ring, 1440, 760],
        [ring, 360, hoeheBrueckeSchmal(2)],
        [drei, 1440, 760],
        [drei, 360, hoeheBrueckeSchmal(3)],
      ];
      for (const [r, breite, hoehe] of faelle) {
        const lage = brueckenLage(beitrag, r, breite, hoehe, alleNah);
        const sichtbar = lage.knoten.filter((k) => !k.hinweis && k.ebene === 1);
        for (let i = 0; i < sichtbar.length; i++) {
          const k = sichtbar[i];
          expect(k.x).toBeGreaterThan(0);
          expect(k.x).toBeLessThan(breite);
          expect(k.y).toBeGreaterThan(0);
          expect(k.y).toBeLessThan(hoehe);
          for (const l of sichtbar.slice(i + 1)) {
            expect(Math.hypot(k.x - l.x, k.y - l.y)).withContext(`${breite}: ${k.id}/${l.id}`).toBeGreaterThan(28);
          }
        }
        // Fremde Sternbilder bleiben getrennt: jede Antwort steht naeher an ihrer Aussage als an einer anderen
        const koepfe = lage.knoten.filter((k) => k.kopf);
        for (const k of lage.knoten.filter((x) => x.bild !== undefined && !x.kopf && !x.auch && x.ebene === 1)) {
          const eigen = koepfe.find((x) => x.bild === k.bild)!;
          for (const fremd of koepfe.filter((x) => x.bild !== k.bild)) {
            expect(Math.hypot(k.x - eigen.x, k.y - eigen.y)).toBeLessThan(Math.hypot(k.x - fremd.x, k.y - fremd.y));
          }
        }
      }
    });

    it('rueckt bei drei Aussagen das nahe Paar zusammen, die ferne bleibt weiter weg', () => {
      const drei = brueckenRing([], [...zwei, bild('a3', [['z1', 1]])], 'b');
      const ohne = brueckenLage(beitrag, drei, 1440, 760);
      const lage = brueckenLage(beitrag, drei, 1440, 760, [{ a: 'a1', b: 'a2', naehe: 1 }]);
      // Deutlich (Entscheidung 17.12.: „Deutlicher zueinander“): mindestens 30 % naeher
      expect(abstand(lage, 'a1', 'a2')).toBeLessThan(0.7 * abstand(ohne, 'a1', 'a2'));
      // Die ferne bleibt aussen, an ihrem Platz
      const a3 = (l: typeof lage) => l.knoten.find((k) => k.id === 'a3')!;
      expect([a3(lage).x, a3(lage).y]).toEqual([a3(ohne).x, a3(ohne).y]);
    });

    it('laesst unter jeder Aussage Platz fuer ihren Titel: keine Linie ihres Rings laeuft hindurch (360 und 1440)', () => {
      const drei = brueckenRing([], [...zwei, bild('a3', [['z1', 1], ['z2', 2], ['z3', 3], ['z4', 4], ['x2', 2]])], 'b');
      for (const [r, breite, hoehe] of [[drei, 360, hoeheBrueckeSchmal(3)], [drei, 1440, 760], [ring, 360, hoeheBrueckeSchmal(2)]] as [NetzNachbar[], number, number][]) {
        const lage = brueckenLage(beitrag, r, breite, hoehe, [{ a: 'a1', b: 'a2', naehe: 1 }]);
        for (const k of lage.knoten.filter((x) => x.bild !== undefined && !x.kopf && !x.auch && x.ebene === 1)) {
          const kopf = lage.knoten.find((x) => x.id === k.eltern)!;
          const w = Math.atan2(k.y - kopf.y, k.x - kopf.x);
          // Der Titel steht unter der Aussage, ueber ihr, wenn die Bruecke darunter liegt
          const titel = kopf.titelOben ? -Math.PI / 2 : Math.PI / 2;
          expect(Math.abs(Math.atan2(Math.sin(w - titel), Math.cos(w - titel)))).withContext(`${breite}: ${k.id}`).toBeGreaterThan(0.4);
        }
      }
    });

    it('setzt den Titel einer Aussage ueber sie, wenn die Bruecke darunter liegt (am Handy die erste)', () => {
      const drei = brueckenRing([], [...zwei, bild('a3', [['z1', 1]])], 'b');
      for (const [r, breite, hoehe] of [[ring, 320, hoeheBrueckeSchmal(2)], [drei, 360, hoeheBrueckeSchmal(3)]] as [NetzNachbar[], number, number][]) {
        const lage = brueckenLage(beitrag, r, breite, hoehe);
        const mitte = lage.knoten[0];
        for (const k of lage.knoten.filter((x) => x.kopf)) {
          // Oben genau die Aussagen, unter denen die Bruecke liegt
          expect(!!k.titelOben).withContext(`${breite}: ${k.id}`).toBe(mitte.y > k.y + 100 && Math.abs(mitte.x - k.x) < mitte.y - k.y);
        }
        expect(lage.knoten.find((k) => k.id === 'a1')!.titelOben).withContext(`${breite}`).toBeTrue();
      }
      // Breit nebeneinander: alle Titel unten
      expect(brueckenLage(beitrag, ring, 1440, 760).knoten.some((k) => k.titelOben)).toBeFalse();
    });

    it('schneidet aus einer Strecke die Stuecke in Kaesten heraus', () => {
      const a = { x: 0, y: 0 };
      const b = { x: 100, y: 0 };
      expect(streckeOhneKaesten(a, b, [])).toEqual([[a, b]]);
      const zwei = streckeOhneKaesten(a, b, [{ l: 20, r: 40, o: -5, u: 5 }, { l: 35, r: 50, o: -5, u: 5 }]);
      expect(zwei.map(([p, q]) => [p.x, q.x])).toEqual([[0, 20], [50, 100]]);
      // Daneben oder am Ende: nichts bzw. nur das Ende fehlt; zu kurze Reste fallen weg
      expect(streckeOhneKaesten(a, b, [{ l: 20, r: 40, o: 5, u: 9 }]).length).toBe(1);
      expect(streckeOhneKaesten(a, b, [{ l: 99, r: 120, o: -5, u: 5 }]).map(([p, q]) => [p.x, q.x])).toEqual([[0, 99]]);
      expect(streckeOhneKaesten(a, b, [{ l: 1, r: 120, o: -5, u: 5 }])).toEqual([]);
      // Schraeg durch eine Ecke
      const s = streckeOhneKaesten(a, { x: 100, y: 100 }, [{ l: 40, r: 60, o: 40, u: 60 }]);
      expect(s.map(([p, q]) => [p.x, q.x])).toEqual([[0, 40], [60, 100]]);
    });

    it('legt Naehe-Baender erst ab NAEHE_BAND_AB um zwei Aussagen im Bild, unbekannte fallen weg', () => {
      const drei = brueckenRing([], [...zwei, bild('a3', [['z1', 1]])], 'b');
      const lage = brueckenLage(beitrag, drei, 1440, 760);
      const baender = naeheBaender(
        lage,
        [
          { a: 'a1', b: 'a2', naehe: NAEHE_BAND_AB },
          { a: 'a2', b: 'a3', naehe: NAEHE_BAND_AB - 0.01 },
          { a: 'a1', b: 'gibt-es-nicht', naehe: 1 },
          // Ein Beitrag ist kein Kopf: kein Band, auch nicht bei voller Naehe
          { a: 'a1', b: 'x2', naehe: 1 },
        ],
        false,
      );
      expect(baender.map((b) => b.id)).toEqual(['a1|a2']);
      const [k1, k2] = ['a1', 'a2'].map((id) => lage.knoten.find((k) => k.id === id)!);
      const band = baender[0];
      expect([band.x, band.y]).toEqual([(k1.x + k2.x) / 2, (k1.y + k2.y) / 2]);
      // Um beide herum, mit Rand; schmal ist der Rand kleiner
      expect(band.rx).toBeCloseTo(Math.hypot(k2.x - k1.x, k2.y - k1.y) / 2 + 110);
      expect(band.winkel).toBeCloseTo((Math.atan2(k2.y - k1.y, k2.x - k1.x) * 180) / Math.PI);
      expect(naeheBaender(lage, [{ a: 'a1', b: 'a2', naehe: 1 }], true)[0].rx).toBeLessThan(band.rx);
      expect(naeheBaender(lage, [], false)).toEqual([]);
    });

    it('stellt bei 320 px drei geteilte Antworten frei zwischen die Sternbilder, eine vierte bleibt im ersten', () => {
      const geteilt = brueckenRing(
        [],
        [
          bild('a1', [['g1', 9], ['g2', 8], ['g3', 7], ['g4', 1], ['x1', 5], ['x3', 4]]),
          bild('a2', [['g1', 9], ['g2', 8], ['g3', 7], ['g4', 1], ['y1', 5]]),
        ],
        'b',
      );
      const lage = brueckenLage(beitrag, geteilt, 320, hoeheBrueckeSchmal(2));
      const mitte = lage.knoten[0];
      const gs = lage.knoten.filter((k) => k.auch);
      expect(gs.map((k) => k.id)).toEqual(['g1', 'g2', 'g3']);
      expect(GETEILT_HOECHSTENS).toBe(3);
      // Die vierte steht nur im ersten Sternbild, mit einer Linie
      expect(lage.knoten.filter((k) => k.id === 'g4').map((k) => [k.eltern, k.auch])).toEqual([['a1', undefined]]);
      expect(lage.kanten.filter((k) => k.zu === 'g4').length).toBe(1);
      for (const [i, g] of gs.entries()) {
        expect(lage.kanten.filter((k) => k.zu === g.id).map((k) => k.von)).toEqual(['a1', 'a2']);
        expect(g.x).withContext(g.id).toBeGreaterThanOrEqual(30);
        expect(g.x).withContext(g.id).toBeLessThanOrEqual(290);
        expect(Math.hypot(g.x - mitte.x, g.y - mitte.y)).withContext(g.id).toBeGreaterThanOrEqual(80);
        for (const h of gs.slice(i + 1)) {
          expect(Math.hypot(g.x - h.x, g.y - h.y)).withContext(`${g.id}/${h.id}`).toBeGreaterThanOrEqual(44);
        }
      }
    });

    it('legt eine geteilte Antwort auch ohne freien Platz nicht auf die Bruecke (Rueckfall)', () => {
      // 200 px breit: Keine Probe ist frei von den Ringen, es gilt der Rueckfall
      for (const naehe of [0, 1]) {
        const lage = brueckenLage(beitrag, ring, 200, hoeheBrueckeSchmal(2), [{ a: 'a1', b: 'a2', naehe }]);
        const mitte = lage.knoten[0];
        const x2 = lage.knoten.find((k) => k.id === 'x2')!;
        expect(x2.auch).toEqual(['a2']);
        expect(Math.hypot(x2.x - mitte.x, x2.y - mitte.y)).withContext(`${naehe}`).toBeGreaterThanOrEqual(40);
        expect(x2.x).toBeGreaterThan(0);
        expect(x2.x).toBeLessThan(200);
      }
    });

    it('verteilt Winkel gleichmaessig ausserhalb der Luecken', () => {
      const w = freieWinkel(2, 0, [{ w: 0, halb: Math.PI / 2 }]);
      expect(w[0]).toBeCloseTo(Math.PI / 2 + Math.PI / 4);
      expect(w[1]).toBeCloseTo(Math.PI / 2 + (3 * Math.PI) / 4);
      // Zwei Luecken, eine ueber 2π hinaus
      for (const x of freieWinkel(5, 0, [{ w: 0.1, halb: 0.5 }, { w: Math.PI, halb: 0.5 }])) {
        const rel = ((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        expect(Math.min(Math.abs(rel - 0.1), 2 * Math.PI - Math.abs(rel - 0.1))).toBeGreaterThanOrEqual(0.5);
        expect(Math.abs(rel - Math.PI)).toBeGreaterThanOrEqual(0.5);
      }
      expect(freieWinkel(0, 0, [])).toEqual([]);
      expect(freieWinkel(2, 0, [{ w: 0, halb: 4 }]).length).toBe(2);
    });

    it('stellt Antworten auf alle drei Aussagen ebenso nur einmal hin, mit drei Linien', () => {
      const drei = brueckenRing([], [...zwei, bild('a3', [['z1', 1], ['x2', 3]])], 'b');
      const lage = brueckenLage(beitrag, drei, 1440, 760);
      expect(lage.knoten.filter((k) => k.id === 'x2').length).toBe(1);
      expect(lage.knoten.find((k) => k.id === 'x2')!.auch).toEqual(['a2', 'a3']);
      expect(lage.kanten.filter((k) => k.zu === 'x2').map((k) => k.von)).toEqual(['a1', 'a2', 'a3']);
    });

    it('rueckt auch zwei nahe Sternbilder breit um mindestens 30 % zusammen', () => {
      const ohne = brueckenLage(beitrag, ring, 1440, 760);
      const nah = brueckenLage(beitrag, ring, 1440, 760, [{ a: 'a1', b: 'a2', naehe: 0.95 }]);
      expect(abstand(nah, 'a1', 'a2')).toBeLessThan(0.7 * abstand(ohne, 'a1', 'a2'));
    });
  });

  describe('Sternbild: Auswahl und Detailstufen', () => {
    const a = (id: string, kante: NetzNachbar['kante'], extra: Partial<NetzNachbar> = {}): NetzNachbar => ({ id, art: 'aussage', text: id, kante, ...extra });

    it('Kern sind die Antworten, meistgenutzt zuerst; ohne Antworten ist alles Kern', () => {
      const { kern, rand } = kernUndRand([a('x', 'thema'), a('k1', 'antwort', { nutzung: 2 }), a('k2', 'antwort', { nutzung: 9 }), a('k3', 'antwort')]);
      expect(kern.map((k) => k.id)).toEqual(['k2', 'k1', 'k3']);
      expect(rand.map((k) => k.id)).toEqual(['x']);
      expect(kernUndRand([a('x', 'thema'), a('y', 'aehnlich')]).rand).toEqual([]);
    });

    it('nimmt alle Antworten mit Nutzung dazu; wer schon Nachbar ist, behaelt Naehe und zweite Ebene', () => {
      const nachbarn = [a('k1', 'antwort', { naehe: 0.8, weiter: [a('w', 'thema')] }), a('x', 'thema')];
      const neu = mitAntworten(nachbarn, [
        { id: 'k1', content_type: 'commentary', titel: 'K1', nutzung: 3 },
        { id: 'k2', content_type: 'post', titel: 'K2', nutzung: 7 },
      ]);
      expect(neu.map((x) => [x.id, x.kante, x.nutzung ?? null, x.naehe ?? null])).toEqual([
        ['k1', 'antwort', 3, 0.8],
        ['k2', 'antwort', 7, null],
        ['x', 'thema', null, null],
      ]);
      expect(neu[0].weiter?.map((w) => w.id)).toEqual(['w']);
      expect(neu[1]).toEqual(jasmine.objectContaining({ art: 'post', text: 'K2' }));
      expect(mitAntworten(nachbarn, [])).toBe(nachbarn);
    });

    it('hat sechs Stufen in drei Ebenen, je fein und grob, feinste zuerst', () => {
      expect(DETAILSTUFEN.map((d) => d.id)).toEqual(['e1-fein', 'e1-grob', 'e2-fein', 'e2-grob', 'e3-fein', 'e3-grob']);
      expect(DETAILSTUFEN.map((d) => d.ebene)).toEqual([1, 1, 2, 2, 3, 3]);
      for (let i = 1; i < DETAILSTUFEN.length; i++) {
        expect(DETAILSTUFEN[i].ab).toBeLessThan(DETAILSTUFEN[i - 1].ab);
        // Der Knopf landet in der Stufe, die er ansteuert
        expect(detailstufe(DETAILSTUFEN[i].bei).id).toBe(DETAILSTUFEN[i].id);
      }
    });

    it('bildet den Massstab an den Grenzen auf die Stufe ab', () => {
      const faelle: [number, string][] = [
        [3, 'e1-fein'], [1, 'e1-fein'], [0.99, 'e1-grob'], [0.78, 'e1-grob'], [0.77, 'e2-fein'],
        [0.6, 'e2-fein'], [0.59, 'e2-grob'], [0.45, 'e2-grob'], [0.44, 'e3-fein'], [0.3, 'e3-fein'], [0.29, 'e3-grob'],
      ];
      for (const [k, id] of faelle) {
        expect(detailstufe(k).id).withContext(`k=${k}`).toBe(id);
      }
      // Ohne Nachbarn gibt es keine Nachbarschaft: es bleibt beim Sternbild
      expect(detailstufe(0.5, false).id).toBe('e1-grob');
      // Liegen weitere Antworten innen, endet es bei Ebene 2 fein (dort sind sie antippbar)
      expect(detailstufe(0.5, false, true).id).toBe('e2-fein');
      expect(detailstufe(0.8, false, true).id).toBe('e1-grob');
    });

    it('zeigt in Ebene 1 Antworten mit Titel und Nachbarn blass, in Ebene 2 Nachbarn und Antworten als Punkte', () => {
      const [e1f, e1g, e2f, e2g] = DETAILSTUFEN;
      expect([e1f.rollen.kern.titel, e1g.rollen.kern.titel, e2f.rollen.kern.form, e2g.rollen.kern.form]).toEqual(['alle', 'erster', 'punkt', 'punkt']);
      expect([e1f.rollen.rand.form, e2f.rollen.rand.titel, e2g.rollen.rand.titel]).toEqual(['blass', 'alle', 'keiner']);
      expect(e1f.rollen.rand.bedienbar && e2g.rollen.rand.bedienbar).toBeTrue();
      // In Ebene 2 fein bleiben die Antworten antippbar (sonst waeren die weiteren innen nie erreichbar)
      expect(e2f.rollen.kern.bedienbar).toBeTrue();
      expect(e2g.rollen.kern.bedienbar).toBeFalse();
    });

    it('geht mit Knopf und Taste unter 1 je Schritt eine Stufe, darueber um den Zoomfaktor', () => {
      expect(naechsterMassstab(1, -1)).toBe(0.86);
      expect(naechsterMassstab(0.86, -1)).toBe(0.68);
      expect(naechsterMassstab(0.68, -1)).toBe(0.5);
      expect(naechsterMassstab(0.5, -1)).toBe(0.45);
      expect(naechsterMassstab(0.45, 1)).toBe(0.5);
      expect(naechsterMassstab(0.68, 1)).toBe(0.86);
      expect(naechsterMassstab(0.86, 1)).toBe(1);
      expect(naechsterMassstab(1, 1)).toBe(1.5);
      expect(naechsterMassstab(2.25, -1)).toBe(1.5);
      expect(naechsterMassstab(1.2, -1)).toBe(1);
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
