/**
 * Eigenfarbe je Thema für den Schein der Themenkacheln im Dunkelmodus (Sebastian 22.12.2026: jedes
 * Element glüht in seiner Eigenfarbe), nach der Hauptfarbe des Motivs in public/themen. Reine Zierde.
 */
const THEMEN_FARBEN: Readonly<Record<string, string>> = {
  klima: '#ff5046',
  'energie-heizen': '#ff8c28',
  migration: '#1eaaff',
  verkehr: '#5aff96',
  'natur-umwelt': '#5fc45a',
  'landwirtschaft-ernaehrung': '#f9c23c',
  wohnen: '#ff6b5e',
  'stadt-land': '#f3a07b',
  gesundheit: '#4fb4ff',
  soziales: '#ffb02e',
  'wirtschaft-arbeit': '#c79a86',
  'haushalt-steuern': '#f9c23c',
  'demokratie-freiheit': '#c9b2ff',
  'frieden-sicherheit': '#7fcf6a',
  'gleichstellung-vielfalt': '#b48cf0',
  bildung: '#f0508a',
  digitales: '#26c9fc',
  europa: '#6f93ff',
  extremismus: '#8fcfff',
};

/** Neue und seltene Themen glühen im Neongelb der Marke. */
const OHNE_EIGENE = '#f6ff7c';

export function themaFarbe(schluessel: string): string {
  return THEMEN_FARBEN[schluessel] ?? OHNE_EIGENE;
}
