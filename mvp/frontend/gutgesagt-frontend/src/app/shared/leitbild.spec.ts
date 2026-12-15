import { MISSION, MITEINANDER_TITEL, VERHALTENSREGELN, VISION } from './leitbild';

// Der Wortlaut ist entschieden (14.12.2026): Jede Änderung hier ist eine neue Entscheidung, kein Tippfehler-Fix.
describe('Leitbild', () => {
  it('hält Vision und Mission wörtlich fest', () => {
    expect(VISION).toBe('Nie wieder sprachlos: gute Argumente, immer und überall.');
    expect(MISSION).toBe(
      'Gemeinsam sammeln, prüfen und teilen wir gute Argumente von Menschen für Menschen, damit aus vielen ' +
        'einzelnen Stimmen eine starke wird und alle selbstbewusst mitreden können.',
    );
  });

  it('hält Überschrift und die vier Verhaltensregeln wörtlich und in Reihenfolge fest', () => {
    expect(MITEINANDER_TITEL).toBe('So gehen wir miteinander um');
    expect(VERHALTENSREGELN.map((r) => r.text)).toEqual([
      'Wir antworten auf Aussagen, nie auf Personen oder Gruppen.',
      'Kritik an Beiträgen: freundlich, konkret, mit Vorschlag.',
      'Nichts Erfundenes, Zahlen nur mit Quelle.',
      'Wer andere herabsetzt oder stört, wird angesprochen und beim zweiten Mal entfernt.',
    ]);
  });

  it('gibt jeder Regel genau ein eigenes Emoji als Anker', () => {
    const emojis = VERHALTENSREGELN.map((r) => r.emoji);
    expect(emojis.every((e) => e.length > 0 && !/\s/.test(e))).toBeTrue();
    expect(new Set(emojis).size).toBe(VERHALTENSREGELN.length);
  });
});
