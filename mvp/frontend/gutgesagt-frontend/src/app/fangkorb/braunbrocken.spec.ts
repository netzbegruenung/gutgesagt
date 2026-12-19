import { ANZEIGEN_SCHRITTE, BRAUN_TEXTE, MELDEN_SCHRITTE, BESCHWERDESTELLE, HATEAID, ONLINE_WACHE, andereWege, artDesEinwurfs, netzwerkLink, rausLinks } from './braunbrocken';

describe('braunbrocken', () => {
  it('ältere Einwürfe ohne Art sind Goldnuggets', () => {
    expect(artDesEinwurfs({})).toBe('gold');
    expect(artDesEinwurfs(null)).toBe('gold');
    expect(artDesEinwurfs({ art: 'braun' })).toBe('braun');
  });

  it('„Andere Wege“ sind die vier ohne den empfohlenen, ohne Empfehlung alle fünf', () => {
    expect(andereWege('uebertoenen')).toEqual(['antworten', 'ignorieren', 'melden', 'anzeigen']);
    expect(andereWege(null).length).toBe(5);
  });

  it('erkennt das Netzwerk am Link, auch mit www, m. und Unterdomain', () => {
    expect(netzwerkLink('https://www.facebook.com/x/posts/1')!.text).toBe('Bei Facebook melden');
    expect(netzwerkLink('https://m.facebook.com/story')!.text).toBe('Bei Facebook melden');
    expect(netzwerkLink('https://x.com/a/status/1')!.text).toBe('Bei X melden');
    expect(netzwerkLink('https://vm.tiktok.com/abc')!.text).toBe('Bei TikTok melden');
    expect(netzwerkLink('https://nichtfacebook.com/')).toBeNull();
    expect(netzwerkLink('kein link')).toBeNull();
    expect(netzwerkLink(null)).toBeNull();
  });

  it('Melden: Netzwerk (sonst Beschwerdestelle), Online-Wache, HateAid; Anzeigen ohne Netzwerk', () => {
    expect(rausLinks('melden', 'https://instagram.com/p/1').map((l) => l.text)).toEqual(['Bei Instagram melden', ONLINE_WACHE.text, HATEAID.text]);
    expect(rausLinks('melden', null)[0]).toBe(BESCHWERDESTELLE);
    expect(rausLinks('anzeigen', 'https://instagram.com/p/1')).toEqual([ONLINE_WACHE, HATEAID]);
  });

  it('Kurzanleitungen werten nicht („strafbar“, „Volksverhetzung“) und lassen die Entscheidung bei der Person', () => {
    const texte = [...MELDEN_SCHRITTE, ...ANZEIGEN_SCHRITTE, ...Object.values(BRAUN_TEXTE)].join(' ').toLowerCase();
    expect(texte).not.toContain('strafbar');
    expect(texte).not.toContain('volksverhetzung');
    expect(MELDEN_SCHRITTE[0]).toBe(BRAUN_TEXTE.wennNoetig);
    expect(ANZEIGEN_SCHRITTE[0]).toBe(BRAUN_TEXTE.wennNoetig);
  });
});
