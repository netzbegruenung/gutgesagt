import { ABEND_MS, Bild, Lage, MORGEN_MS, abend, morgen } from './sonnenlauf-bild';

describe('Zeitplan des Wechsels hell/dunkel', () => {
  const lage: Lage = {
    breite: 360,
    hoehe: 780,
    sonne: { x: 300, y: 28 },
    mond: { x: 334, y: 28 },
    horizont: 290,
    oben: 57,
  };
  const reihe = (plan: (l: Lage, ms: number) => Bild, dauer: number): Bild[] =>
    Array.from({ length: dauer / 10 + 1 }, (_, i) => plan(lage, i * 10));

  it('beginnt am Umschalter und endet abends mit geschlossener Nacht und leuchtenden Röhren', () => {
    expect(abend(lage, 0).sonne.x).toBeCloseTo(lage.sonne.x);
    expect(abend(lage, 0).ring.r).toBeGreaterThan(lage.breite);
    const ende = abend(lage, ABEND_MS);
    expect(ende.ring.r).toBeLessThan(0);
    expect(ende.sonne.deckung).toBe(0);
    expect(ende.zeichen).toEqual({ sonne: 1, mond: 1 });
    expect(ende.neon).toEqual({ blase: 1, segment: 1, oben: 1, unten: 1, ring: 1, anmelden: 1 });
  });

  it('endet morgens mit dem Tag über dem ganzen Fenster und der Sonne wieder im Umschalter', () => {
    const ende = morgen(lage, MORGEN_MS);
    expect(ende.ring.r).toBeGreaterThan(lage.breite);
    expect(ende.sonne.x).toBeCloseTo(lage.sonne.x);
    expect(ende.strahlen).toEqual({ tag: 1, abendrot: 0, mond: 0, sterne: 0 });
  });

  it('schaltet das Segment der Röhre dreimal ein und lässt es dann an, der Rest geht nur einmal an', () => {
    const bilder = reihe(abend, ABEND_MS);
    const einschalter = (werte: number[]): number[] =>
      werte.map((w) => w >= 0.5).flatMap((an, i, alle) => (i > 0 && an && !alle[i - 1] ? [i * 10] : []));
    expect(einschalter(bilder.map((b) => b.neon.segment))).toEqual([3810, 4030, 4340]);
    for (const [ms, an] of [[3820, 1], [3920, 0], [4040, 1], [4130, 0], [4350, 1], [ABEND_MS, 1]]) {
      expect(abend(lage, ms).neon.segment).withContext(`${ms} ms`).toBeCloseTo(an);
    }
    for (const art of ['blase', 'oben', 'unten', 'ring', 'anmelden'] as const) {
      expect(einschalter(bilder.map((b) => b.neon[art])).length).withContext(art).toBe(1);
    }
  });

  it('lässt den Ring am Seitensymbol bis 3450 ms aus', () => {
    expect(abend(lage, 3440).neon.ring).toBe(0);
    expect(abend(lage, 3600).neon.ring).toBe(1);
  });
});
