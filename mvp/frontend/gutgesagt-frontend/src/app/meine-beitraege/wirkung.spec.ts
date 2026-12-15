import { wirkungssatz } from './wirkung';

describe('wirkungssatz', () => {
  it('sagt ohne Nutzung, was als Naechstes kommt, statt "noch nicht genutzt"', () => {
    expect(wirkungssatz(1)).toBe('Sobald jemand deinen Beitrag nutzt, siehst du es hier.');
    expect(wirkungssatz(4)).toBe('Sobald jemand einen deiner Beiträge nutzt, siehst du es hier.');
    expect(wirkungssatz(1)).not.toContain('noch nicht');
  });
});
