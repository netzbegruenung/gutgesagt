import { EINGEPASST, MASSSTAB_MAX, MASSSTAB_MIN, UEBERHANG, eingefasst, zoomen, zoomenAuf } from './netz-zoom';

describe('Zoom im Netz (Rechnung)', () => {
  const B = 600;
  const H = 500;

  it('haelt den Punkt unter dem Mauszeiger an seiner Stelle', () => {
    const um = { x: 450, y: 120 };
    const neu = zoomen(EINGEPASST, 2, um, B, H);
    // Der Weltpunkt, der vorher unter `um` lag, liegt wieder dort
    expect(450 * neu.k + neu.x).toBeCloseTo(um.x);
    expect(120 * neu.k + neu.y).toBeCloseTo(um.y);
  });

  it('bleibt zwischen dem Mindest- und dem Hoechstmass', () => {
    expect(zoomen(EINGEPASST, 0.01, { x: 300, y: 250 }, B, H).k).toBe(MASSSTAB_MIN);
    expect(zoomen(EINGEPASST, 50, { x: 300, y: 250 }, B, H).k).toBe(MASSSTAB_MAX);
  });

  it('laesst deutlich kleiner als eingepasst zu, das Netz steht dann in der Mitte', () => {
    expect(MASSSTAB_MIN).toBeLessThanOrEqual(0.5);
    // Auch vom Rand aus gezoomt: die Mitte der Welt bleibt in der Mitte der Buehne
    const s = zoomen(EINGEPASST, 0.6, { x: 20, y: 30 }, B, H);
    expect(s.k).toBe(0.6);
    expect((B / 2) * s.k + s.x).toBeCloseTo(B / 2);
    expect((H / 2) * s.k + s.y).toBeCloseTo(H / 2);
    expect(eingefasst({ k: 0.6, x: -400, y: 900 }, B, H)).toEqual(s);
    expect(eingefasst({ k: 1, x: 3, y: -2 }, B, H)).toEqual(EINGEPASST);
  });

  it('geht dem Ueberhang von Ring 2 nach, aber nicht weiter', () => {
    const s = eingefasst({ k: 2, x: 2000, y: -2000 }, B, H);
    expect(s.x).toBe(B * UEBERHANG * 2);
    expect(s.y).toBe(H - (H + H * UEBERHANG) * 2);
    expect(eingefasst({ k: 1, x: 40, y: 40 }, B, H)).toEqual(EINGEPASST);
  });

  it('rueckt einen Knoten beim Hineinzoomen in die Mitte, soweit es geht', () => {
    const s = zoomenAuf(EINGEPASST, 1.5, { x: 300, y: 250 }, B, H);
    expect(300 * s.k + s.x).toBeCloseTo(B / 2);
    expect(250 * s.k + s.y).toBeCloseTo(H / 2);
  });
});
