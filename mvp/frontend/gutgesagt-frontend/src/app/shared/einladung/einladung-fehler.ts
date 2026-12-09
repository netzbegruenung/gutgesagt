import { EINLADUNG_EINLOESUNGEN_MAX, EINLADUNG_GUELTIG_TAGE_MAX, EINLADUNG_NOTIZ_MAX } from './einladung.service';

/** Was HttpClient bei einem Fehler liefert, soweit es hier zählt. */
export interface Antwortfehler {
  status?: number;
  error?: { detail?: unknown } | null;
}

/** Feste Sätze je Feld, wie api/v1/einladung_eingabefehler.py sie schickt. */
const FELD_SAETZE: Record<string, string> = {
  erlaubte_einloesungen: `Erlaubte Einlösungen: eine ganze Zahl von 1 bis ${EINLADUNG_EINLOESUNGEN_MAX}.`,
  gueltig_bis: `Gültig bis: ein Tag von heute bis höchstens ${EINLADUNG_GUELTIG_TAGE_MAX} Tage voraus (nach UTC).`,
  notiz: `Notiz: nicht leer, höchstens ${EINLADUNG_NOTIZ_MAX} Zeichen.`,
};

/**
 * Eine 422-Liste (pydantic) als Satz, falls ein Server ohne Satz antwortet: je Feld der feste
 * Satz, sonst der Feldname. Nie der eingegebene Wert.
 */
function listeAlsSatz(liste: unknown[]): string {
  const saetze = liste.map((eintrag) => {
    const loc = (eintrag as { loc?: unknown })?.loc;
    const feld = Array.isArray(loc) ? loc.find((t) => typeof t === 'string' && t !== 'body') : undefined;
    if (typeof feld === 'string') {
      return FELD_SAETZE[feld] ?? `Feld „${feld}“ ist ungültig.`;
    }
    return 'Die Eingabe ist ungültig.';
  });
  return [...new Set(saetze)].join(' ');
}

/**
 * Der Grund zu einem gescheiterten Aufruf der Einladungsverwaltung, oder null. 422: der Satz
 * des Servers (oder die Liste als Satz). Sonst ein kurzer Hinweis mit Status, damit sich
 * fehlende Adminrechte, ein nicht erreichbarer Server und ein Serverfehler unterscheiden lassen.
 */
export function einladungFehlerGrund(fehler: Antwortfehler | null | undefined): string | null {
  const status = fehler?.status;
  const detail = fehler?.error?.detail;
  if (status === 422) {
    if (typeof detail === 'string' && detail.trim()) {
      return detail;
    }
    return Array.isArray(detail) && detail.length ? listeAlsSatz(detail) : null;
  }
  if (status === 403) {
    return 'Der Server sieht keine Adminrechte (403). Bitte abmelden und neu anmelden.';
  }
  if (status === 0 || status === 502 || status === 503 || status === 504) {
    return `Der Server war gerade nicht erreichbar (${status || 'keine Antwort'}). Bitte gleich noch einmal versuchen.`;
  }
  return typeof status === 'number' && status >= 400 ? `(Status ${status})` : null;
}
