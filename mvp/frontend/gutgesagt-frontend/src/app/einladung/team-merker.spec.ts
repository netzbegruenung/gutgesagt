import {
  TEAM_MERKER_DAUER_MS,
  TEAM_MERKER_SCHLUESSEL,
  teamMerkerAblegen,
  teamMerkerLesen,
  teamMerkerLoeschen,
} from './team-merker';

describe('team-merker', () => {
  afterEach(() => localStorage.clear());

  it('legt Code und Beitrittsmarke ab und liest sie wieder', () => {
    teamMerkerAblegen({ code: 'Abc', marke: 'Marke1' }, 1000);

    expect(teamMerkerLesen(1000)).toEqual({ code: 'Abc', marke: 'Marke1' });
    expect(JSON.parse(localStorage.getItem(TEAM_MERKER_SCHLUESSEL)!)).toEqual({
      code: 'Abc',
      marke: 'Marke1',
      bis: 1000 + TEAM_MERKER_DAUER_MS,
    });
  });

  it('kommt ohne Marke aus', () => {
    teamMerkerAblegen({ code: 'Abc' });

    expect(teamMerkerLesen()).toEqual({ code: 'Abc' });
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
    teamMerkerAblegen({ code: 'Abc', marke: 'Marke1' });

    expect(teamMerkerLesen()?.marke).toBe('Marke1');
    expect(teamMerkerLesen()?.marke).toBe('Marke1');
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
