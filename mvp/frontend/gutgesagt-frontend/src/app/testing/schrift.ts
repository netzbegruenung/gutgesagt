/**
 * Laedt die Schrift, mit der die Elemente tatsaechlich gesetzt sind, bevor ein Test ihre Breite misst.
 *
 * Die Hausschriften stehen mit `font-display: swap` im CSS: Bis der Browser sie geladen hat, setzt er
 * den Text in der Ersatzschrift, und die ist in der CI breiter. Angefordert wird eine Schrift erst,
 * wenn Text in ihr gesetzt wird; laeuft ein Breitentest als erster der Suite, misst er sonst die
 * Ersatzschrift (#552, Pipeline 2172). `document.fonts.ready` hilft dabei nicht: Solange nichts
 * angefordert ist, meldet es schon „loaded“.
 *
 * Gibt die Texte der Elemente zurueck, deren erste Schriftfamilie danach nicht geladen ist (keine
 * passende `@font-face`-Regel, Text ausserhalb ihres `unicode-range`), damit der Test nicht still mit
 * der Ersatzschrift weitermisst. Laedt die Datei nicht, lehnt schon `document.fonts.load` ab.
 */
export async function schriftFehlt(elemente: HTMLElement[]): Promise<string[]> {
  const fehlend = await Promise.all(
    elemente.map(async (element) => {
      const stil = getComputedStyle(element);
      const text = element.textContent || undefined;
      const erste = stil.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '');
      const schnitte = await document.fonts.load(`${stil.fontStyle} ${stil.fontWeight} ${stil.fontSize} ${stil.fontFamily}`, text);
      const geladen = schnitte.some((s) => s.family.replace(/^["']|["']$/g, '') === erste && s.status === 'loaded');
      return geladen ? null : `${text ?? ''} (${erste})`;
    }),
  );
  return fehlend.filter((f): f is string => f !== null);
}
