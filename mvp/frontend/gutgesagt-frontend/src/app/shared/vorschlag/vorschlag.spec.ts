import { satzVorschlagAusHinweis } from './vorschlag';

describe('satzVorschlagAusHinweis', () => {
  it('nimmt einen kurzen Hinweis ganz, ohne Links und mit zusammengefasstem Leerraum', () => {
    expect(satzVorschlagAusHinweis('  Wärmepumpe lohnt\n sich https://example.org/a?b=1  ', 120)).toBe(
      'Wärmepumpe lohnt sich',
    );
  });

  it('gibt ohne Hinweis oder mit nur einem Link keinen Vorschlag', () => {
    expect(satzVorschlagAusHinweis(null, 120)).toBe('');
    expect(satzVorschlagAusHinweis('   ', 120)).toBe('');
    expect(satzVorschlagAusHinweis('https://example.org/post', 120)).toBe('');
  });

  it('nimmt bei einem langen Hinweis den ersten Satz, wenn er passt', () => {
    const hinweis = `Tempo 30 rettet Leben! ${'Danach kommt noch viel mehr Text. '.repeat(5)}`;

    expect(satzVorschlagAusHinweis(hinweis, 120)).toBe('Tempo 30 rettet Leben!');
  });

  it('schlaegt nichts vor, wenn auch der erste Satz zu lang ist', () => {
    expect(satzVorschlagAusHinweis(`${'a'.repeat(130)}. Kurz.`, 120)).toBe('');
    expect(satzVorschlagAusHinweis('a'.repeat(130), 120)).toBe('');
  });

  it('haelt die Grenze genau ein', () => {
    expect(satzVorschlagAusHinweis('a'.repeat(120), 120)).toBe('a'.repeat(120));
  });
});
