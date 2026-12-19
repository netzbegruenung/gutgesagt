import { STANDARD_THEMEN, THEMEN_IN_DER_REIHE, themenReihe } from './themen-reihe';

const beet = (schluessel: string, antworten: number, motiv: string | null = `themen/${schluessel}.svg`) => ({ schluessel, name: schluessel, motiv, antworten, ohne_antwort: 0 });

describe('Themen-Reihe der Startseite (start-einfach/themen-reihe.ts)', () => {
  it('nimmt die fünf mit den meisten Antworten, bei Gleichstand in der Reihenfolge des Servers', () => {
    const reihe = themenReihe([beet('a', 1), beet('b', 9), beet('c', 9), beet('d', 4), beet('e', 2), beet('f', 7)]);
    expect(reihe.map((t) => t.schluessel)).toEqual(['b', 'c', 'f', 'd', 'e']);
  });

  it('ohne Antworten oder Motiv zählt ein Thema nicht; die feste Liste füllt auf, ohne Doppel', () => {
    const reihe = themenReihe([beet('klima', 3), beet('ohne', 0), beet('kein-motiv', 8, null)]);
    expect(reihe.length).toBe(THEMEN_IN_DER_REIHE);
    expect(reihe.map((t) => t.schluessel)).toEqual(['klima', 'energie-heizen', 'migration', 'soziales', 'verkehr']);
  });

  it('ohne Daten die feste Liste', () => {
    expect(themenReihe(null)).toEqual([...STANDARD_THEMEN]);
    expect(themenReihe([])).toEqual([...STANDARD_THEMEN]);
  });
});
