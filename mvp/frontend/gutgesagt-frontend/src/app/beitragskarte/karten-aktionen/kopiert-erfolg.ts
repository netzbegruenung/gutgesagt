import type { Fassung } from '../../shared/fassung';

/**
 * Die Bestätigung im Kasten nach dem Kopieren (#785). Seit dem 14.12.2026 (Maintainer,
 * Befund M5 der Persona-Runde) nur ein Wort: Nutzung, Pflänzchen und Tonlagen-Hinweis fielen
 * weg, damit der Kasten ein Ziel hat („Gepostet?“).
 */
export const KOPIERT_KURZ = 'Kopiert.';

/** Mit mehreren Fassungen steht da, welche kopiert ist (Maintainer 22.12.2026). */
export const KOPIERT_FASSUNG: Record<Fassung, string> = {
  kurz: 'Kurzer Text kopiert',
  mittel: 'Mittlerer Text kopiert',
  lang: 'Langer Text kopiert',
};
