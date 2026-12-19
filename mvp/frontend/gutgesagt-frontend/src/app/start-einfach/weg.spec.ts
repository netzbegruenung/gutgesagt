import { zielWaehlen } from './weg';
import { WEG_AUSGEBLENDET_SCHLUESSEL, alterWegVermerkEntfernen } from './weg-merker';

const LEER = { aktion: false, deins: false, heute: false, uebenDa: false, fundstueckDa: false, neues: false } as const;

describe('Ziel der einfachen Startseite folgt der Richtung (start-einfach/weg.ts)', () => {
  it('Finden: mit Konto die Aussage des Tages, sonst die Suche', () => {
    expect(zielWaehlen({ ...LEER, richtung: 'finden', heute: true })).toBe('heute');
    expect(zielWaehlen({ ...LEER, richtung: 'finden' })).toBe('suche');
  });

  it('Üben: das Häppchen, solange es eins gibt; sonst die Suche', () => {
    expect(zielWaehlen({ ...LEER, richtung: 'ueben', uebenDa: true, heute: true })).toBe('ueben');
    expect(zielWaehlen({ ...LEER, richtung: 'ueben', heute: true })).toBe('suche');
  });

  it('Mitschreiben: das nächste Fundstück; ohne eins nie eine leere Karte', () => {
    expect(zielWaehlen({ ...LEER, richtung: 'mitschreiben', fundstueckDa: true })).toBe('fundstueck');
    expect(zielWaehlen({ ...LEER, richtung: 'mitschreiben' })).toBe('suche');
    expect(zielWaehlen({ ...LEER, richtung: 'mitschreiben', neues: true })).toBe('neues');
  });

  it('am Aktionstag geht die Aussage des Tages allem vor, danach „Deins“', () => {
    const alles = { aktion: true, deins: true, heute: true, uebenDa: true, fundstueckDa: true, neues: true };
    expect(zielWaehlen({ ...alles, richtung: 'mitschreiben' })).toBe('aktion');
    expect(zielWaehlen({ ...alles, aktion: false, richtung: 'ueben' })).toBe('deins');
  });

  it('das Ziel einer anderen Richtung zählt nicht', () => {
    expect(zielWaehlen({ ...LEER, richtung: 'finden', uebenDa: true, fundstueckDa: true })).toBe('suche');
    expect(zielWaehlen({ ...LEER, richtung: 'ueben', fundstueckDa: true })).toBe('suche');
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
