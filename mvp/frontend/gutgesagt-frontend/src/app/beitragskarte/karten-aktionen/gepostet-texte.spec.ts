import { GEPOSTET_NICHT_GEZAEHLT, GEPOSTET_OHNE_KONTO_DANK, gepostetDank, gepostetTeamSatz } from './gepostet-texte';

describe('gepostetDank (#643)', () => {
  it('dankt ohne Konto in einem Satz (Sebastian 15.12.2026)', () => {
    expect(GEPOSTET_OHNE_KONTO_DANK).toBe('Danke, dass du das postest.');
  });

  it('nennt die erste Person der Woche', () => {
    expect(gepostetDank(1)).toBe('Danke, dass du das postest. Du bist diese Woche die erste Person, die meldet, dass sie öffentlich kontert.');
  });

  it('nennt die echte Zahl der Woche', () => {
    expect(gepostetDank(7)).toBe('Danke, dass du das postest. Diese Woche haben 7 Menschen gemeldet, dass sie öffentlich gekontert haben. Du bist dabei.');
  });

  it('dankt auch, wenn das Zählen scheitert, ohne eine Zahl', () => {
    expect(gepostetDank(null)).toBe(GEPOSTET_NICHT_GEZAEHLT);
  });
});

describe('gepostetTeamSatz (Schalter team_stand)', () => {
  it('nennt das eigene Team ohne Namen und ohne Zahl', () => {
    expect(gepostetTeamSatz(1)).toBe('Dein „Ja, gepostet“ zählt diese Woche auch für dein Team.');
    expect(gepostetTeamSatz(2)).toBe('Dein „Ja, gepostet“ zählt diese Woche auch für deine Teams.');
  });

  it('ohne zählendes Team nichts', () => {
    expect(gepostetTeamSatz(0)).toBeNull();
  });
});
