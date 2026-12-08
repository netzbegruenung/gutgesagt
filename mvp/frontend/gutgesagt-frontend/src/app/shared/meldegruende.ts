/**
 * Meldegruende (Glossar „Meldegrund“): eine Liste fuer Meldedialog, Admin-Ansicht
 * und Hilfe. Die Werte sind dieselben wie in `domain/models/meldegrund.py` im
 * Suchdienst; gespeicherte Meldungen tragen sie, deshalb nie umbenennen.
 */
export type MeldegrundWert =
  | 'spam'
  | 'inappropriate'
  | 'fabricated_or_false'
  | 'duplicate'
  | 'illegal_content'
  | 'original_illegal'
  | 'other';

export interface Meldegrund {
  value: MeldegrundWert;
  label: string;
}

/** Erfundene Erlebnisse oder Zahlen nennt docs/VISION.md ausdruecklich als Meldegrund (#423). */
export const ERFUNDEN_ODER_FALSCH: Meldegrund = {
  value: 'fabricated_or_false',
  label: 'Erfunden oder sachlich falsch',
};

/**
 * Der Post verlinkt einen rechtswidrigen oder unbefugt veröffentlichten Inhalt
 * (Anregungen #804, Jura-Ampel 09.12.2026); wie beim rechtswidrigen Inhalt mit Begründung.
 */
export const ORIGINAL_RECHTSWIDRIG: Meldegrund = {
  value: 'original_illegal',
  label: 'Original ist rechtswidrig',
};

export const MELDEGRUENDE: readonly Meldegrund[] = [
  { value: 'spam', label: 'Spam oder unerwünschte Werbung' },
  { value: 'inappropriate', label: 'Unangemessener Inhalt' },
  ERFUNDEN_ODER_FALSCH,
  { value: 'duplicate', label: 'Dublette' },
  { value: 'illegal_content', label: 'Rechtswidriger Inhalt' },
  ORIGINAL_RECHTSWIDRIG,
  { value: 'other', label: 'Andere' },
];

/**
 * Die Gründe, die der Meldedialog für einen Beitragstyp anbietet: „Original ist
 * rechtswidrig“ nur an einem Post, der ein Original verlinkt (Anregungen #804).
 */
export function meldegruendeFuer(contentType: string): readonly Meldegrund[] {
  return contentType === 'post' ? MELDEGRUENDE : MELDEGRUENDE.filter((grund) => grund !== ORIGINAL_RECHTSWIDRIG);
}

/**
 * Bei rechtswidrigem Inhalt verlangt Art. 16 Abs. 2 lit. a DSA eine begruendete
 * Erlaeuterung (#438); der Suchdienst prueft dasselbe.
 */
export function brauchtBegruendung(value: MeldegrundWert): boolean {
  return value === 'illegal_content' || value === 'original_illegal';
}

/** Die Beschriftung eines Meldegrunds; ein unbekannter Wert bleibt, wie er ist. */
export function meldegrundLabel(value: string): string {
  return MELDEGRUENDE.find((grund) => grund.value === value)?.label ?? value;
}
