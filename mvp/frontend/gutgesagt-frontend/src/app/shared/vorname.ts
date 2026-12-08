/**
 * Der Vorname für „Danke an Anna“ (Kopier-Moment 01.12.): das erste Wort des
 * Anzeigenamens. Ein Kürzel („A.“) ist kein Vorname, und frei gewählte Namen wie „Grüne
 * Jugend Köln“ oder „OV Pankow“ auch nicht (Review #908): nur bei höchstens zwei Wörtern
 * und einem ersten Wort, das nicht ganz in Großbuchstaben steht; sonst null („Danke an die
 * Autorin“).
 */
export function vornameFuerDanke(anzeigename: string | null | undefined): string | null {
  const name = (anzeigename ?? '').trim();
  if (!name) {
    return null;
  }
  const woerter = name.split(/\s+/);
  const erstes = woerter[0] ?? '';
  const kuerzel = erstes.length < 2 || erstes.endsWith('.') || erstes === erstes.toLocaleUpperCase('de-DE');
  return woerter.length <= 2 && !kuerzel ? erstes : null;
}
