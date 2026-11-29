/**
 * Laedt die Schrift, mit der die Elemente tatsaechlich gesetzt sind, bevor ein Test ihre Breite misst.
 *
 * Die Hausschriften stehen mit `font-display: swap` im CSS: Bis der Browser sie geladen hat, setzt er
 * den Text in der Ersatzschrift, und die ist in der CI breiter. Angefordert wird eine Schrift erst,
 * wenn Text in ihr gesetzt wird; laeuft ein Breitentest als erster der Suite, misst er sonst die
 * Ersatzschrift (#552, Pipeline 2172). `document.fonts.ready` hilft dabei nicht: Solange nichts
 * angefordert ist, meldet es schon „loaded“.
 *
 * Gibt fuer jedes Element zurueck, ob seine erste Schriftfamilie danach geladen ist, damit der Test
 * nicht still mit der Ersatzschrift weitermisst.
 */
export async function schriftGeladen(elemente: HTMLElement[]): Promise<boolean[]> {
  const schriften = elemente.map((element) => {
    const stil = getComputedStyle(element);
    return {
      groesse: `${stil.fontStyle} ${stil.fontWeight} ${stil.fontSize}`,
      familien: stil.fontFamily,
      text: element.textContent || undefined,
    };
  });
  await Promise.all(schriften.map((s) => document.fonts.load(`${s.groesse} ${s.familien}`, s.text)));
  return schriften.map((s) => document.fonts.check(`${s.groesse} ${s.familien.split(',')[0].trim()}`, s.text));
}
