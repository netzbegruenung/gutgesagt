import { NetzNachbar, netzLage } from './netz';
import { BeschrifteterKnoten, RUHIG_RAND, kasten, laengeIm, ruhigBeschriften, ruhigeHoehe, ruhigeLage } from './netz-ruhig';

const mitte = { id: 'm', art: 'aussage', text: 'Die Grünen wollen mir meine Heizung verbieten!' };
const nb = (id: string, kante: NetzNachbar['kante'], text: string, weiter: NetzNachbar[] = []): NetzNachbar => ({
  id,
  art: kante === 'antwort' ? 'commentary' : 'aussage',
  text,
  kante,
  naehe: 0.5,
  weiter,
});
const voll: NetzNachbar[] = [
  nb('b1', 'antwort', 'Die Heizung im Keller darf weiterlaufen', [nb('w1', 'antwort', 'Ölheizungen werden verboten!')]),
  nb('b2', 'antwort', 'Auf die Planung kommt es an, nicht auf das Baujahr'),
  nb('b3', 'antwort', 'Warm und bezahlbar'),
  nb('b4', 'antwort', 'Zwölf Monate Aufschub'),
  nb('s1', 'aehnlich', 'Wärmepumpen funktionieren nur im Neubau!', [nb('w2', 'aehnlich', 'Im Winter bleibt es kalt!')]),
  nb('s2', 'aehnlich', 'Gas bleibt doch billiger!'),
  nb('t1', 'thema', 'Windräder töten die Vögel!'),
];

function beschriftet(breite: number, nachbarn = voll): BeschrifteterKnoten[] {
  const lage = ruhigeLage(mitte, nachbarn, breite);
  const knoten = lage.knoten.map((k) => ({ ...k, r: 0, zeilen: [], anker: 'middle' as const, lx: 0, ly: 0 }));
  ruhigBeschriften(knoten, lage.kanten, breite);
  return knoten;
}

describe('Ruhiges Netz (netz-ruhig.ts)', () => {
  it('zeigt wenige Nachbarn: höchstens drei Antworten vorn, dann Ähnliches', () => {
    const ring = ruhigeLage(mitte, voll, 1440).knoten.filter((k) => k.tiefe === 1).map((k) => k.id);
    expect(ring).toEqual(['b1', 'b2', 'b3', 's1', 's2', 't1']);
    expect(ruhigeLage(mitte, voll, 390).knoten.filter((k) => k.tiefe === 1).length).toBe(5);
  });

  it('zieht die Lage breit und flach und haengt eine einzelne Antwort unter die Mitte', () => {
    const roh = netzLage(mitte, voll.slice(0, 6), 1440, 560);
    const breit = ruhigeLage(mitte, voll, 1440);
    const spanne = (l: typeof roh) => Math.max(...l.knoten.map((k) => k.x)) - Math.min(...l.knoten.map((k) => k.x));
    expect(spanne(breit)).toBeGreaterThan(spanne(roh));
    const eine = ruhigeLage(mitte, [voll[0]], 1440).knoten;
    expect(eine[1].y).toBeGreaterThan(eine[0].y);
  });

  for (const breite of [360, 390, 900, 1440, 2000]) {
    it(`bei ${breite} px: Beschriftung im Bild, ohne andere Texte oder Knoten zu verdecken`, () => {
      const knoten = beschriftet(breite);
      const mitText = knoten.filter((k) => k.zeilen.length);
      expect(mitText.map((k) => k.id)).toEqual(breite >= 900 ? ['m', 'b1', 'b2', 'b3', 's1', 's2', 't1'] : ['m']);
      expect(mitText[0].zeilen[0].startsWith('„')).toBeTrue();
      const kaesten = mitText.map((k) => ({ id: k.id, ...kasten(k) }));
      for (const a of kaesten) {
        expect(a.links).withContext(a.id).toBeGreaterThanOrEqual(breite * RUHIG_RAND);
        expect(a.rechts).withContext(a.id).toBeLessThanOrEqual(breite * (1 - RUHIG_RAND));
        expect(a.oben).withContext(a.id).toBeGreaterThanOrEqual(0);
        expect(a.unten).withContext(a.id).toBeLessThanOrEqual(ruhigeHoehe(breite));
        for (const b of kaesten.filter((x) => x !== a)) {
          const ueber = a.links < b.rechts && a.rechts > b.links && a.oben < b.unten && a.unten > b.oben;
          expect(ueber).withContext(`${a.id}/${b.id}`).toBeFalse();
        }
        for (const k of knoten.filter((x) => x.tiefe < 2 && x.id !== a.id)) {
          const drauf = k.x + k.r > a.links && k.x - k.r < a.rechts && k.y + k.r > a.oben && k.y - k.r < a.unten;
          expect(drauf).withContext(`${a.id} auf ${k.id}`).toBeFalse();
        }
      }
    });
  }

  it('misst, wie viel einer Strecke im Kasten liegt', () => {
    const f = { links: 0, rechts: 10, oben: 0, unten: 10 };
    expect(laengeIm({ x: -5, y: 5 }, { x: 15, y: 5 }, f)).toBeCloseTo(10);
    expect(laengeIm({ x: -5, y: 20 }, { x: 15, y: 20 }, f)).toBe(0);
  });
});
