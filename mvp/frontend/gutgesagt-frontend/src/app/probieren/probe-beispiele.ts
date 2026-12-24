/**
 * Erfundene Beispieldaten für den Probiermodus (Jura-Akte 09.12.2026, Bedingung 2): Der
 * Probiermodus zeigt nur, was Besucher:innen heute schon sehen dürfen, und lädt dafür nichts
 * vom Server. Keine Namen, keine Sätze aus dem echten Fangkorb; jede Karte trägt die Marke
 * „Beispiel“. Die Texte sind erfunden und gehören niemandem.
 */

/** Die Aussage, auf die der Probe-Kommentar antwortet. */
export const BEISPIEL_AUSSAGE = 'Die Wärmepumpe ist ein teurer Zwang. Im Altbau frierst du damit.';

export interface BeispielKarte {
  id: string;
  emoji: string;
  titel: string;
  text: string;
  /** Güte fürs Siegel (1–10), wie bei echten Karten */
  guete: number;
}

/** Karten zum Abstimmen: Beiträge, wie es sie öffentlich gibt, ohne Namen. */
export const BEISPIEL_KARTEN: readonly BeispielKarte[] = [
  {
    id: 'b1',
    emoji: 'antwort',
    titel: 'Leiser, sicherer, kaum langsamer',
    text: 'In der Stadt fährst du selten schneller als 30. Dafür wird es leiser, und Kinder kommen sicherer zur Schule.',
    guete: 8,
  },
  {
    id: 'b2',
    emoji: 'antwort',
    titel: 'Jeder Streifen ist ein Trittstein',
    text: 'Ein Blühstreifen allein rettet nichts. Viele zusammen bilden Trittsteine von Wiese zu Wiese.',
    guete: 7,
  },
];

/** Der Beispiel-Fangkorb: Einwürfe ohne Namen, nur Link und Hinweis. */
export const BEISPIEL_FANGKORB: readonly BeispielKarte[] = [
  { id: 'f1', emoji: '🎬', titel: 'Radweg statt Parkplätze, ein Jahr später', text: 'example.org/radweg-ein-jahr', guete: 6 },
  { id: 'f2', emoji: '📊', titel: 'So viel Fläche braucht ein Parkplatz', text: 'example.org/flaeche-parkplatz', guete: 6 },
];

export interface HaeppchenWahl {
  buchstabe: 'A' | 'B' | 'C';
  text: string;
  wirkt: boolean;
}

/** Ein Kontern-Häppchen zum Üben: eine Aussage, drei Antworten, eine wirkt. */
export const BEISPIEL_HAEPPCHEN: readonly HaeppchenWahl[] = [
  { buchstabe: 'A', text: '„Erst informieren, dann posten. Schon mal was von Förderung gehört?“', wirkt: false },
  { buchstabe: 'B', text: '„Wärmepumpe im Altbau? Hält warm. Mit Förderung oft billiger als Gas.“', wirkt: true },
  { buchstabe: 'C', text: '„Nein, das ist kein Zwang, und frieren tut da keiner. Alles Mythos.“', wirkt: false },
];

/** Warum B wirkt: drei Merkmale, ohne Erklärsatz. */
export const HAEPPCHEN_MERKMALE: readonly string[] = ['kurz', 'mit Beleg', 'ohne Vorwurf'];

/**
 * „So liest Gut gesagt gegen“ (Entscheidung Sebastian 09.12.: Beispieltext gegenlesen; Jura
 * Bedingung 3): ein fester Text mit festem Ergebnis. Der eigene Text geht nicht an
 * `/api/v1/gegenlesen`, das gibt es erst mit Konto.
 */
export const GEGENLESEN_BEISPIEL = {
  text: 'Verstehe ich. Laut Verbraucherzentrale läuft die Wärmepumpe in vielen Altbauten gut. Schon mal nachgerechnet?',
  regeln: [
    { name: 'Verständnis zuerst', erfuellt: true },
    { name: 'Beleg', erfuellt: true },
    { name: 'Frage am Schluss', erfuellt: true },
  ],
} as const;
