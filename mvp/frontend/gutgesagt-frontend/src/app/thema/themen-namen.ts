/**
 * Name und Motiv je Thema fuer den Seitenkopf der Themenseite: Er steht, bevor die Aussagen geladen
 * sind. Gleich mit app/domain/themen.json im Suchdienst, geprueft in scripts/tests/test_themen_namen.py.
 */
export const THEMEN_NAMEN: Readonly<Record<string, { name: string; motiv: string }>> = {
  'klima': { name: 'Klima', motiv: 'themen/klima.svg' },
  'energie-heizen': { name: 'Energie und Heizen', motiv: 'themen/energie-heizen.svg' },
  'verkehr': { name: 'Verkehr', motiv: 'themen/verkehr.svg' },
  'landwirtschaft-ernaehrung': { name: 'Landwirtschaft und Ernährung', motiv: 'themen/landwirtschaft-ernaehrung.svg' },
  'natur-umwelt': { name: 'Natur und Umwelt', motiv: 'themen/natur-umwelt.svg' },
  'wirtschaft-arbeit': { name: 'Wirtschaft und Arbeit', motiv: 'themen/wirtschaft-arbeit.svg' },
  'haushalt-steuern': { name: 'Haushalt und Steuern', motiv: 'themen/haushalt-steuern.svg' },
  'soziales': { name: 'Soziales', motiv: 'themen/soziales.svg' },
  'wohnen': { name: 'Wohnen', motiv: 'themen/wohnen.svg' },
  'gesundheit': { name: 'Gesundheit', motiv: 'themen/gesundheit.svg' },
  'bildung': { name: 'Bildung', motiv: 'themen/bildung.svg' },
  'digitales': { name: 'Digitales', motiv: 'themen/digitales.svg' },
  'migration': { name: 'Migration', motiv: 'themen/migration.svg' },
  'demokratie-freiheit': { name: 'Demokratie und Freiheit', motiv: 'themen/demokratie-freiheit.svg' },
  'extremismus': { name: 'Extremismus', motiv: 'themen/extremismus.svg' },
  'europa': { name: 'Europa', motiv: 'themen/europa.svg' },
  'frieden-sicherheit': { name: 'Frieden und Sicherheit', motiv: 'themen/frieden-sicherheit.svg' },
  'stadt-land': { name: 'Stadt und Land', motiv: 'themen/stadt-land.svg' },
  'gleichstellung-vielfalt': { name: 'Gleichstellung und Vielfalt', motiv: 'themen/gleichstellung-vielfalt.svg' },
};
