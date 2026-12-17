import { Anregung } from '../services/anregungen.service';
import { KNIFFE } from '../shared/kniffe';
import { FrischerBeitrag } from '../start-einfach/community';
import { AntwortKachel, KACHELN_HOECHSTENS, RasterDaten, anregungsKacheln, antwortKacheln, mischen, zuZweit } from './raster';

function beitrag(id: string, extra: Partial<FrischerBeitrag> = {}, thema?: string): FrischerBeitrag {
  return {
    id,
    result_type: 'commentary',
    text: `Text ${id}`,
    created: '2026-12-01T00:00:00Z',
    guete: 5,
    aussage: { text: `Aussage ${id}`, themen: thema ? [{ schluessel: thema, name: thema, motiv: `themen/${thema}.svg` }] : [] },
    ...extra,
  };
}
const daten = (beitraege: FrischerBeitrag[], extra: Partial<RasterDaten> = {}): RasterDaten => ({
  beitraege,
  schonDa: [],
  schonGezeigt: [],
  ueben: null,
  ...extra,
});
const ids = (k: AntwortKachel[]) => k.map((x) => x.pfad[1]);
const anregung = (id: string, kniff: string, extra: Partial<Anregung> = {}) =>
  ({ id, title: `Anregung ${id}`, platform: 'Instagram', kniffe: [kniff], ...extra }) as Anregung;
const UEBEN = { art: 'antworten' as const, aussage: 'Übungsaussage' };

describe('Raster der Startseite: Auswahl (start-raster/raster.ts)', () => {
  it('ordnet nach Güte, dann nach Datum; „neu“ steht in der Mitte, nicht am Ende', () => {
    const k = antwortKacheln(daten([beitrag('schwach', { guete: 2 }), beitrag('neu', { guete: null }), beitrag('alt8', { guete: 8 })]));
    expect(ids(k)).toEqual(['alt8', 'neu', 'schwach']);
    // Höchstens drei (Themen-Reihe darüber, 17.12.2026): dann fällt die schwächste weg, nicht die neue
    const voll = antwortKacheln(
      daten([
        beitrag('schwach', { guete: 2 }),
        beitrag('neu', { guete: null }),
        beitrag('alt8', { guete: 8 }),
        beitrag('jung8', { guete: 8, created: '2026-12-09T00:00:00Z' }),
      ]),
    );
    expect(ids(voll)).toEqual(['jung8', 'alt8', 'neu']);
  });

  it('wechselt die Themen ab, bevor ein Thema wiederkommt', () => {
    const k = antwortKacheln(
      daten([beitrag('v1', { guete: 9 }, 'verkehr'), beitrag('v2', { guete: 9 }, 'verkehr'), beitrag('k1', { guete: 4 }, 'klima')]),
    );
    expect(ids(k)).toEqual(['v1', 'k1', 'v2']);
  });

  it('beginnt mit Themen, die in den Gesprächen darüber nicht vorkommen', () => {
    const k = antwortKacheln(
      daten([beitrag('oben', {}, 'verkehr'), beitrag('v1', { guete: 9 }, 'verkehr'), beitrag('k1', { guete: 4 }, 'klima')], {
        schonGezeigt: ['oben'],
      }),
    );
    expect(ids(k)).toEqual(['k1', 'v1']);
  });

  it('zeigt nichts doppelt: Gespräche, Aussage des Tages, Übung, dieselbe Aussage zweimal', () => {
    const gleich = beitrag('a2', { guete: 3, aussage: { text: '„Aussage a!“' } });
    const k = antwortKacheln(
      daten([beitrag('a'), gleich, beitrag('b'), beitrag('c'), beitrag('d')], {
        schonDa: ['Aussage b!'],
        schonGezeigt: ['c'],
        ueben: { art: 'antworten', aussage: 'Aussage d' },
      }),
    );
    expect(ids(k)).toEqual(['a']);
  });

  // „Karte leise, Seite voll“ (17.12.2026): /content/recent liefert autor_name nur Angemeldeten
  it('nimmt den Namen mit, „Du“ am eigenen Beitrag und ohne Namen nichts', () => {
    const k = antwortKacheln(
      daten([
        beitrag('a', { guete: 9, autor_name: ' Lena K. ' } as Partial<FrischerBeitrag>),
        beitrag('b', { guete: 8, autor_name: 'Kim G.', ist_eigener_beitrag: true } as Partial<FrischerBeitrag>),
        beitrag('c', { guete: 7, autor_name: null } as Partial<FrischerBeitrag>),
      ]),
    );
    // Das Raster hat drei Kacheln (Wegweiser-Bau)
    expect(k.map((x) => x.name)).toEqual(['Lena K.', 'Du', null]);
  });

  it('lässt weg, was keine fertige Antwort auf eine Aussage ist', () => {
    const k = antwortKacheln(
      daten([
        beitrag('post', { result_type: 'post' }),
        beitrag('ohne', { aussage: null }),
        beitrag('leer', { text: ' ' }),
        beitrag('luecke', { text: '[Hier ein eigenes Erlebnis: …] Und dann.' }),
        beitrag('info', { result_type: 'generictext', short_text: 'Kurz.' }),
      ]),
    );
    expect(ids(k)).toEqual(['info']);
    expect(k[0].text).toBe('Kurz.');
  });

  it('Anregungen: höchstens zwei, erst verschiedene Kniffe, ohne Titel oder Kniff keine', () => {
    const [x, y] = KNIFFE.map((k) => k.wert);
    const k = anregungsKacheln([anregung('1', x), anregung('2', x), anregung('3', y), anregung('4', 'gibtsnicht'), anregung('5', y, { title: ' ' })]);
    expect(k.map((a) => a.pfad[1])).toEqual(['1', '3']);
    expect(k[0].plattform).toBe('Instagram');
    expect(anregungsKacheln([anregung('1', x), anregung('2', x)]).length).toBe(2);
    // Ein Post, der oben schon als Gespräch steht, kommt nicht noch einmal
    expect(anregungsKacheln([anregung('1', x), anregung('3', y)], ['1']).map((a) => a.pfad[1])).toEqual(['3']);
    expect(anregungsKacheln([anregung('1', x, { platform: '' })])[0].plattform).toBe('Web');
  });
});

