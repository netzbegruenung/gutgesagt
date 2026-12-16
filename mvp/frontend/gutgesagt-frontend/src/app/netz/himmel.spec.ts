import { STUFEN, LUFT, freieBilder, himmel } from './himmel';

describe('Sternenhimmel hinter dem Netz', () => {
  const groessen: [number, number][] = [
    [320, 480],
    [390, 480],
    [768, 500],
    [1280, 500],
    [2000, 500],
  ];

  it('ist fest je Groesse: gleiche Sterne bei jedem Bild', () => {
    expect(himmel(1280, 500)).toEqual(himmel(1280, 500));
    expect(himmel(1280, 500)).not.toEqual(himmel(1000, 500));
  });

  it('zeigt in jeder Breite und Stufe Sternbilder aus drei bis sechs Sternen, ganz auf der Buehne', () => {
    for (const stufe of Object.values(STUFEN)) {
      for (const [breite, hoehe] of groessen) {
        const bilder = himmel(breite, hoehe, stufe).bilder.filter((b) => b.linien);
        expect(bilder.length).withContext(`${breite}`).toBeGreaterThan(0);
        for (const b of bilder) {
          expect(b.sterne.length).toBeGreaterThanOrEqual(3);
          expect(b.sterne.length).toBeLessThanOrEqual(6);
          for (const s of b.sterne) {
            expect(s.x > 0 && s.x < breite && s.y > 0 && s.y < hoehe).withContext(`${breite}`).toBeTrue();
          }
        }
      }
    }
  });

  it('zeichnet Zierlinien deutlich blasser als Verbindungen im aeusseren Ring (0,4)', () => {
    for (const stufe of Object.values(STUFEN)) {
      expect(stufe.linie).toBeLessThanOrEqual(0.3);
    }
  });

  it('laesst breit die Mitte frei, dort steht das Netz', () => {
    for (const b of himmel(2000, 500).bilder.filter((x) => x.linien)) {
      for (const s of b.sterne) {
        expect(Math.abs(s.x - 1000)).toBeGreaterThan(150);
      }
    }
  });

  it('gibt jedem Sternbild eine eigene Nummer', () => {
    const ids = himmel(2000, 500).bilder.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('nimmt Sternbilder heraus, denen eine Verbindung oder Beschriftung nahe kommt', () => {
    const { bilder } = himmel(2000, 500);
    expect(freieBilder(bilder, { strecken: [], flaechen: [] }).size).toBe(bilder.length);
    const b = bilder[0];
    const [p, q] = b.paare[0].map((i) => b.sterne[i]);
    // Quer ueber eine Linie, fern von jedem Stern: Auch die Linie zaehlt, nicht nur die Sterne
    const mitte = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    expect(freieBilder(bilder, { strecken: [[mitte, mitte]], flaechen: [] }).has(b.id)).toBeFalse();
    const neben = Math.max(...b.sterne.map((s) => s.x));
    const feld = (luft: number) => ({ links: neben + luft, rechts: neben + luft + 5, oben: 0, unten: 500 });
    expect(freieBilder(bilder, { strecken: [], flaechen: [feld(LUFT.flaeche - 2)] }).has(b.id)).toBeFalse();
    expect(freieBilder(bilder, { strecken: [], flaechen: [feld(LUFT.flaeche + 2)] }).has(b.id)).toBeTrue();
  });
});
