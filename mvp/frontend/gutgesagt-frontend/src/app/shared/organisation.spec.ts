import { ORGANISATION, beitrittLink } from './organisation';

describe('beitrittLink', () => {
  it('hängt die Quelle mit ? an, wenn die Adresse keinen Query-String hat', () => {
    expect(beitrittLink('https://example.org/beitritt')).toBe('https://example.org/beitritt?quelle=gutgesagt');
  });

  it('hängt die Quelle mit & an einen vorhandenen Query-String an', () => {
    expect(beitrittLink('https://example.org/beitritt?form=kurz')).toBe(
      'https://example.org/beitritt?form=kurz&quelle=gutgesagt'
    );
  });

  it('lässt den Anker hinter dem Query-String', () => {
    expect(beitrittLink('https://example.org/beitritt?form=kurz#antrag')).toBe(
      'https://example.org/beitritt?form=kurz&quelle=gutgesagt#antrag'
    );
  });

  it('setzt eine schon vorhandene Quelle nicht doppelt', () => {
    expect(beitrittLink('https://example.org/beitritt?quelle=alt')).toBe('https://example.org/beitritt?quelle=gutgesagt');
  });

  it('gibt ohne oder mit unbrauchbarer Adresse nichts zurück', () => {
    for (const adresse of [undefined, null, '', '   ', 'keine adresse', 'javascript:alert(1)']) {
      expect(beitrittLink(adresse)).withContext(String(adresse)).toBeNull();
    }
  });

  // Sebastian 12.12.: „Mitglied werden“ führt zum Mitgliedsantrag, eine Quelle für beide Wege
  it('führt zum selben Mitgliedsantrag wie die Anmeldeseite', () => {
    expect(ORGANISATION.beitrittUrl).toBe(ORGANISATION.mitgliedsantragUrl);
    expect(beitrittLink(ORGANISATION.beitrittUrl)).toBe(`${ORGANISATION.mitgliedsantragUrl}?quelle=gutgesagt`);
  });
});
