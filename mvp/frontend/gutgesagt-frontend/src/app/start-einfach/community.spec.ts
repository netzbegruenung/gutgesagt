import { HOT_TAKES } from '../shared/startbeispiel';
import { FrischerBeitrag, beispiele, gespraeche } from './community';

function beitrag(id: string, extra: Partial<FrischerBeitrag> = {}): FrischerBeitrag {
  return { id, result_type: 'commentary', title: `Titel ${id}`, text: `Text ${id}`, aussage: { text: `Aussage ${id}` }, ...extra };
}

describe('Community als Gespräch (start-einfach/community.ts)', () => {
  it('nimmt die neuesten zwei mit Aussage und Antwort, auch wenn ein Beitrag ohne Aussage neuer ist', () => {
    const g = gespraeche([beitrag('bild', { result_type: 'image', aussage: null }), beitrag('a'), beitrag('b'), beitrag('c')]);
    expect(g.map((x) => x.pfad[1])).toEqual(['a', 'b']);
    expect(g[0].aussage).toBe('Aussage a');
    expect(g[0].antwort).toBe('Text a');
  });

  it('zeigt lieber die Kurzfassung und kürzt lange Texte', () => {
    expect(gespraeche([beitrag('a', { short_text: 'Kurz.' })])[0].antwort).toBe('Kurz.');
    expect(gespraeche([beitrag('a', { text: 'x'.repeat(400) })])[0].antwort!.length).toBe(280);
  });

  it('Posts und Bilder antworten nicht selbst, Texte mit Platzhalter taugen nicht als erster Eindruck', () => {
    const g = gespraeche([beitrag('post', { result_type: 'post' }), beitrag('luecke', { text: '[Hier ein eigenes Erlebnis: …] Und dann.' }), beitrag('a')]);
    expect(g.map((x) => x.pfad[1])).toEqual(['a']);
  });

  it('dünne Datenlage: der neueste Beitrag mit ganzem Titel, sonst nichts', () => {
    const titel = 'Beteiligungsleiter – Formen der Bürgerbeteiligung bei Windparks und Solarparks vor Ort';
    expect(gespraeche([beitrag('bild', { result_type: 'image', title: titel, aussage: null })])).toEqual([
      { pfad: ['/beitrag', 'bild'], titel, aussage: null, antwort: null },
    ]);
    expect(gespraeche([beitrag('ohne', { title: ' ' })])).toEqual([]);
    expect(gespraeche([])).toEqual([]);
  });

  it('drei Beispielaussagen, ohne die daneben schon beantworteten', () => {
    expect(beispiele([]).map((b) => b.text)).toEqual([HOT_TAKES[1].text, HOT_TAKES[2].text, HOT_TAKES[3].text]);
    const g = gespraeche([beitrag('a', { aussage: { text: HOT_TAKES[1].aussage } }), beitrag('b', { aussage: { text: HOT_TAKES[4].aussage } })]);
    expect(beispiele(g).map((b) => b.text)).toEqual([HOT_TAKES[2].text, HOT_TAKES[3].text, HOT_TAKES[0].text]);
  });

  it('jede Beispielaussage hat ein Symbol', () => {
    expect(beispiele([]).every((b) => b.symbol)).toBeTrue();
  });
});
