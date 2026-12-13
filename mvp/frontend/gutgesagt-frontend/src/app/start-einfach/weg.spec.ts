import { WEG_BESUCHE_MAX, WegDaten, wegStand, zielWaehlen } from './weg';
import { BESUCHE_DECKEL, WEG_SCHLUESSEL, wegVermerkLesen, wegVermerkSchreiben } from './weg-merker';

const NICHTS: WegDaten = { kopiert: false, geuebt: false, beigetragen: false, besuche: 1 };

describe('Weg-Zeile: Stand und Ziel (start-einfach/weg.ts)', () => {
  it('beginnt mit Vorsprung bei 1 von 4, als Nächstes Kopieren', () => {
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
    const w = wegStand({ kopiert: true, geuebt: true, beigetragen: true, besuche: 3 });
    expect(w.geschafft).toBe(4);
    expect(w.naechste).toBeNull();
    expect(w.sichtbar).toBeFalse();
  });

  it(`endet nach ${WEG_BESUCHE_MAX} Besuchen auch ohne Fortschritt (nur Suchende)`, () => {
    expect(wegStand({ ...NICHTS, kopiert: true, besuche: WEG_BESUCHE_MAX }).sichtbar).toBeTrue();
    expect(wegStand({ ...NICHTS, kopiert: true, besuche: WEG_BESUCHE_MAX + 1 }).sichtbar).toBeFalse();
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
    const fertig = wegStand({ kopiert: true, geuebt: true, beigetragen: true, besuche: 3 });
    expect(zielWaehlen({ deins: true, weg: wegStand(NICHTS), uebenDa: true, neues: true })).toBe('deins');
    expect(zielWaehlen({ deins: false, weg: fertig, uebenDa: true, neues: true })).toBe('neues');
    expect(zielWaehlen({ deins: false, weg: fertig, uebenDa: true, neues: false })).toBe('suche');
  });

  it('nach dem Ende der Zeile ohne eigenen Beitrag keine Karte Beitragen', () => {
    const alt = wegStand({ ...NICHTS, kopiert: true, besuche: WEG_BESUCHE_MAX + 1 });
    expect(zielWaehlen({ deins: false, weg: alt, uebenDa: true, neues: false })).toBe('suche');
  });
});

describe('Weg-Zeile: Vermerk im Browser (start-einfach/weg-merker.ts)', () => {
  afterEach(() => localStorage.removeItem(WEG_SCHLUESSEL));

  it('liest leer ohne Eintrag und bei Unlesbarem', () => {
    expect(wegVermerkLesen()).toEqual({ kopiert: false, besuche: 0 });
    localStorage.setItem(WEG_SCHLUESSEL, '{kaputt');
    expect(wegVermerkLesen()).toEqual({ kopiert: false, besuche: 0 });
    localStorage.setItem(WEG_SCHLUESSEL, JSON.stringify({ kopiert: 'ja', besuche: -3, name: 'x' }));
    expect(wegVermerkLesen()).toEqual({ kopiert: false, besuche: 0 });
  });

  it('schreibt nur „kopiert“ und die gedeckelte Zahl der Besuche', () => {
    wegVermerkSchreiben({ kopiert: true, besuche: 500 });
    expect(JSON.parse(localStorage.getItem(WEG_SCHLUESSEL)!)).toEqual({ kopiert: true, besuche: BESUCHE_DECKEL });
    expect(wegVermerkLesen()).toEqual({ kopiert: true, besuche: BESUCHE_DECKEL });
  });
});
