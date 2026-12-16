import { Hof } from './netz';
import { nebel } from './nebel';

describe('Nebel der Themen', () => {
  const hof = (punkte: { x: number; y: number }[], thema = 'themen/energie.svg'): Hof => ({
    thema,
    x: 0,
    y: 0,
    rx: 0,
    ry: 0,
    ton: 1,
    name: 'Energie',
    punkte,
  });
  const zwei = hof([
    { x: 100, y: 100 },
    { x: 300, y: 140 },
  ]);

  it('ist fest je Thema: gleiche Daten, gleiches Bild', () => {
    expect(nebel(zwei, 'nebel')).toEqual(nebel(zwei, 'nebel'));
    expect(nebel(zwei, 'nebel')).not.toEqual(nebel({ ...zwei, thema: 'themen/verkehr.svg' }, 'nebel'));
  });

  it('folgt den Mitgliedern: eine Wolke um jedes und Wolken auf dem Weg dazwischen', () => {
    const n = nebel(zwei, 'nebel', 50);
    expect(n.mitte.length).toBeGreaterThan(2);
    expect(n.aussen.length).toBe(n.mitte.length);
    for (const p of zwei.punkte) {
      expect(n.mitte.some((w) => Math.hypot(w.x - p.x, w.y - p.y) < w.r * 0.5)).toBeTrue();
    }
    // Zwischen den beiden Mitgliedern liegt Nebel, nicht nur um sie herum
    expect(n.mitte.some((w) => Math.abs(w.x - 200) < 40)).toBeTrue();
  });

  it('legt den Kern dorthin, wo die Mitglieder am dichtesten stehen', () => {
    const n = nebel(
      hof([
        { x: 0, y: 0 },
        { x: 40, y: 10 },
        { x: 20, y: 40 },
        { x: 400, y: 0 },
      ]),
      'nebel',
      50,
    );
    expect(Math.hypot(n.kern.x - 20, n.kern.y - 17)).toBeLessThan(10);
  });

  it('zeigt Scheibe und Arme nur als Galaxie', () => {
    expect(nebel(zwei, 'nebel').scheibe).toBeNull();
    expect(nebel(zwei, 'nebel').arme).toBe('');
    const g = nebel(zwei, 'galaxie');
    expect(g.scheibe).not.toBeNull();
    expect(g.arme).toMatch(/^M/);
  });

  it('streut Sternstaub in die Wolken', () => {
    expect(nebel(zwei, 'nebel').staub).toMatch(/^M[\d.-]+,[\d.-]+h\.01/);
  });
});
