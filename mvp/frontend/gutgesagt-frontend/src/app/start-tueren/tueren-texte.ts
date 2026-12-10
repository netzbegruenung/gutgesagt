import { HaeppchenArt } from '../services/haeppchen.service';
import { SPIEL_ZEICHEN } from '../haeppchen/haeppchen-texte';

/**
 * Alle sichtbaren Texte der zwei Türen oben auf der Startseite (Klickdummy „Zwei Türen“, V4,
 * Entscheidung Maintainer 09.12.2026): Icons und zwei, drei Wörter statt Sätzen.
 */

/** Bereichsnamen seit „Startseite mobil ruhig“ (A1, Entscheidung Maintainer 10.12.2026): „Üben“ mit Unterzeile. */
export const SPIELEN = 'Üben';
export const SPIELEN_UNTER = '1 Minute am Tag';
export const SPIELEN_UNTER_ANONYM = '1 Minute am Tag, ohne Konto';
export const MASCHE_DER_WOCHE = 'Masche der Woche';
export const LOS = `${SPIEL_ZEICHEN} Los geht’s`;
export const GESCHAFFT = 'Diese Woche geschafft';
export const NEUES_AB_MONTAG = 'Neues Häppchen ab Montag';
export const KONTER_PROBE = 'Konter-Probe';
/** Nutzung, nicht Wirkung (Review 09.12.2026, wie auf der Seite Konter-Probe) */
export const KONTER_PROBE_FRAGE = 'Welche nehmen die meisten?';
export const KONTER_PROBE_KNOPF = `${SPIEL_ZEICHEN} Mitspielen`;

/** Die drei Arten mit Symbol, wie auf der Merkkarte des Häppchens. */
export const ART_KURZ: Record<HaeppchenArt, { symbol: string; name: string }> = {
  antworten: { symbol: '💬', name: 'Antworten' },
  nachfragen: { symbol: '❓', name: 'Nachfragen' },
  einladen: { symbol: '🤝', name: 'Einladen' },
};

/** „🎯 Weiter: 🤝 Einladen“: die nächste offene Art dieser Woche. */
export function weiterKnopf(art: HaeppchenArt): string {
  return `${SPIEL_ZEICHEN} Weiter: ${ART_KURZ[art].symbol} ${ART_KURZ[art].name}`;
}

/** Für Screenreader statt der Häkchen. */
export function wocheLaut(geschafft: number, von: number): string {
  return `Diese Woche ${geschafft} von ${von} geschafft`;
}

export function spickzettelZahl(n: number): string {
  return `${n} im Spickzettel`;
}

// --- Wochen-Serie (Schalter wochen_serie, ADR 0004, Ergänzung 09.12.2026) ---
// Ohne Verlust- oder Countdown-Texte: nie „Serie in Gefahr“, nie „noch N Tage“.

export function serieZahl(n: number): string {
  return `${n} ${n === 1 ? 'Woche' : 'Wochen'} in Folge`;
}
export const NEUE_SERIE = 'Neue Serie';
export function rekord(n: number): string {
  return `Rekord ${n}`;
}
export const PAUSE_GENUTZT = 'Pause genutzt';
export const SERIE_GRUPPE = 'Deine Wochen-Serie';
const WOCHE_LAUT = { ja: 'gespielt', pause: 'Pause', nein: 'nicht gespielt', offen: 'diese Woche offen' } as const;
export function serieWochenLaut(wochen: readonly (keyof typeof WOCHE_LAUT)[]): string {
  const liste = wochen.map((w) => WOCHE_LAUT[w]).join(', ');
  // Die Punkte beginnen mit dem ersten Häppchen: anfangs weniger als acht
  return wochen.length === 1 ? `Diese Woche: ${liste}` : `Letzte ${wochen.length} Wochen: ${liste}`;
}

// --- Tür „Antwort finden“ (bis 10.12.2026 „Spruch kontern“) ---

export const KONTERN = 'Antwort finden';
export function antwortenParat(n: number, neu: number | null = null): string {
  const bestand = `${n.toLocaleString('de-DE')} Antworten parat`;
  return neu ? `${bestand} · +${neu.toLocaleString('de-DE')} diese Woche` : bestand;
}
/** Ohne Bestandszahl (zu wenig, Fehler oder noch keine Antwort) */
export const KONTERN_UNTER = 'Antworten aus der Community';
