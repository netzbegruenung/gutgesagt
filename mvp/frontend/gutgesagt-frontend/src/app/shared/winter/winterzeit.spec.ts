import { istWinterzeit } from './winterzeit';

describe('istWinterzeit', () => {
  /** Ortszeit, Monat ab 1. */
  const am = (jahr: number, monat: number, tag: number, stunde = 12, minute = 0) =>
    new Date(jahr, monat - 1, tag, stunde, minute);

  it('beginnt am 24.12. um 0 Uhr', () => {
    expect(istWinterzeit(am(2026, 12, 23, 23, 59))).toBeFalse();
    expect(istWinterzeit(am(2026, 12, 24, 0, 0))).toBeTrue();
  });

  it('endet mit dem 1.1.', () => {
    expect(istWinterzeit(am(2027, 1, 1, 23, 59))).toBeTrue();
    expect(istWinterzeit(am(2027, 1, 2, 0, 0))).toBeFalse();
  });

  it('läuft über den Jahreswechsel', () => {
    expect(istWinterzeit(am(2026, 12, 31, 23, 59))).toBeTrue();
    expect(istWinterzeit(am(2027, 1, 1, 0, 0))).toBeTrue();
  });

  it('gilt jedes Jahr', () => {
    expect(istWinterzeit(am(2030, 12, 26))).toBeTrue();
  });

  it('gilt außerhalb nicht', () => {
    for (const [monat, tag] of [[1, 24], [6, 15], [11, 30], [12, 1]]) {
      expect(istWinterzeit(am(2027, monat, tag))).withContext(`${tag}.${monat}.`).toBeFalse();
    }
  });
});
