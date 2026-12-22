import { LEERER_STAND, mitSchrittreihe, navEintraege, neuInNav, perlenZustand, naechsterSchritt, schrittVonUrl, standLesen, wechselSatz } from './richtung';

describe('Richtung (wegweiser/richtung.ts)', () => {
  it('drei Zustände: gewählt, schon einmal gewählt, noch nie', () => {
    const an = new Set(['finden', 'mitschreiben'] as const);
    expect(perlenZustand('mitschreiben', 'mitschreiben', an)).toBe('jetzt');
    expect(perlenZustand('finden', 'mitschreiben', an)).toBe('an');
    expect(perlenZustand('ueben', 'mitschreiben', an)).toBe('offen');
  });

  it('die Navigation folgt den Richtungen; was einmal an ist, bleibt', () => {
    expect([...navEintraege(new Set(['finden']))]).toEqual(['suchen']);
    expect([...navEintraege(new Set(['finden', 'mitschreiben']))]).toEqual(['suchen', 'fangkorb', 'meine', 'beitragen']);
    expect([...navEintraege(new Set(['ueben']))]).toEqual(['fortschritt']);
  });

  it('neu ist nur, was vorher nicht zu sehen war', () => {
    expect(neuInNav(new Set(['finden']), 'mitschreiben')).toEqual(['fangkorb', 'meine', 'beitragen']);
    expect(neuInNav(new Set(['finden', 'mitschreiben']), 'mitschreiben')).toEqual([]);
    expect(neuInNav(new Set(['finden']), 'finden')).toEqual([]);
  });

  it('der Satz für role="status" nennt, was dazugekommen ist', () => {
    expect(wechselSatz('mitschreiben', ['fangkorb', 'meine', 'beitragen'])).toBe('Mitschreiben: Fundstücke, Meine und Beitragen sind dazugekommen.');
    expect(wechselSatz('ueben', ['fortschritt'])).toBe('Üben: Fortschritt ist dazugekommen.');
    expect(wechselSatz('finden', [])).toBe('Finden gewählt.');
  });

  it('liest den gemerkten Stand vorsichtig: Unbekanntes fällt weg, kaputt heißt Finden', () => {
    expect(standLesen(null)).toEqual(LEERER_STAND);
    expect(standLesen('{kaputt')).toEqual(LEERER_STAND);
    expect(standLesen(JSON.stringify({ jetzt: 'modus', an: ['x'], gezeigt: 'nein' }))).toEqual(LEERER_STAND);
    expect(standLesen(JSON.stringify({ jetzt: 'ueben', an: ['mitschreiben'], gezeigt: ['ueben', 'x'] }))).toEqual({
      jetzt: 'ueben',
      an: ['finden', 'ueben', 'mitschreiben'],
      gezeigt: ['ueben'],
    });
  });

  it('Schrittreihe: Fund, Satz (Stapel und Schreibseite) und Antwort tragen sie, Start, Üben und Fortschritt nicht', () => {
    expect(schrittVonUrl('/mitschreiben/fund')).toBe(0);
    expect(schrittVonUrl('/fangkorb?ansicht=alle')).toBe(1);
    expect(schrittVonUrl('/destillieren/abc')).toBe(1);
    expect(schrittVonUrl('/contributions?tab=aussagen')).toBe(2);
    expect(schrittVonUrl('/hier-fehlt-eine-antwort')).toBeNull();
    expect(mitSchrittreihe('/hier-fehlt-eine-antwort?thema=klima')).toBeTrue();
    expect(mitSchrittreihe('/fangkorb')).toBeTrue();
    expect(mitSchrittreihe('/search')).toBeFalse();
    expect(schrittVonUrl('/search')).toBeNull();
    expect(schrittVonUrl('/haeppchen')).toBeNull();
    expect(schrittVonUrl('/fortschritt')).toBeNull();
    expect(schrittVonUrl('/fangkorbx')).toBeNull();
  });

  it('Landelogik: Funde ohne Satz → Satz; Satz ohne Antwort → Antwort; sonst Fund', () => {
    expect(naechsterSchritt({ offen: 2, mitSatz: 1 }).stufe).toBe('satz');
    expect(naechsterSchritt({ offen: 0, mitSatz: 1 }).stufe).toBe('antwort');
    expect(naechsterSchritt({ offen: 0, mitSatz: 0 }).stufe).toBe('fund');
  });
});
