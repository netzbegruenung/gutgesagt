import {
  TEAM_MERKER_DAUER_MS,
  TEAM_MERKER_SCHLUESSEL,
  teamMerkerAblegen,
  teamMerkerLesen,
  teamMerkerLoeschen,
} from './team-merker';

describe('team-merker', () => {
  afterEach(() => localStorage.clear());

  it('legt nur Code und Ablauf ab und liest den Code wieder', () => {
    teamMerkerAblegen({ code: 'Abc' }, 1000);

    expect(teamMerkerLesen(1000)).toEqual({ code: 'Abc' });
    expect(JSON.parse(localStorage.getItem(TEAM_MERKER_SCHLUESSEL)!)).toEqual({
      code: 'Abc',
      bis: 1000 + TEAM_MERKER_DAUER_MS,
    });
  });

  it('liest einen Eintrag im früheren Format als „nur Code“', () => {
    for (const kennung of ['team-2026-11-26', null]) {
      localStorage.setItem(
        TEAM_MERKER_SCHLUESSEL,
        JSON.stringify({ code: 'Abc', kennung, oeffentlich: true, bis: Date.now() + 60_000 }),
      );

      expect(teamMerkerLesen()).toEqual({ code: 'Abc' });
    }
  });

  it('verwirft einen abgelaufenen Eintrag', () => {
    teamMerkerAblegen({ code: 'Abc' }, 0);

    expect(teamMerkerLesen(TEAM_MERKER_DAUER_MS + 1)).toBeNull();
    expect(localStorage.getItem(TEAM_MERKER_SCHLUESSEL)).toBeNull();
  });

  it('verwirft einen kaputten Eintrag', () => {
    localStorage.setItem(TEAM_MERKER_SCHLUESSEL, '{kein json');

    expect(teamMerkerLesen()).toBeNull();
    expect(localStorage.getItem(TEAM_MERKER_SCHLUESSEL)).toBeNull();
  });

  it('bleibt beim Lesen liegen, bis er gelöscht wird', () => {
    teamMerkerAblegen({ code: 'Abc' });

    expect(teamMerkerLesen()?.code).toBe('Abc');
    expect(teamMerkerLesen()?.code).toBe('Abc');
    teamMerkerLoeschen();
    expect(teamMerkerLesen()).toBeNull();
  });

  it('wirft nicht, wenn der Speicher gesperrt ist', () => {
    spyOn(localStorage, 'setItem').and.throwError('gesperrt');
    spyOn(localStorage, 'getItem').and.throwError('gesperrt');
    spyOn(localStorage, 'removeItem').and.throwError('gesperrt');

    expect(() => teamMerkerAblegen({ code: 'Abc' })).not.toThrow();
    expect(teamMerkerLesen()).toBeNull();
    expect(() => teamMerkerLoeschen()).not.toThrow();
  });
});
