import { uebernimmtHinweis } from './satz-feed-texte';

describe('uebernimmtHinweis (wie domain/satz_feed.py)', () => {
  const HINWEIS = 'Das stimmt so nicht, Windkraft zerstört die Landschaft! https://example.org/x';

  it('erkennt gleiche, enthaltende und ab vier Wörtern auch Stücke', () => {
    expect(uebernimmtHinweis('Windkraft zerstört die Landschaft.', HINWEIS)).toBeTrue();
    expect(uebernimmtHinweis('Falsch: windkraft zerstört die landschaft', 'Windkraft zerstört die Landschaft')).toBeTrue();
    expect(uebernimmtHinweis('Nein!', 'nein')).toBeTrue();
  });

  it('lässt kurze eigene Sätze und eigene Worte durch', () => {
    expect(uebernimmtHinweis('Nein.', 'Nein, Windkraft zerstört die Landschaft.')).toBeFalse();
    expect(uebernimmtHinweis('Stimmt so nicht', HINWEIS)).toBeFalse();
    expect(uebernimmtHinweis('Nein danke', 'Nein')).toBeFalse();
    expect(uebernimmtHinweis('Windräder schaffen Arbeitsplätze vor Ort.', HINWEIS)).toBeFalse();
    expect(uebernimmtHinweis('Wind', HINWEIS)).toBeFalse();
    expect(uebernimmtHinweis('Ein Satz', null)).toBeFalse();
  });
});
