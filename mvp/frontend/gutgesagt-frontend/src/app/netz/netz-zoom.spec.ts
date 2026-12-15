import { EINGEPASST, MASSSTAB_MAX, UEBERHANG, eingefasst, zoomen, zoomenAuf } from './netz-zoom';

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

  it('bleibt zwischen eingepasst und dem Hoechstmass', () => {
    expect(zoomen(EINGEPASST, 0.2, { x: 300, y: 250 }, B, H)).toEqual(EINGEPASST);
    expect(zoomen(EINGEPASST, 50, { x: 300, y: 250 }, B, H).k).toBe(MASSSTAB_MAX);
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