describe('Raster der Startseite: Mischung', () => {
  const antworten = (n: number) => antwortKacheln(daten(Array.from({ length: n }, (_, i) => beitrag(`b${i}`))));
  const zwei = anregungsKacheln([anregung('1', KNIFFE[0].wert), anregung('2', KNIFFE[1].wert)]);

  // Themen-Reihe darüber (Entwurf start-karten V1, 17.12.2026): eine Reihe zu dreien, Üben steht im Wegweiser
  it('voll: drei Kacheln, die dritte eine Anregung; Übung und zweite Anregung haben keinen Platz mehr', () => {
    expect(mischen(antworten(20), zwei, UEBEN).map((k) => k.art)).toEqual(['antwort', 'antwort', 'anregung']);
    expect(mischen(antworten(20), [], UEBEN).map((k) => k.art)).toEqual(['antwort', 'antwort', 'antwort']);
  });

  it('ohne Anregungen und Übung füllen Antworten alle Plätze', () => {
    const k = mischen(antworten(20), [], null);
    expect(k.length).toBe(KACHELN_HOECHSTENS);
    expect(k.every((x) => x.art === 'antwort')).toBeTrue();
  });

  it('nie mehr Anregungen und Übung als Antworten; unter drei Kacheln kein Raster', () => {
    expect(mischen([], zwei, UEBEN)).toEqual([]);
    expect(mischen(antworten(1), zwei, UEBEN)).toEqual([]);
    expect(mischen(antworten(2), [], null)).toEqual([]);
    expect(mischen(antworten(2), zwei, UEBEN).map((k) => k.art)).toEqual(['antwort', 'antwort', 'anregung']);
  });

  it('bei jeder Anzahl sind alle Reihen voll und keine Kachel steht allein', () => {
    for (let n = 3; n <= KACHELN_HOECHSTENS; n++) {
      const paare = zuZweit(n);
      expect(paare % 2).withContext(`${n}`).toBe(0);
      expect((n - paare) % 3).withContext(`${n}`).toBe(0);
      expect(n - paare).withContext(`${n}`).toBeGreaterThanOrEqual(0);
    }
  });
});
