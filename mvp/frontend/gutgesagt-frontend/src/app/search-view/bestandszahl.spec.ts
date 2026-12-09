import { BESTAND_MINDEST_KOMMENTARE, abgerundet, bestandszahl, zuwachsZahl } from './bestandszahl';

describe('Bestandszahl', () => {
  it('rundet nach unten auf runde Stufen, nie nach oben', () => {
    expect(abgerundet(7)).toBe(7);
    expect(abgerundet(19)).toBe(10);
    expect(abgerundet(99)).toBe(90);
    expect(abgerundet(100)).toBe(100);
    expect(abgerundet(149)).toBe(100);
    expect(abgerundet(263)).toBe(250);
    expect(abgerundet(799)).toBe(750);
    expect(abgerundet(1042)).toBe(1000);
    expect(abgerundet(1999)).toBe(1900);
    expect(abgerundet(12345)).toBe(12000);
  });

  it('zuckt nicht bei jedem neuen Beitrag', () => {
    expect(abgerundet(751)).toBe(abgerundet(799));
  });

  it('nie negativ und ohne Nachkommastellen', () => {
    expect(abgerundet(-3)).toBe(0);
    expect(abgerundet(12.9)).toBe(10);
  });

  it('zeigt nichts bei zu wenig Bestand oder fehlender Zählung', () => {
    expect(bestandszahl(BESTAND_MINDEST_KOMMENTARE - 1, 5)).toBeNull();
    expect(bestandszahl(800, 0)).toBeNull();
    expect(bestandszahl(Number.NaN, 5)).toBeNull();
    expect(bestandszahl(BESTAND_MINDEST_KOMMENTARE, 1)).toEqual({ kommentare: 10, aussagen: 1 });
  });

  it('liefert beide Zahlen abgerundet', () => {
    expect(bestandszahl(812, 263)).toEqual({ kommentare: 800, aussagen: 250 });
  });
});

describe('zuwachsZahl (seit den Zwei Türen in der Tür „Spruch kontern“)', () => {
  it('ab 3 neuen die Zahl, gerundet wie der Bestand', () => {
    expect(zuwachsZahl({ neu_7_tage: 12, zuletzt_ergaenzt: null })).toBe(10);
    expect(zuwachsZahl({ neu_7_tage: 3, zuletzt_ergaenzt: null })).toBe(3);
    expect(zuwachsZahl({ neu_7_tage: 1234, zuletzt_ergaenzt: null })).toBe(1200);
  });

  it('nie mehr neu als Bestand, auch nach einem Neustart mit Startbestand', () => {
    expect(zuwachsZahl({ neu_7_tage: 98, zuletzt_ergaenzt: null }, 98)).toBe(90);
    expect(zuwachsZahl({ neu_7_tage: 199, zuletzt_ergaenzt: null }, 250)).toBe(150);
    for (const [neu, bestand] of [[3, 10], [9, 12], [55, 70], [790, 999], [4000, 5001]]) {
      expect(zuwachsZahl({ neu_7_tage: neu, zuletzt_ergaenzt: null }, bestand)!).toBeLessThanOrEqual(abgerundet(bestand));
    }
  });

  it('nie „0 neu“: unter 3 neuen oder ohne Angabe nichts', () => {
    expect(zuwachsZahl({ neu_7_tage: 2, zuletzt_ergaenzt: '2026-11-26' })).toBeNull();
    expect(zuwachsZahl({ neu_7_tage: 0, zuletzt_ergaenzt: null })).toBeNull();
    expect(zuwachsZahl({ neu_7_tage: null, zuletzt_ergaenzt: '2026-11-25' })).toBeNull();
    expect(zuwachsZahl(null)).toBeNull();
    expect(zuwachsZahl(undefined)).toBeNull();
  });
});
