import { Beet } from '../garten/garten.service';

/**
 * „Worum geht's?“ unter der Suche der einfachen Startseite (Entwurf start-karten V1, Entscheidung
 * Maintainer 17.12.2026): fünf Themen als Kacheln mit Motiv und Name, dazu „Alle Themen“. Ein Tipp
 * sucht nach dem Namen wie eine Kachel der Gartenansicht (Treffer, darunter „Alles zum Thema“).
 */

/** Ein Thema der Reihe: Schlüssel, sichtbarer Name, Motiv unter public/ (dekorativ). */
export interface ReihenThema {
  schluessel: string;
  name: string;
  motiv: string;
}

export const THEMEN_IN_DER_REIHE = 5;

/**
 * Die feste Liste, wenn die Gartenansicht nichts liefert (Fehler, leer, älteres Backend); Namen und
 * Motive wie in app/domain/themen.json.
 */
export const STANDARD_THEMEN: readonly ReihenThema[] = [
  { schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' },
  { schluessel: 'energie-heizen', name: 'Energie und Heizen', motiv: 'themen/energie-heizen.svg' },
  { schluessel: 'migration', name: 'Migration', motiv: 'themen/migration.svg' },
  { schluessel: 'soziales', name: 'Soziales', motiv: 'themen/soziales.svg' },
  { schluessel: 'verkehr', name: 'Verkehr', motiv: 'themen/verkehr.svg' },
];

/** Drei Motive übereinander für „Alle Themen“, rein dekorativ. */
export const ALLE_THEMEN_MOTIVE: readonly string[] = ['themen/wohnen.svg', 'themen/europa.svg', 'themen/bildung.svg'];

/**
 * Die fünf Themen mit den meisten Antworten, bei Gleichstand in der Reihenfolge des Servers. Fehlen
 * Themen mit Antworten oder Motiv, füllt die feste Liste auf, ohne ein Thema doppelt zu nennen.
 */
export function themenReihe(beete: readonly Beet[] | null | undefined): ReihenThema[] {
  const mitAntworten = (beete ?? [])
    .map((beet, i) => ({ beet, i }))
    .filter(({ beet }) => beet.antworten > 0 && !!beet.motiv && !!beet.name?.trim())
    .sort((a, b) => b.beet.antworten - a.beet.antworten || a.i - b.i)
    .map(({ beet }): ReihenThema => ({ schluessel: beet.schluessel, name: beet.name.trim(), motiv: beet.motiv as string }));
  const reihe = mitAntworten.slice(0, THEMEN_IN_DER_REIHE);
  for (const t of STANDARD_THEMEN) {
    if (reihe.length >= THEMEN_IN_DER_REIHE) break;
    if (!reihe.some((r) => r.schluessel === t.schluessel)) reihe.push(t);
  }
  return reihe;
}
