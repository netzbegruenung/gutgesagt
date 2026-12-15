import { WegDaten, ringStation, wegStand, zielWaehlen } from './weg';
import { WEG_AUSGEBLENDET_SCHLUESSEL, wegAusblendenMerken, wegAusgeblendet } from './weg-merker';

const NICHTS: WegDaten = { gefunden: false, kopiert: false, geuebt: false, beigetragen: false, ausgeblendet: false };

describe('Weg-Zeile: Stand und Ziel (start-einfach/weg.ts)', () => {
  it('beginnt ganz offen, nächste Station Finden', () => {
    const w = wegStand(NICHTS);
    expect(w.geschafft).toBe(0);
    expect(w.naechste).toBe('finden');
    expect(w.sichtbar).toBeTrue();
  });

  it('nach der ersten Suche ist Finden geschafft, ebenso mit jeder späteren Station', () => {
    expect(wegStand({ ...NICHTS, gefunden: true }).fertig).toEqual([true, false, false, false]);
    expect(wegStand({ ...NICHTS, gefunden: true }).naechste).toBe('kopieren');
    for (const spaeter of ['kopiert', 'geuebt', 'beigetragen'] as const) {
      expect(wegStand({ ...NICHTS, [spaeter]: true }).fertig[0]).withContext(spaeter).toBeTrue();
    }
  });

  it('die erste offene Station ist die nächste, auch ohne feste Reihenfolge beim Tun', () => {
    const w = wegStand({ ...NICHTS, geuebt: true });
    expect(w.geschafft).toBe(2);
    expect(w.naechste).toBe('kopieren');
  });

  it('fertig: keine nächste Station, keine Zeile', () => {
    const w = wegStand({ ...NICHTS, kopiert: true, geuebt: true, beigetragen: true, ausgeblendet: false });
    expect(w.geschafft).toBe(4);
    expect(w.naechste).toBeNull();
    expect(w.sichtbar).toBeFalse();
  });

  it('endet mit „×“ auch ohne Fortschritt', () => {
    expect(wegStand({ ...NICHTS, kopiert: true }).sichtbar).toBeTrue();
    expect(wegStand({ ...NICHTS, kopiert: true, ausgeblendet: true }).sichtbar).toBeFalse();
  });

  it('Ziel: Finden und Kopieren gehen über die Suche, Üben über die Karte Üben, dann Beitragen', () => {
    const ziel = (d: Partial<WegDaten>, uebenDa = true) =>
      zielWaehlen({ aktion: false, geuebtJetzt: false, deins: false, weg: wegStand({ ...NICHTS, ...d }), uebenDa, neues: false });
    expect(ziel({})).toBe('suche');
    expect(ziel({ gefunden: true })).toBe('suche');
    expect(ziel({ kopiert: true })).toBe('ueben');
    expect(ziel({ kopiert: true, geuebt: true })).toBe('beitragen');
    // Ohne Häppchen dieser Woche gilt die Station danach
    expect(ziel({ kopiert: true }, false)).toBe('beitragen');
  });

  it('Ziel: Eigenes geht vor, nach dem Weg „Seit deinem letzten Besuch“, sonst die Suche', () => {
    const fertig = wegStand({ ...NICHTS, kopiert: true, geuebt: true, beigetragen: true, ausgeblendet: false });
    expect(zielWaehlen({ aktion: false, geuebtJetzt: false, deins: true, weg: wegStand(NICHTS), uebenDa: true, neues: true })).toBe('deins');
    expect(zielWaehlen({ aktion: false, geuebtJetzt: false, deins: false, weg: fertig, uebenDa: true, neues: true })).toBe('neues');
    expect(zielWaehlen({ aktion: false, geuebtJetzt: false, deins: false, weg: fertig, uebenDa: true, neues: false })).toBe('suche');
  });

  it('nach dem „×“ ohne eigenen Beitrag keine Karte Beitragen', () => {
    const alt = wegStand({ ...NICHTS, kopiert: true, ausgeblendet: true });
    expect(zielWaehlen({ aktion: false, geuebtJetzt: false, deins: false, weg: alt, uebenDa: true, neues: false })).toBe('suche');
  });
});

describe('Weg-Zeile: Ring an der Station des Ziels (start-einfach/weg.ts)', () => {
  const ring = (d: Partial<WegDaten>, uebenDa = true, deins = false) => {
    const weg = wegStand({ ...NICHTS, ...d });
    return ringStation(zielWaehlen({ aktion: false, geuebtJetzt: false, deins, weg, uebenDa, neues: false }), weg);
  };

  it('Ring an der Station, deren Knopf das Ziel ist', () => {
    expect(ring({})).toBe('finden');
    expect(ring({ gefunden: true })).toBe('kopieren');
    expect(ring({ kopiert: true })).toBe('ueben');
    expect(ring({ kopiert: true, geuebt: true })).toBe('beitragen');
  });

  it('ohne Häppchen dieser Woche: Ring an „Beitragen“, nicht an „Üben“ ohne Knopf', () => {
    expect(ring({ kopiert: true }, false)).toBe('beitragen');
  });

  it('ohne Häppchen und mit eigenem Beitrag: Ziel ist die Suche oder Neues, keine Perle mit Ring', () => {
    expect(ring({ kopiert: true, beigetragen: true }, false)).toBeNull();
    const weg = wegStand({ ...NICHTS, kopiert: true, beigetragen: true });
    const ziel = zielWaehlen({ aktion: false, geuebtJetzt: false, deins: false, weg, uebenDa: false, neues: true });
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

  it('am Aktionstag geht die Aussage des Tages allem vor, ohne Ring an einer Station', () => {
    const weg = wegStand(NICHTS);
    expect(zielWaehlen({ aktion: true, deins: true, weg, uebenDa: true, geuebtJetzt: true, neues: true })).toBe('aktion');
    expect(ringStation('aktion', weg)).toBeNull();
  });

  it('gerade geübt: Suche statt „Beitragen“; ein offenes Kopieren und „Deins“ bleiben, wie sie sind', () => {
    const weg = wegStand({ ...NICHTS, kopiert: true, geuebt: true });
    const e = { aktion: false, deins: false, weg, uebenDa: true, neues: true };
    expect(zielWaehlen({ ...e, geuebtJetzt: true })).toBe('suche');
    expect(zielWaehlen({ ...e, geuebtJetzt: false })).toBe('beitragen');
    expect(zielWaehlen({ ...e, deins: true, geuebtJetzt: true })).toBe('deins');
    expect(zielWaehlen({ ...e, weg: wegStand({ ...NICHTS, geuebt: true }), geuebtJetzt: true })).toBe('suche');
  });
});
