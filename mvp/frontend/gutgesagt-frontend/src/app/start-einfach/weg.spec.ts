import { zielWaehlen } from './weg';
import { WEG_AUSGEBLENDET_SCHLUESSEL, alterWegVermerkEntfernen } from './weg-merker';

describe('Ziel der Finden-Startseite (start-einfach/weg.ts)', () => {
  it('mit Aussage des Tages diese, sonst die Suche', () => {
    expect(zielWaehlen({ aktion: false, heute: true })).toBe('heute');
    expect(zielWaehlen({ aktion: false, heute: false })).toBe('suche');
  });

  it('am Aktionstag geht die Aussage des Tages allem vor', () => {
    expect(zielWaehlen({ aktion: true, heute: true })).toBe('aktion');
  });
});

describe('Wegweiser: alter Ausblende-Vermerk kommt weg (start-einfach/weg-merker.ts, 19.12.2026)', () => {
  afterEach(() => localStorage.removeItem(WEG_AUSGEBLENDET_SCHLUESSEL));

  it('entfernt den Vermerk des früheren „×“ und lässt andere Einträge stehen', () => {
    localStorage.setItem(WEG_AUSGEBLENDET_SCHLUESSEL, '1');
    localStorage.setItem('gutgesagt-test-bleibt', '1');
    alterWegVermerkEntfernen();
    expect(localStorage.getItem(WEG_AUSGEBLENDET_SCHLUESSEL)).toBeNull();
    expect(localStorage.getItem('gutgesagt-test-bleibt')).toBe('1');
    localStorage.removeItem('gutgesagt-test-bleibt');
  });

  it('scheitert nicht bei gesperrtem oder fehlendem Speicher', () => {
    const gesperrt = { removeItem: () => { throw new DOMException('blockiert', 'SecurityError'); } } as unknown as Storage;
    expect(() => alterWegVermerkEntfernen(gesperrt)).not.toThrow();
    expect(() => alterWegVermerkEntfernen(null)).not.toThrow();
  });
});
