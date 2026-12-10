import { BEET_MAX, STERNE_MAX, anteil, blueten, flugAnsage, flugAus, levelAus, setzlingLabel, sternAnzahl } from './punkteflug';

describe('Punkteflug: Rechnung für den Setzling (#564)', () => {
  const antwort = (dazu: number, vorher: number, level: number, punkte = 5, spanne = 50) => ({
    punkte_dazu: dazu,
    level_vorher: vorher,
    level,
    level_punkte: punkte,
    level_spanne: spanne,
  });

  it('liest das Level aus /users/me/punkte; ohne Schalter (null) keines', () => {
    expect(levelAus({ level: 2, level_punkte: 8, level_spanne: 30 })).toEqual({ level: 2, punkte: 8, spanne: 30 });
    expect(levelAus({ level: null, level_punkte: null, level_spanne: null })).toBeNull();
    expect(levelAus({})).toBeNull();
    expect(levelAus({ level: 1, level_punkte: 0, level_spanne: 0 })).toBeNull();
  });

  it('Anteil von 0 bis 1', () => {
    expect(anteil({ level: 1, punkte: 15, spanne: 30 })).toBe(0.5);
    expect(anteil({ level: 1, punkte: 40, spanne: 30 })).toBe(1);
    expect(anteil(null)).toBe(0);
  });

  it('je fünf Punkte ein Sternchen, mindestens eins, höchstens fünf', () => {
    expect(sternAnzahl(1)).toBe(1);
    expect(sternAnzahl(15)).toBe(3);
    expect(sternAnzahl(100)).toBe(STERNE_MAX);
  });

  it('Blüten im Beet: eine je Level über 1, gedeckelt', () => {
    expect(blueten(1)).toBe(0);
    expect(blueten(3)).toBe(2);
    expect(blueten(40)).toBe(BEET_MAX);
  });

  it('Zahlen stehen im zugänglichen Namen', () => {
    expect(setzlingLabel({ level: 2, punkte: 8, spanne: 30 })).toContain('Level 2: 8 von 30 Punkten');
  });

  it('Level-up aus vorher und nachher der Antwort, ohne Speicher', () => {
    const flug = flugAus(antwort(15, 1, 2), { level: 1, punkte: 25, spanne: 30 }, 7);
    expect(flug).toEqual({
      id: 7,
      dazu: 15,
      vorher: { level: 1, punkte: 25, spanne: 30 },
      nachher: { level: 2, punkte: 5, spanne: 50 },
      levelUp: true,
    });
    expect(flugAnsage(flug!)).toBe('Plus 15 Punkte. Level 2 erreicht, dein Setzling blüht.');
  });

  it('ohne neue Punkte und ohne Level-up kein Flug; gesunkenes Level feiert nichts', () => {
    expect(flugAus(antwort(0, 2, 2), null, 1)).toBeNull();
    expect(flugAus(antwort(0, 3, 2), null, 1)).toBeNull();
    expect(flugAus(null, null, 1)).toBeNull();
  });

  it('Ansage ohne Level-up nennt den Stand', () => {
    const flug = flugAus(antwort(1, 1, 1, 11, 30), null, 1)!;
    expect(flugAnsage(flug)).toBe('Plus 1 Punkt. Level 1: 11 von 30 Punkten.');
  });
});
