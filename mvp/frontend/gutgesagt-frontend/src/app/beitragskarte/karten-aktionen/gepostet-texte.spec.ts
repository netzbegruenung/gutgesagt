import { GEPOSTET_NICHT_GEZAEHLT, GEPOSTET_OHNE_KONTO_DANK, gepostetDank, gepostetTeamSatz } from './gepostet-texte';

describe('gepostetDank (#643)', () => {
  it('dankt ohne Konto in einem Satz (Sebastian 15.12.2026)', () => {
    expect(GEPOSTET_OHNE_KONTO_DANK).toBe('Danke, dass du das postest.');
  });

  it('nennt die erste Person der Woche', () => {
    expect(gepostetDank(1)).toBe('Danke, dass du das postest. Du bist diese Woche die erste Person, die das meldet.');
  });

  it('nennt die echte Zahl der Woche', () => {
    expect(gepostetDank(7)).toBe('Danke, dass du das postest. Diese Woche haben das schon 7 Menschen gemeldet.');
  });

  it('dankt auch, wenn das Zählen scheitert, ohne eine Zahl', () => {
    expect(gepostetDank(null)).toBe(GEPOSTET_NICHT_GEZAEHLT);
  });
});

describe('gepostetTeamSatz (Schalter team_stand)', () => {
  it('nennt das eigene Team ohne Namen und ohne Zahl', () => {
    expect(gepostetTeamSatz(1)).toBe('Zählt auch für dein Team.');
    expect(gepostetTeamSatz(2)).toBe('Zählt auch für deine Teams.');
  });

  it('ohne zählendes Team nichts', () => {
    expect(gepostetTeamSatz(0)).toBeNull();
  });
});
