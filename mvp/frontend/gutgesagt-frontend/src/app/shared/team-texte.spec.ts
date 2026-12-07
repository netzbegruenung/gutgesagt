import {
  MEINE_TEAMS_TITEL,
  TEAM_DATENSCHUTZ_HINWEIS,
  TEAM_VERLASSEN,
  TEAM_WORTLAUT_AUFKLAPPER,
  teamGruppeSatz,
  wocheVorBeitritt,
} from './team-texte';

describe('Texte der Teams', () => {
  it('Aufklapper zum Kurzwortlaut: wortgleich aus der juristischen Prüfung vom 28.11.2026, Ort seit dem Umzug auf „Fortschritt“', () => {
    expect(TEAM_WORTLAUT_AUFKLAPPER).toEqual([
      'Das siehst nur du, auf der Seite „Fortschritt“ im Reiter „Teams“.',
      'Was bis zum Widerruf geschah, bleibt rechtmäßig.',
    ]);
  });

  it('Team nach Gruppe: der Satz über der Frage, wortgleich, mit dem Teamnamen an beiden Stellen', () => {
    expect(teamGruppeSatz('Die grüne Welle')).toBe(
      'Dieses Team ist mit Zustimmung von Die grüne Welle nach ihr benannt. Verantwortlich für Gut gesagt ist allein die Netzbegrünung; Die grüne Welle bekommt keine Daten über dich.'
    );
  });

  it('nennt dieselben Namen wie die Datenschutzerklärung', () => {
    expect(MEINE_TEAMS_TITEL).toBe('Meine Teams');
    expect(TEAM_VERLASSEN).toBe('Team verlassen');
    expect(TEAM_DATENSCHUTZ_HINWEIS).toContain('„Teams“');
  });
});

describe('wocheVorBeitritt', () => {
  it('nur wenn die Woche (Montag bis Sonntag) ganz vor dem Beitritt endete', () => {
    expect(wocheVorBeitritt('2026-11-16', '2026-11-26')).toBeTrue();
    expect(wocheVorBeitritt('2026-11-16', '2026-11-23')).toBeTrue();
    expect(wocheVorBeitritt('2026-11-16', '2026-11-22')).toBeFalse();
    expect(wocheVorBeitritt('2026-11-16', '2026-11-10')).toBeFalse();
    // Ueber den Monatswechsel
    expect(wocheVorBeitritt('2026-11-30', '2026-12-07')).toBeTrue();
    expect(wocheVorBeitritt('2026-11-30', '2026-12-06')).toBeFalse();
  });

  it('unlesbar: false, dann bleibt alles wie bisher', () => {
    expect(wocheVorBeitritt(null, '2026-11-26')).toBeFalse();
    expect(wocheVorBeitritt('2026-11-16', undefined)).toBeFalse();
    expect(wocheVorBeitritt('16.11.2026', '2026-11-26')).toBeFalse();
  });
});
