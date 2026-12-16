import { HOT_TAKES } from '../shared/startbeispiel';
import { FrischerBeitrag, beispiele, gespraeche, netzAussage } from './community';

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
    const g = gespraeche([beitrag('post', { result_type: 'post' }), beitrag('luecke', { text: '[Hier ein eigenes Erlebnis: …] Und dann.' }), beitrag('a'), beitrag('b')]);
    expect(g.map((x) => x.pfad[1])).toEqual(['a', 'b']);
  });

  it('je Aussage nur ein Gespräch, auch bei anderen Satzzeichen, und keins zur Aussage von „Heute im Netz“', () => {
    const satz = (id: string, text: string) => beitrag(id, { aussage: { text } });
    const liste = [satz('a', 'Man darf ja gar nichts mehr sagen.'), satz('b', '„Man darf ja gar nichts mehr sagen!“'), satz('c', 'Anderes')];
    expect(gespraeche(liste).map((x) => x.pfad[1])).toEqual(['a', 'c']);
    expect(gespraeche(liste, ['Man darf ja gar nichts mehr sagen'], 1).map((x) => x.pfad[1])).toEqual(['c']);
  });

  it('reichen die ganzen Gespräche nicht, füllt der neueste übrige Beitrag auf', () => {
    const g = gespraeche([beitrag('bild', { result_type: 'image', aussage: null }), beitrag('bild2', { result_type: 'image', aussage: null }), beitrag('a')]);
    expect(g.map((x) => x.pfad[1])).toEqual(['a', 'bild']);
  });

  it('dünne Datenlage: der neueste Beitrag mit ganzem Titel, sonst nichts', () => {
    const titel = 'Beteiligungsleiter – Formen der Bürgerbeteiligung bei Windparks und Solarparks vor Ort';
    expect(gespraeche([beitrag('bild', { result_type: 'image', title: titel, aussage: null })])).toEqual([
      { pfad: ['/beitrag', 'bild'], created: undefined, titel, aussage: null, antwort: null },
    ]);
    expect(gespraeche([beitrag('ohne', { title: ' ' })])).toEqual([]);
    expect(gespraeche([])).toEqual([]);
  });

  it('drei Beispielaussagen, ohne die, die daneben schon stehen', () => {
    expect(beispiele([]).map((b) => b.text)).toEqual([HOT_TAKES[1].text, HOT_TAKES[2].text, HOT_TAKES[3].text]);
    // auch der Wortlaut des Suchfelds zählt („Heute im Netz“)
    expect(beispiele([HOT_TAKES[1].aussage, null, HOT_TAKES[4].text]).map((b) => b.text)).toEqual([HOT_TAKES[2].text, HOT_TAKES[3].text, HOT_TAKES[0].text]);
  });

  it('jede Beispielaussage hat ein Symbol', () => {
    expect(beispiele([]).every((b) => b.symbol)).toBeTrue();
  });
});

describe('Aussage für das Netz ganz unten (netzAussage)', () => {
  const mit = (id: string, aussage: string) => beitrag(id, { aussage: { id: `${id}-a`, text: aussage } });

  it('nimmt die Aussage der Woche, wenn ein geladener Beitrag auf sie antwortet', () => {
    const liste = [mit('a', 'Erste'), mit('b', '„Die Woche!“')];
    expect(netzAussage('Die Woche', [{ pfad: ['/beitrag', 'a'] }], liste)).toEqual({ id: 'b-a', text: '„Die Woche!“' });
  });

  it('sonst (Häppchen-Woche, unbekannter Text) die Aussage des ersten Gesprächs mit Aussage', () => {
    const liste = [mit('a', 'Erste'), beitrag('ohne', { aussage: null }), mit('b', 'Zweite')];
    const gezeigt = [{ pfad: ['/beitrag', 'ohne'] }, { pfad: ['/beitrag', 'b'] }];
    expect(netzAussage(null, gezeigt, liste)).toEqual({ id: 'b-a', text: 'Zweite' });
    expect(netzAussage('Gibt es nicht', gezeigt, liste)?.id).toBe('b-a');
  });

  it('ohne Aussage mit ID nichts', () => {
    expect(netzAussage(null, [{ pfad: ['/beitrag', 'a'] }], [beitrag('a')])).toBeNull();
    expect(netzAussage(null, [], [])).toBeNull();
  });
});
