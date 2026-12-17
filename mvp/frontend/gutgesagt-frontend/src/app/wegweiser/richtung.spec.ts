import { LEERER_STAND, navEintraege, neuInNav, perlenZustand, seitenRichtung, standLesen, wechselSatz } from './richtung';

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

  it('Seitenkopf: Fundstücke, Meine, Üben und Fortschritt tragen ihre Richtung, der Start nicht', () => {
    expect(seitenRichtung('/fangkorb?tab=x')).toEqual(jasmine.objectContaining({ richtung: 'mitschreiben', hier: 1 }));
    expect(seitenRichtung('/contributions')).toEqual(jasmine.objectContaining({ richtung: 'mitschreiben', hier: 2 }));
    expect(seitenRichtung('/haeppchen')).toEqual(jasmine.objectContaining({ richtung: 'ueben', hier: 0 }));
    expect(seitenRichtung('/fortschritt#x')).toEqual(jasmine.objectContaining({ richtung: 'ueben', hier: 2 }));
    expect(seitenRichtung('/search')).toBeNull();
    expect(seitenRichtung('/fangkorbx')).toBeNull();
  });

  it('auf den Fundstücken folgt „hier“ der Meldung des Stapels, sonst der feste Wert', () => {
    expect(seitenRichtung('/fangkorb', 2)).toEqual(jasmine.objectContaining({ hier: 2 }));
    expect(seitenRichtung('/fangkorb', null)).toEqual(jasmine.objectContaining({ hier: 1 }));
    expect(seitenRichtung('/contributions', 1)).toEqual(jasmine.objectContaining({ hier: 2 }));
  });
});
