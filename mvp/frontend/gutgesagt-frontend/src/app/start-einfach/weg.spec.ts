import { zielWaehlen } from './weg';
import { WEG_AUSGEBLENDET_SCHLUESSEL, alterWegVermerkEntfernen } from './weg-merker';

const LEER = { aktion: false, deins: false, heute: false, neues: false } as const;

describe('Ziel der Finden-Startseite (start-einfach/weg.ts)', () => {
  it('mit Konto die Aussage des Tages, sonst die Suche', () => {
    expect(zielWaehlen({ ...LEER, heute: true })).toBe('heute');
    expect(zielWaehlen({ ...LEER })).toBe('suche');
  });

  it('ohne Aussage des Tages „Seit deinem letzten Besuch“, nie eine leere Karte', () => {
    expect(zielWaehlen({ ...LEER, neues: true })).toBe('neues');
  });

  it('am Aktionstag geht die Aussage des Tages allem vor, danach „Deins“', () => {
    const alles = { aktion: true, deins: true, heute: true, neues: true };
    expect(zielWaehlen(alles)).toBe('aktion');
    expect(zielWaehlen({ ...alles, aktion: false })).toBe('deins');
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
