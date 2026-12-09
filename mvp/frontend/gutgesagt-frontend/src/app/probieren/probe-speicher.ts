import { KOMMENTAR_TEXT_MAX, TITEL_MAX } from '../shared/beitrag-grenzen';

/**
 * Der Probiermodus im Browser (Glossar „Probiermodus“, „Probe“; Jura-Akte 09.12.2026,
 * Bedingung 1): Was jemand ohne Konto ausprobiert, liegt nur im sessionStorage dieses Tabs,
 * unter einem festen Schlüssel, ohne Kennung, ohne Prüfwert und ohne Zeitpunkt. Schließt die
 * Person den Tab, ist es weg. „Verwerfen“, Veröffentlichen und Abschluss löschen den
 * Schlüssel sofort (`probeLoeschen`). An den Server geht dabei nichts.
 *
 * Gibt es den Schlüssel, ist der Probiermodus an (auch mit null Proben).
 */
export const PROBE_SCHLUESSEL = 'gutgesagt-probe';

/** Hinweis eines Einwurfs; wie im Einwurf-Formular. */
export const PROBE_HINWEIS_MAX = 5000;
/** Ein Link; länger ist kein Link mehr. */
export const PROBE_LINK_MAX = 2000;

/** Ein Kommentar zur Beispiel-Aussage, noch nicht veröffentlicht. */
export interface KommentarProbe {
  art: 'kommentar';
  titel: string;
  text: string;
}

/** Ein Einwurf, noch nicht im Fangkorb. */
export interface EinwurfProbe {
  art: 'einwurf';
  link: string;
  hinweis: string;
}

export type Probe = KommentarProbe | EinwurfProbe;
export type ProbeArt = Probe['art'];

export interface ProbeStand {
  /** Höchstens eine Probe je Art; eine neue ersetzt die alte. */
  proben: Probe[];
  /**
   * Ob die Karte „Noch nicht veröffentlicht“ oben in „Meine Probe“ steht: nach der ersten
   * abgelegten Probe (die eine automatische Einblendung, Bedingung 4) oder nach „Fertig“.
   */
  hinweis: boolean;
}

function text(wert: unknown, max: number): string | null {
  return typeof wert === 'string' ? wert.slice(0, max) : null;
}

/** Nur die bekannten Felder; was sonst im Eintrag steht, fällt weg. */
function probeAus(wert: unknown): Probe | null {
  const p = wert as Record<string, unknown> | null;
  if (!p || typeof p !== 'object') return null;
  if (p['art'] === 'kommentar') {
    const titel = text(p['titel'], TITEL_MAX);
    const inhalt = text(p['text'], KOMMENTAR_TEXT_MAX);
    return titel !== null && inhalt !== null ? { art: 'kommentar', titel, text: inhalt } : null;
  }
  if (p['art'] === 'einwurf') {
    const link = text(p['link'], PROBE_LINK_MAX);
    const hinweis = text(p['hinweis'], PROBE_HINWEIS_MAX);
    return link !== null && hinweis !== null ? { art: 'einwurf', link, hinweis } : null;
  }
  return null;
}

/** Der Stand im Tab; null, wenn kein Probiermodus läuft. Einen unlesbaren Eintrag löscht es. */
export function probeLesen(): ProbeStand | null {
  let roh: string | null;
  try {
    roh = sessionStorage.getItem(PROBE_SCHLUESSEL);
  } catch {
    return null;
  }
  if (roh === null) return null;
  try {
    const wert = JSON.parse(roh) as { proben?: unknown; hinweis?: unknown } | null;
    if (!wert || !Array.isArray(wert.proben)) throw new Error('kein Stand');
    const proben = wert.proben.map(probeAus).filter((p): p is Probe => p !== null);
    return { proben, hinweis: wert.hinweis === true };
  } catch {
    probeLoeschen();
    return null;
  }
}

export function probeSchreiben(stand: ProbeStand): void {
  try {
    sessionStorage.setItem(PROBE_SCHLUESSEL, JSON.stringify({ proben: stand.proben, hinweis: stand.hinweis }));
  } catch {
    // Ohne Speicher (privates Fenster, gesperrt) bleibt die Probe nur bis zum Neuladen.
  }
}

/** Verwerfen, Veröffentlichen, Abschluss, Einwilligung abgelehnt: der Schlüssel geht ganz. */
export function probeLoeschen(): void {
  try {
    sessionStorage.removeItem(PROBE_SCHLUESSEL);
  } catch {
    // Ohne Speicher gibt es nichts zu löschen.
  }
}
