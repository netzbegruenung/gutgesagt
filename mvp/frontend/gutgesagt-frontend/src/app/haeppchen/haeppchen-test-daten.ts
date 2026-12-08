import { Haeppchen, HaeppchenInhalt, HaeppchenWoche } from '../services/haeppchen.service';

/** Testdaten fürs Kontern-Häppchen, wie der Startinhalt im Suchdienst (gekürzt). */
export const WOCHE = '2026-12-07';

export function inhalt(regel = '🌱 Sag, wofür du bist.'): HaeppchenInhalt {
  return {
    kontext: '📰 Zeitungskommentar',
    aussage: 'Die Wärmepumpe ist ein teurer Zwang.',
    antworten: [
      { text: 'Erst informieren, dann posten.', urteil: 'klingt nach Befehl' },
      { text: 'Hält warm. Mit Förderung oft billiger als Gas.', urteil: 'wirkt', mit_quelle: true },
      { text: 'Alles Mythos.', urteil: 'verteidigt nur' },
    ],
    beste: 'b',
    restsatz: null,
    regel,
    beispiel: '„Mit Wärmepumpe ist dir der Gaspreis egal.“',
    warum_begriff: 'Hoffnung statt Kritik',
    warum: 'Zeig, was man gewinnt.\n\nA klingt nach Befehl.',
    quelle: 'Cheatsheet Kommunikationspsychologie Grundlagen',
  };
}

export function woche(...arten: Haeppchen['art'][]): HaeppchenWoche {
  const liste = arten.length ? arten : (['antworten', 'nachfragen'] as Haeppchen['art'][]);
  return {
    woche: WOCHE,
    haeppchen: liste.map((art, i) => ({ woche: WOCHE, art, inhalt: i === 0 ? inhalt() : { ...inhalt(`🔧 Regel ${art}`), aussage: `Aussage ${art}` } })),
    regeln_gesamt: 6,
  };
}
