import { Buchstabe, HAEPPCHEN_ARTEN, HaeppchenArt } from '../services/haeppchen.service';

/**
 * Reihenfolge der drei Antworten in der Anzeige (UX-Rundgang 08.12.2026: in den Vorlagen
 * war immer B die beste). Fest je Woche und Art, damit „Später“ und ein Neuladen dieselbe
 * Reihe zeigen, und in einer Woche je Art verschieden: Die Art verschiebt die Reihe um eine
 * Stelle, die Woche bestimmt Start und Richtung. Die Buchstaben A bis C vergibt die Anzeige
 * nach der Stelle; der Inhalt behält seine Schlüssel a bis c.
 */
export function reihenfolge(woche: string, art: HaeppchenArt): Buchstabe[] {
  let h = 0;
  for (const z of woche) {
    h = (h * 31 + z.charCodeAt(0)) % 9973;
  }
  const versatz = (h + Math.max(0, (HAEPPCHEN_ARTEN as readonly string[]).indexOf(art))) % 3;
  const basis: Buchstabe[] = ['a', 'b', 'c'];
  const reihe = [...basis.slice(versatz), ...basis.slice(0, versatz)];
  return h % 2 === 0 ? reihe : reihe.reverse();
}
