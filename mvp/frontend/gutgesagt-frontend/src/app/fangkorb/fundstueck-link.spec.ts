import { fundstueckAnzeige } from './fundstueck-link';

const INSTA = 'https://www.instagram.com/p/AbC123/?knvt=xyz';

function anzeige(content: string | null, url: string | null = null, image_url: string | null = null) {
  return fundstueckAnzeige({ content, url, image_url } as Parameters<typeof fundstueckAnzeige>[0]);
}
const text = (content: string, url: string | null = null): string =>
  anzeige(content, url)
    .text.map((teil) => (teil.href ? `[${teil.text}]` : teil.text))
    .join('');

describe('Fundstück: Text und Link trennen (fundstueck-link.ts)', () => {
  it('erkennt „nur ein Link“: kein Text, nur der Link', () => {
    for (const content of [null, '', '  ', INSTA, ` ${INSTA}\n`, `(${INSTA})`]) {
      const a = anzeige(content, INSTA);
      expect(a.text).withContext(String(content)).toEqual([]);
      expect(a.link).toEqual({ href: INSTA, bild: false });
    }
  });

  it('nimmt die Adresse aus dem Text, wenn kein Link-Feld gefüllt ist, auch ohne Protokoll', () => {
    expect(anzeige(INSTA).link!.href).toBe(INSTA);
    expect(anzeige(INSTA).text).toEqual([]);
    const ohne = anzeige('www.beispiel.invalid/artikel');
    expect(ohne.link!.href).toBe('https://www.beispiel.invalid/artikel');
    expect(ohne.text).toEqual([]);
  });

  it('lässt die Marke „Seitentitel:“ aus dem Teilen weg wie die Liste', () => {
    expect(text(`Seitentitel: Neue Studie\n${INSTA}`, INSTA)).toBe('Neue Studie');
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
    expect(anzeige(null, null, bild).link).toEqual({ href: bild, bild: true });
    expect(anzeige(null, INSTA, bild).link!.bild).toBeFalse();
    const mitAdresse = anzeige(INSTA, null, bild);
    expect(mitAdresse.link!.href).toBe(bild);
    expect(mitAdresse.text).toEqual([{ text: 'instagram.com', href: INSTA }]);
  });

  it('macht aus einer Adresse ohne http(s) keinen Link', () => {
    for (const unsicher of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'mailto:a@b.invalid', 'ftp://x.invalid/a']) {
      expect(anzeige('Ein Gedanke.', unsicher).link).withContext(unsicher).toBeNull();
      expect(anzeige(null, null, unsicher).link).withContext(unsicher).toBeNull();
    }
    // Eine Adresse im Text bleibt die Ausweichstelle, wenn das Feld unbrauchbar ist
    expect(anzeige(`Siehe ${INSTA}`, 'javascript:alert(1)').link!.href).toBe(INSTA);
  });
});
