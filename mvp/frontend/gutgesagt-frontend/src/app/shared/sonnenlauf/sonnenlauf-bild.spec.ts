import { ABEND_MS, Bild, Lage, MORGEN_MS, abend, morgen, nurBewegt } from './sonnenlauf-bild';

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
    expect(ende.neon).toEqual({ blase: 1, oben: 1, unten: 1, ring: 1, anmelden: 1 });
    // Nichts ist am Ende noch unterwegs: Tagschein, Glut und der ziehende Mond sind weg
    expect(ende.strahlen).toEqual({ tag: 0, abendrot: 0, mond: 1, sterne: 1 });
    expect(ende.glut.deckung).toBe(0);
    expect(ende.mond.deckung).toBe(0);
  });

  it('endet morgens mit dem Tag über dem ganzen Fenster und der Sonne wieder im Umschalter', () => {
    const ende = morgen(lage, MORGEN_MS);
    expect(ende.ring.r).toBeGreaterThan(lage.breite);
    expect(ende.sonne.x).toBeCloseTo(lage.sonne.x);
    expect(ende.strahlen).toEqual({ tag: 1, abendrot: 0, mond: 0, sterne: 0 });
  });

  it('lässt jede Röhre genau einmal angehen und danach an: nichts flackert', () => {
    const bilder = reihe(abend, ABEND_MS);
    for (const art of ['blase', 'oben', 'unten', 'ring', 'anmelden'] as const) {
      const werte = bilder.map((b) => b.neon[art]);
      expect(werte.every((w, i) => i === 0 || w >= werte[i - 1])).withContext(art).toBe(true);
      expect(werte[0]).withContext(art).toBe(0);
    }
  });

  it('endet abends kurz nach der letzten Röhre, ohne Leerlauf', () => {
    const bilder = reihe(abend, ABEND_MS);
    const ruhe = bilder.findIndex((b) => JSON.stringify(b) === JSON.stringify(bilder[bilder.length - 1])) * 10;
    expect(ABEND_MS - ruhe).toBeLessThanOrEqual(250);
  });

  it('lässt den Ring am Seitensymbol bis 3450 ms aus', () => {
    expect(abend(lage, 3440).neon.ring).toBe(0);
    expect(abend(lage, 3600).neon.ring).toBe(1);
  });
});

describe('nurBewegt', () => {
  const stand = (...werte: number[]): Keyframe[] => werte.map((v) => ({ opacity: String(v) }));

  it('kürzt auf die Zeit der Änderung und behält die Gesamtlänge', () => {
    const { bilder, zeit } = nurBewegt(stand(0, 0, 0, 0.5, 1, 1), 1000);
    expect(bilder).toEqual([
      { opacity: '0', offset: 0 },
      { opacity: '0.5', offset: 0.5 },
      { opacity: '1', offset: 1 },
    ]);
    expect(zeit).toEqual({ delay: 400, duration: 400, endDelay: 200 });
  });

  it('lässt eine durchgehende Bewegung, wie sie ist', () => {
    const { bilder, zeit } = nurBewegt(stand(0, 0.5, 1), 1000);
    expect(bilder.length).toBe(3);
    expect(zeit).toEqual({ delay: 0, duration: 1000, endDelay: 0 });
  });

  it('behält einen Ausschlag, der zum Anfangsstand zurückkehrt (hin und zurück)', () => {
    const { bilder, zeit } = nurBewegt(stand(0, 0, 1, 0, 0), 1000);
    expect(bilder).toEqual([
      { opacity: '0', offset: 0 },
      { opacity: '1', offset: 0.5 },
      { opacity: '0', offset: 1 },
    ]);
    expect(zeit).toEqual({ delay: 250, duration: 500, endDelay: 250 });
  });

  it('kürzt keinen Stillstand in der Mitte', () => {
    const { bilder, zeit } = nurBewegt(stand(0, 1, 1, 1, 0), 1000);
    expect(bilder.length).toBe(5);
    expect(zeit).toEqual({ delay: 0, duration: 1000, endDelay: 0 });
  });

  it('eine einzige bewegte Stufe läuft genau in ihrer Zeit', () => {
    const { bilder, zeit } = nurBewegt(stand(0, 0, 1, 1), 900);
    expect(bilder).toEqual([
      { opacity: '0', offset: 0 },
      { opacity: '1', offset: 1 },
    ]);
    expect(zeit).toEqual({ delay: 300, duration: 300, endDelay: 300 });
  });

  it('Bewegung nur am Anfang wartet danach, nur am Ende davor', () => {
    expect(nurBewegt(stand(0, 1, 1, 1), 900).zeit).toEqual({ delay: 0, duration: 300, endDelay: 600 });
    expect(nurBewegt(stand(0, 0, 0, 1), 900).zeit).toEqual({ delay: 600, duration: 300, endDelay: 0 });
  });

  it('hält bei Stillstand nur den Stand', () => {
    const { bilder, zeit } = nurBewegt(stand(1, 1, 1), 1000);
    expect(bilder).toEqual(stand(1, 1));
    expect(zeit).toEqual({ delay: 0, duration: 0, endDelay: 1000 });
  });
});
