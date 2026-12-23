import { VorgangTag } from '../../services/dtos/metricsDtos';

/** So viele Tage fasst der Satz auf der Kennzahlen-Seite zusammen. */
export const TAGE_IM_SATZ = 30;

/** Die feste Liste des Servers, in Worten. */
export const VORGANG_NAMEN: Record<string, string> = { anmeldung: 'Anmeldung mit Einladung' };

export interface VorgangZeile {
  /** Tag oder Montag der Woche, JJJJ-MM-TT. */
    ab: string;
  /** Der Tag oder die Woche ist noch nicht vorbei. */
  laeuft: boolean;
  name: string;
  angefangen: number;
  fertig: number;
}

const MS_JE_TAG = 24 * 60 * 60 * 1000;

function montag(iso: string): string {
  const tag = new Date(`${iso}T00:00:00Z`);
  return new Date(tag.getTime() - ((tag.getUTCDay() + 6) % 7) * MS_JE_TAG).toISOString().slice(0, 10);
}

/** Tage von heute zurück bis zum Montag der ältesten von ``wochen`` Kalenderwochen (UTC). */
export function tageSeitMontag(wochen: number, heute: Date): number {
  return (wochen - 1) * 7 + ((heute.getUTCDay() + 6) % 7) + 1;
}

/** Je Tag oder je Kalenderwoche (ab Montag, UTC) und Vorgang eine Zeile, die jüngste zuerst. */
export function jeZeitraum(tage: VorgangTag[], wochen: boolean, heute = new Date()): VorgangZeile[] {
  const jetzt = heute.toISOString().slice(0, 10);
  const laufend = wochen ? montag(jetzt) : jetzt;
  const zeilen = new Map<string, VorgangZeile>();
  for (const t of tage) {
    const ab = wochen ? montag(t.tag) : t.tag;
    const schluessel = `${ab} ${t.vorgang}`;
    const zeile = zeilen.get(schluessel) ?? {
      ab,
      laeuft: ab === laufend,
      name: VORGANG_NAMEN[t.vorgang] ?? t.vorgang,
      angefangen: 0,
      fertig: 0,
    };
    zeile.angefangen += t.angefangen;
    zeile.fertig += t.fertig;
    zeilen.set(schluessel, zeile);
  }
  return [...zeilen.values()].sort((a, b) => b.ab.localeCompare(a.ab));
}

/** Je Vorgang ein Satz mit beiden Zahlen. */
export function vorgaengeSatz(tage: VorgangTag[]): string {
  return Object.entries(VORGANG_NAMEN)
    .map(([vorgang, name]) => {
      const eigene = tage.filter((t) => t.vorgang === vorgang);
      const angefangen = eigene.reduce((summe, t) => summe + t.angefangen, 0);
      const fertig = eigene.reduce((summe, t) => summe + t.fertig, 0);
      if (!angefangen && !fertig) return `${name}: in den letzten ${TAGE_IM_SATZ} Tagen noch nichts gezählt.`;
      return `${name}, letzte ${TAGE_IM_SATZ} Tage: ${angefangen}-mal ohne Anmeldung geöffnet, ${fertig}-mal abgeschickt.`;
    })
    .join(' ');
}
