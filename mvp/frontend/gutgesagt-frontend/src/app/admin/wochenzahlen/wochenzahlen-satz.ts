import { Wochenzahl } from '../../services/dtos/metricsDtos';
import { tagKurz } from '../bilanz/bilanz-auswertung';

const ARTEN: { feld: 'beitraege' | 'einwuerfe' | 'saetze' | 'haeppchen'; name: string }[] = [
  { feld: 'beitraege', name: 'Beiträge' },
  { feld: 'einwuerfe', name: 'Einwürfe' },
  { feld: 'saetze', name: 'Sätze' },
  { feld: 'haeppchen', name: 'geübte Häppchen' },
];

/**
 * Die letzte volle Woche in Zahlen und, wo es im Vergleich zur Woche davor am stärksten
 * zurückging. ``wochen``: die laufende zuerst, wie der Server sie liefert.
 */
export function wochenSatz(wochen: Wochenzahl[]): string {
  const [letzte, davor] = wochen.filter((w) => !w.laeuft);
  if (!letzte) return 'Noch keine volle Woche.';
  const zahlen = ARTEN.map((a) => `${letzte[a.feld]} ${a.name}`).join(', ');
  const satz = `Letzte volle Woche (ab ${tagKurz(letzte.woche_ab)}): ${zahlen}.`;
  if (!davor) return satz;
  const luecke = ARTEN.map((a) => ({ name: a.name, weniger: davor[a.feld] - letzte[a.feld] })).sort(
    (x, y) => y.weniger - x.weniger,
  )[0];
  return luecke.weniger > 0
    ? `${satz} Größte Lücke: ${luecke.name}, ${luecke.weniger} weniger als in der Woche davor.`
    : `${satz} Nichts ging gegenüber der Woche davor zurück.`;
}
