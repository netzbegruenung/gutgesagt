import { OVAL_HOECHSTENS, OVAL_KERN, ovalFuer } from './netz-oval';

describe('Oval des weichen Rands (Rechnung)', () => {
  const B = 360;
  const H = 560;
  const r = (p: { x: number; y: number }, o: { x: number; y: number }) =>
    Math.hypot((p.x - B / 2) / ((B / 2) * o.x), (p.y - H / 2) / ((H / 2) * o.y));

  it('bleibt rund, solange alles im Kern liegt', () => {
    expect(ovalFuer([{ x: B / 2, y: H / 2 }, { x: B / 2 + 50, y: H / 2 - 80 }], B, H)).toEqual({ x: 1, y: 1 });
    expect(ovalFuer([], B, H)).toEqual({ x: 1, y: 1 });
  });

  it('waechst nur dort, wo es eng wird, und haelt alles im deckenden Kern', () => {
    const seitlich = [{ x: 10, y: H / 2 }, { x: B - 10, y: H / 2 + 20 }];
    const o = ovalFuer(seitlich, B, H);
    expect(o.x).toBeGreaterThan(1);
    expect(o.y).toBe(1);
    for (const p of seitlich) {
      expect(r(p, o)).toBeLessThanOrEqual(OVAL_KERN + 1e-9);
    }
    const ecke = [{ x: 20, y: 30 }];
    const e = ovalFuer(ecke, B, H);
    expect(r(ecke[0], e)).toBeLessThanOrEqual(OVAL_KERN + 1e-9);
    expect(e.x).toBeLessThanOrEqual(OVAL_HOECHSTENS);
    expect(e.y).toBeLessThanOrEqual(OVAL_HOECHSTENS);
  });
});
