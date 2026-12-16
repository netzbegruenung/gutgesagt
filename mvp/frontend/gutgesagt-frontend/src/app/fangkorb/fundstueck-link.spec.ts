import { fundstueckAnzeige, linkZusatz } from './fundstueck-link';

const INSTA = 'https://www.instagram.com/p/AbC123/?knvt=xyz';

function anzeige(content: string | null, url: string | null = null, image_url: string | null = null) {
  return fundstueckAnzeige({ content, url, image_url } as Parameters<typeof fundstueckAnzeige>[0]);
}
const text = (content: string, url: string | null = null): string =>
  anzeige(content, url)
    .text.map((teil) => (teil.href ? `[${teil.text}]` : teil.text))
    .join('');

describe('Fundstück: Text und Link trennen (fundstueck-link.ts)', () => {
  it('erkennt „nur ein Link“: kein Text, dafür Plattform und Hostname', () => {
    for (const content of [null, '', '  ', INSTA, ` ${INSTA}\n`, `(${INSTA})`]) {
      const a = anzeige(content, INSTA);
      expect(a.text).withContext(String(content)).toEqual([]);
      expect(a.link).toEqual({
        href: INSTA,
        ziel: 'original',
        titel: 'Beitrag auf Instagram',
        name: 'Instagram',
        art: 'Beitrag',
        host: 'instagram.com',
      });
    }
  });

  it('nimmt die Adresse aus dem Text, wenn kein Link-Feld gefüllt ist, auch ohne Protokoll', () => {
    expect(anzeige(INSTA).link!.href).toBe(INSTA);
    expect(anzeige(INSTA).text).toEqual([]);
    const ohne = anzeige('www.beispiel.invalid/artikel');
    expect(ohne.link!.href).toBe('https://www.beispiel.invalid/artikel');
    expect(ohne.text).toEqual([]);
  });

  it('sagt bei unbekannten Seiten „Seite im Web“', () => {
    const link = anzeige(null, 'https://www.zeitung.beispiel.invalid/a').link!;
    expect([link.titel, link.name, link.art, link.host]).toEqual(['Seite im Web', 'Web', 'Seite', 'zeitung.beispiel.invalid']);
    const kaputt = anzeige(null, 'keine adresse').link!;
    expect([kaputt.titel, kaputt.host]).toEqual(['Seite im Web', null]);
  });

  it('lässt eigenen Text ohne Adresse unverändert', () => {
    expect(text('Das bringt doch nichts. (Sagt er.)', INSTA)).toBe('Das bringt doch nichts. (Sagt er.)');
    expect(text('???', INSTA)).toBe('???');
    expect(anzeige('Nur ein Gedanke.')).toEqual({ text: [{ text: 'Nur ein Gedanke.' }], link: null });
  });

  it('nimmt die Adresse der Link-Zeile am Anfang und Ende aus dem Text', () => {
    expect(text(`Schaut mal ${INSTA}`, INSTA)).toBe('Schaut mal');
    expect(text(`Schaut mal (${INSTA}).`, INSTA)).toBe('Schaut mal');
    expect(text(`${INSTA}: Schaut mal!`, INSTA)).toBe('Schaut mal!');
    expect(text(`${INSTA}\nSchaut mal\n${INSTA}`, INSTA)).toBe('Schaut mal');
    expect(text(`Schaut mal ${INSTA}`)).toBe('Schaut mal');
  });

  it('erkennt dieselbe Adresse trotz Tracking-Anhang, www und Schrägstrich', () => {
    expect(text('Hier http://instagram.com/p/AbC123?igsh=1', 'https://www.instagram.com/p/AbC123/')).toBe('Hier');
  });

  it('lässt mitten im Satz den Hostnamen stehen', () => {
    expect(text(`Der Post ${INSTA} nervt.`, INSTA)).toBe('Der Post [instagram.com] nervt.');
  });

  it('behält andere Adressen als anklickbaren Hostnamen, auch am Ende', () => {
    const a = anzeige('Siehe https://zwei.beispiel.invalid/x.', INSTA);
    expect(a.text).toEqual([{ text: 'Siehe ' }, { text: 'zwei.beispiel.invalid', href: 'https://zwei.beispiel.invalid/x' }, { text: '.' }]);
    expect(text(`${INSTA} https://zwei.beispiel.invalid/x`, INSTA)).toBe('[zwei.beispiel.invalid]');
  });

  it('behält Klammern, die zur Adresse gehören', () => {
    const adresse = 'https://lexikon.beispiel.invalid/Wind_(Wetter)';
    expect(anzeige(`Siehe ${adresse}.`).link!.href).toBe(adresse);
  });

  it('zeigt ohne Link das Bild; eine Adresse im Text bleibt dort anklickbar', () => {
    const bild = 'https://bilder.beispiel.invalid/1.png';
    expect(anzeige(null, null, bild).link).toEqual(jasmine.objectContaining({ href: bild, ziel: 'bild', titel: 'Bild', name: null }));
    expect(anzeige(null, INSTA, bild).link!.ziel).toBe('original');
    const mitAdresse = anzeige(INSTA, null, bild);
    expect(mitAdresse.link!.href).toBe(bild);
    expect(mitAdresse.text).toEqual([{ text: 'instagram.com', href: INSTA }]);
  });

  it('nennt Screenreadern Plattform, Hostname und den neuen Tab', () => {
    expect(linkZusatz(anzeige(null, INSTA).link!)).toBe(': Beitrag auf Instagram, instagram.com (öffnet einen neuen Tab)');
    expect(linkZusatz(anzeige(null, 'kaputt').link!)).toBe(': Seite im Web (öffnet einen neuen Tab)');
  });
});
