import { MEILENSTEIN_WEGE, meilensteinWeg } from './meilenstein-wege';

describe('meilensteinWeg (Maintainer 14.12.2026: „Grau, mit Hinweis wie“)', () => {
  // Die Kennungen aus mvp/backend/semantic-search-service/app/domain/meilensteine.py
  const SERVER = [
    'einwurf-1',
    'beitrag-gehalten-1',
    'aussage-kommentiert-1',
    'bewertungen-10',
    'ausformuliert-1',
    'nutzung-1',
    'nutzung-10',
    'nutzung-50',
    'nutzung-100',
    'zustimmung-1',
    'ausformuliert-10',
    'eingeworfen-10',
  ];

  it('hat für jeden Meilenstein des Servers genau eine Zeile', () => {
    expect(Object.keys(MEILENSTEIN_WEGE).sort()).toEqual([...SERVER].sort());
    SERVER.forEach((kennung) => expect(meilensteinWeg(kennung)).toBeTruthy());
  });

  it('nennt keinen Stand und kein „noch“', () => {
    Object.values(MEILENSTEIN_WEGE).forEach((zeile) => {
      expect(zeile).not.toMatch(/\d+\s*(von|\/)\s*\d+/);
      expect(zeile).not.toMatch(/\bnoch\b/i);
    });
  });

  it('ohne bekannte Kennung keine Zeile', () => {
    expect(meilensteinWeg('unbekannt')).toBeNull();
  });
});
