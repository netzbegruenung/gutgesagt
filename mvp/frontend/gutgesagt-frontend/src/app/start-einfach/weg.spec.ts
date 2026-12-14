import { WegDaten, ringStation, wegStand, zielWaehlen } from './weg';
import { WEG_AUSGEBLENDET_SCHLUESSEL, wegAusblendenMerken, wegAusgeblendet } from './weg-merker';

const NICHTS: WegDaten = { kopiert: false, geuebt: false, beigetragen: false, ausgeblendet: false };

describe('Weg-Zeile: Stand und Ziel (start-einfach/weg.ts)', () => {
  it('beginnt mit Vorsprung (Finden geschafft), nächste offene Station Kopieren', () => {
    const w = wegStand(NICHTS);
    expect(w.geschafft).toBe(1);
    expect(w.naechste).toBe('kopieren');
    expect(w.sichtbar).toBeTrue();
  });

  it('die erste offene Station ist die nächste, auch ohne feste Reihenfolge beim Tun', () => {
    const w = wegStand({ ...NICHTS, geuebt: true });
    expect(w.geschafft).toBe(2);
    expect(w.naechste).toBe('kopieren');
  });

  it('fertig: keine nächste Station, keine Zeile', () => {
    const w = wegStand({ kopiert: true, geuebt: true, beigetragen: true, ausgeblendet: false });
    expect(w.geschafft).toBe(4);
    expect(w.naechste).toBeNull();
    expect(w.sichtbar).toBeFalse();
  });

  it('endet mit „×“ auch ohne Fortschritt', () => {
    expect(wegStand({ ...NICHTS, kopiert: true }).sichtbar).toBeTrue();
    expect(wegStand({ ...NICHTS, kopiert: true, ausgeblendet: true }).sichtbar).toBeFalse();
  });

  it('Ziel: Kopieren geht über die Suche, Üben über die Karte Üben, dann Beitragen', () => {
    const ziel = (d: Partial<WegDaten>, uebenDa = true) =>
      zielWaehlen({ deins: false, weg: wegStand({ ...NICHTS, ...d }), uebenDa, neues: false });
    expect(ziel({})).toBe('suche');
    expect(ziel({ kopiert: true })).toBe('ueben');
    expect(ziel({ kopiert: true, geuebt: true })).toBe('beitragen');
    // Ohne Häppchen dieser Woche gilt die Station danach
    expect(ziel({ kopiert: true }, false)).toBe('beitragen');
  });

  it('Ziel: Eigenes geht vor, nach dem Weg „Seit deinem letzten Besuch“, sonst die Suche', () => {
    const fertig = wegStand({ kopiert: true, geuebt: true, beigetragen: true, ausgeblendet: false });
    expect(zielWaehlen({ deins: true, weg: wegStand(NICHTS), uebenDa: true, neues: true })).toBe('deins');
    expect(zielWaehlen({ deins: false, weg: fertig, uebenDa: true, neues: true })).toBe('neues');
    expect(zielWaehlen({ deins: false, weg: fertig, uebenDa: true, neues: false })).toBe('suche');
  });

  it('nach dem „×“ ohne eigenen Beitrag keine Karte Beitragen', () => {
    const alt = wegStand({ ...NICHTS, kopiert: true, ausgeblendet: true });
    expect(zielWaehlen({ deins: false, weg: alt, uebenDa: true, neues: false })).toBe('suche');
  });
});

describe('Weg-Zeile: Ring an der Station des Ziels (start-einfach/weg.ts)', () => {
  const ring = (d: Partial<WegDaten>, uebenDa = true, deins = false) => {
    const weg = wegStand({ ...NICHTS, ...d });
    return ringStation(zielWaehlen({ deins, weg, uebenDa, neues: false }), weg);
  };

  it('Ring an der Station, deren Knopf das Ziel ist', () => {
    expect(ring({})).toBe('kopieren');
    expect(ring({ kopiert: true })).toBe('ueben');
    expect(ring({ kopiert: true, geuebt: true })).toBe('beitragen');
  });

  it('ohne Häppchen dieser Woche: Ring an „Beitragen“, nicht an „Üben“ ohne Knopf', () => {
    expect(ring({ kopiert: true }, false)).toBe('beitragen');
  });

  it('ohne Häppchen und mit eigenem Beitrag: Ziel ist die Suche oder Neues, keine Perle mit Ring', () => {
    expect(ring({ kopiert: true, beigetragen: true }, false)).toBeNull();
    const weg = wegStand({ ...NICHTS, kopiert: true, beigetragen: true });
    const ziel = zielWaehlen({ deins: false, weg, uebenDa: false, neues: true });
    expect(ziel).toBe('neues');
    expect(ringStation(ziel, weg)).toBeNull();
  });

  it('bei „Deins“ keine Perle mit Ring', () => {
    expect(ring({}, true, true)).toBeNull();
  });
});

describe('Weg-Zeile: Ausblende-Vermerk (start-einfach/weg-merker.ts)', () => {
  afterEach(() => localStorage.removeItem(WEG_AUSGEBLENDET_SCHLUESSEL));

  it('ohne Klick kein Eintrag, nach dem Klick nur „1“ unter dem festen Schlüssel', () => {
    expect(wegAusgeblendet()).toBeFalse();
    expect(localStorage.getItem(WEG_AUSGEBLENDET_SCHLUESSEL)).toBeNull();
    wegAusblendenMerken();
    expect(localStorage.getItem(WEG_AUSGEBLENDET_SCHLUESSEL)).toBe('1');
    expect(wegAusgeblendet()).toBeTrue();
  });
});
