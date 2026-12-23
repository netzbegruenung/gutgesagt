import { Einwurf } from '../services/einwurf.service';
import { Thema } from '../services/dtos/themenDtos';

/**
 * Die Themen, die in den geladenen Funden vorkommen, häufigste zuerst, bei Gleichstand nach Name.
 * Gewählte bleiben immer dabei, auch wenn gerade kein Fund sie trägt.
 */
export function themenDerFunde(einwuerfe: readonly Einwurf[], gewaehlt: readonly string[] = []): Thema[] {
  const zaehler = new Map<string, { thema: Thema; anzahl: number }>();
  for (const einwurf of einwuerfe) {
    for (const thema of einwurf.themen ?? []) {
      const eintrag = zaehler.get(thema.schluessel) ?? { thema, anzahl: 0 };
      eintrag.anzahl++;
      zaehler.set(thema.schluessel, eintrag);
    }
  }
  for (const schluessel of gewaehlt) {
    if (!zaehler.has(schluessel)) {
      zaehler.set(schluessel, { thema: { schluessel, name: schluessel }, anzahl: 0 });
    }
  }
  return [...zaehler.values()]
    .sort((a, b) => b.anzahl - a.anzahl || a.thema.name.localeCompare(b.thema.name, 'de'))
    .map((eintrag) => eintrag.thema);
}
