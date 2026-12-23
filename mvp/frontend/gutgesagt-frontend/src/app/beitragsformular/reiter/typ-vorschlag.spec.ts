import { bildAdresse, typVorschlag } from './typ-vorschlag';

function fund(url: string | null, content: string | null = null, image_url: string | null = null) {
  return { url, content, image_url };
}

describe('typVorschlag (feste Regeln, Entscheidung 23.12.2026)', () => {
  const FAELLE: [string, ReturnType<typeof fund>, string][] = [
    ['ein abgelegtes Bild → Bild', fund(null, null, 'https://example.org/ohne-endung'), 'image'],
    ['ein Link auf eine Bilddatei → Bild', fund('https://example.org/plakat.JPG?breite=800'), 'image'],
    ['Instagram → Post', fund('https://www.instagram.com/p/abc/'), 'post'],
    ['YouTube → Post', fund('https://youtu.be/abc'), 'post'],
    ['Mastodon auf eigener Instanz → Post', fund('https://social.example.org/@kim/1234'), 'post'],
    ['ein Artikel → Hintergrundinfo', fund('https://example.org/artikel', 'Lies das'), 'generictext'],
    ['ein Artikel über ein Bild → Hintergrundinfo', fund('https://example.org/bild.jpg/artikel'), 'generictext'],
    ['ein Link nur im Text zählt wie auf der Karte', fund(null, 'Schau: https://example.org/artikel'), 'generictext'],
    ['nur Text → Antwort', fund(null, 'Windräder sind zu laut'), 'commentary'],
    ['gar nichts → Antwort', fund(null), 'commentary'],
    ['ein Link ohne http(s) → Antwort', fund('javascript:alert(1)'), 'commentary'],
  ];

  for (const [name, einwurf, typ] of FAELLE) {
    it(name, () => expect(typVorschlag(einwurf)).toBe(typ as never));
  }

  it('nennt die Adresse des Bilds nur bei einem Bild', () => {
    expect(bildAdresse(fund('https://example.org/a.png'))).toBe('https://example.org/a.png');
    expect(bildAdresse(fund(null, null, 'https://example.org/b'))).toBe('https://example.org/b');
    expect(bildAdresse(fund('https://example.org/artikel'))).toBeNull();
  });
});
