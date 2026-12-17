import { zielWaehlen } from './weg';
import { WEG_AUSGEBLENDET_SCHLUESSEL, wegAusblendenMerken, wegAusgeblendet } from './weg-merker';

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

describe('Wegweiser: Ausblende-Vermerk (start-einfach/weg-merker.ts)', () => {
  afterEach(() => localStorage.removeItem(WEG_AUSGEBLENDET_SCHLUESSEL));

  it('ohne Klick kein Eintrag, nach dem Klick nur „1“ unter dem festen Schlüssel', () => {
    expect(wegAusgeblendet()).toBeFalse();
    expect(localStorage.getItem(WEG_AUSGEBLENDET_SCHLUESSEL)).toBeNull();
    wegAusblendenMerken();
    expect(localStorage.getItem(WEG_AUSGEBLENDET_SCHLUESSEL)).toBe('1');
    expect(wegAusgeblendet()).toBeTrue();
  });
});
