import { ANGEBOTE, ANGEBOT_AUSLOESER, AngebotLage, angebotJetzt, ausloeserFuerRundgang, ausloeserFuerUrl } from './rundgang-angebot-logik';
import { RUNDGAENGE } from './rundgang-daten';

const LAGE: AngebotLage = { url: '/ueben', angemeldet: true, rundgangLaeuft: false, dialogOffen: false };

describe('Rundgang-Angebote: Regeln (rundgang-angebot-logik.ts)', () => {
  it('jedes Angebot gehört zu einem Rundgang und hat einen Vermerk, den „Mein Konto wie neu ansehen“ löscht', () => {
    const loeschmuster = /^gutgesagt-.*(gesehen|weggeklickt|ausgeblendet|angeboten|letzter-besuch|wegmarken)/;
    for (const a of ANGEBOT_AUSLOESER) {
      expect(Object.hasOwn(RUNDGAENGE, ANGEBOTE[a].rundgang)).withContext(a).toBeTrue();
      expect(loeschmuster.test(ANGEBOTE[a].schluessel)).withContext(a).toBeTrue();
    }
    expect(new Set(ANGEBOT_AUSLOESER.map((a) => ANGEBOTE[a].schluessel)).size).toBe(ANGEBOT_AUSLOESER.length);
  });

  it('ordnet erste Besuche zu', () => {
    expect(ausloeserFuerUrl('/result?searchQuery=a')).toBe('suche');
    expect(ausloeserFuerUrl('/mitschreiben')).toBe('mitschreiben');
    expect(ausloeserFuerUrl('/mitschreiben/fund')).toBe('mitschreiben');
    expect(ausloeserFuerUrl('/fangkorb')).toBe('fundstueck');
    expect(ausloeserFuerUrl('/search')).toBeNull();
    expect(ausloeserFuerUrl('/ueben')).toBeNull();
  });

  it('nimmt das älteste wartende und nur eins', () => {
    expect(angebotJetzt(['mitschreiben', 'suche'], LAGE)).toBe('mitschreiben');
    expect(angebotJetzt([], LAGE)).toBeNull();
  });

  it('schweigt auf der Startseite, auf Pflichtseiten, im Rundgang und über einem Dialog', () => {
    for (const url of ['/result?searchQuery=a', '/beitrag/1', '/search', '/login', '/einwilligung', '/einladung/x', '/willkommen']) {
      expect(angebotJetzt(['suche'], { ...LAGE, url })).withContext(url).toBeNull();
    }
    expect(angebotJetzt(['suche'], { ...LAGE, rundgangLaeuft: true })).toBeNull();
    expect(angebotJetzt(['suche'], { ...LAGE, dialogOffen: true })).toBeNull();
  });

  it('bietet ohne Konto nur die Suche an', () => {
    const besucher = { ...LAGE, angemeldet: false };
    expect(angebotJetzt(['mitschreiben', 'level'], besucher)).toBeNull();
    expect(angebotJetzt(['mitschreiben', 'suche'], besucher)).toBe('suche');
  });

  it('weiß, welches Angebot ein Rundgang beantwortet', () => {
    expect(ausloeserFuerRundgang('antwort-finden')).toBe('suche');
    expect(ausloeserFuerRundgang('mitmachen')).toBe('mitschreiben');
    expect(ausloeserFuerRundgang('fangkorb')).toBe('fundstueck');
    expect(ausloeserFuerRundgang('fortschritt')).toBe('level');
    expect(ausloeserFuerRundgang('moderation')).toBeNull();
  });
});
