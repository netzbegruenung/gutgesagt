import { herkunftDomain, mitQuelle, quelleZeile } from './herkunft-text';
import { KartenDaten } from './karten-daten';

describe('quelleZeile und mitQuelle (14.12.2026)', () => {
  function daten(felder: Partial<KartenDaten> = {}): KartenDaten {
    return {
      id: 'b-1',
      typ: 'commentary',
      titel: 'Wärmepumpe lohnt sich auch im Altbau',
      text: 'Text',
      erstellt: '',
      autor: null,
      autorName: null,
      nutzung: 0,
      quellen: [],
      ...felder,
    };
  }

  it('ist leer ohne Herkunft', () => {
    expect(quelleZeile(daten())).toBe('');
    expect(mitQuelle('Text', daten())).toBe('Text');
  });

  it('nennt den Link als „Quelle:“ unter dem Text, ohne Beschreibung', () => {
    const mit = daten({ quellen: [{ id: 'r-1', url: 'https://example.org/studie', beschreibung: 'Studie des Umweltbundesamts' }] });
    expect(quelleZeile(mit)).toBe('Quelle: https://example.org/studie');
    expect(mitQuelle('Tempo 130 spart Sprit.', mit)).toBe('Tempo 130 spart Sprit.\n\nQuelle: https://example.org/studie');
  });

  it('nimmt den ersten Link, auch wenn davor eine Herkunft ohne Link steht', () => {
    const text = quelleZeile(
      daten({
        typ: 'generictext',
        quellen: [
          { id: 'r-0', beschreibung: 'Rede im Landtag, 12. März' },
          { id: 'r-1', url: '  https://example.org/a  ' },
          { id: 'r-2', url: 'https://example.org/b' },
        ],
      }),
    );
    expect(text).toBe('Quelle: https://example.org/a');
  });

  it('ohne Link keine Zeile, auch wenn es eine Beschreibung gibt', () => {
    expect(quelleZeile(daten({ quellen: [{ id: 'r-1', beschreibung: 'Rede im Landtag' }] }))).toBe('');
    expect(quelleZeile(daten({ quellen: [{ id: 'r-1', url: '   ' }] }))).toBe('');
  });

  it('nimmt Herkunftsangaben nur bei Kommentar und Hintergrundinfo', () => {
    const quellen = [{ id: 'r-1', url: 'https://example.org/a' }];
    expect(quelleZeile(daten({ typ: 'statement', quellen }))).toBe('');
    expect(quelleZeile(daten({ typ: 'image', quellen }))).toBe('');
  });

  it('nimmt beim Post den Link als Quelle', () => {
    expect(quelleZeile(daten({ typ: 'post', extra: { postUrl: 'https://social.example/posts/1' } }))).toBe('Quelle: https://social.example/posts/1');
  });

  it('hängt an leeren Text nichts an', () => {
    expect(mitQuelle('', daten({ quellen: [{ id: 'r-1', url: 'https://example.org/a' }] }))).toBe('');
  });
});

describe('herkunftDomain (#640, R47)', () => {
  it('nimmt die Domain ohne www.', () => {
    expect(herkunftDomain('https://www.lfu.bayern.de/natur/index.htm')).toBe('lfu.bayern.de');
    expect(herkunftDomain('http://example.org/a?b=c')).toBe('example.org');
  });

  it('laesst eine unlesbare Adresse, wie sie ist', () => {
    expect(herkunftDomain('Rede im Landtag, 3.5.2026')).toBe('Rede im Landtag, 3.5.2026');
  });
});
