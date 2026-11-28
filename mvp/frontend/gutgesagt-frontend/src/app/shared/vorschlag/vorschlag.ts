/**
 * Vorbelegen im Fangkorb-Ablauf (Entscheidung 28.11.2026): Jede Stufe beginnt mit dem Text
 * der vorigen, damit niemand fast dasselbe noch einmal tippt und kein leeres Feld bremst.
 * Der Hinweis des Einwurfs wird Vorschlag fuer den Satz, der Satz Vorschlag fuer den Titel.
 * Ein Vorschlag ist sichtbar als solcher markiert und wird nie still gespeichert.
 */

const URL_MUSTER_GLOBAL = /https?:\/\/\S+/gi;

/** Satzende: Punkt, Ausrufe- oder Fragezeichen (auch mehrere), danach Leerraum oder Schluss. */
const SATZENDE = /[.!?…]+(?=\s|$)/;

/**
 * Der Vorschlag fuer den Satz aus dem Hinweis eines Einwurfs: ohne Links, Leerraum
 * zusammengefasst. Passt der ganze Hinweis nicht in ``limit``, sein erster Satz; passt auch
 * der nicht, kein Vorschlag (''). Ohne Hinweis ebenfalls ''.
 */
export function satzVorschlagAusHinweis(hinweis: string | null | undefined, limit: number): string {
  const text = (hinweis ?? '').replace(URL_MUSTER_GLOBAL, ' ').replace(/\s+/g, ' ').trim();
  if (!text) {
    return '';
  }
  if (text.length <= limit) {
    return text;
  }
  const ende = SATZENDE.exec(text);
  const erster = ende ? text.slice(0, ende.index + ende[0].length).trim() : '';
  return erster && erster.length <= limit ? erster : '';
}

/** Woraus ein Vorschlag stammt; steht in der Zeile unter dem Feld. */
export type VorschlagQuelle = 'hinweis' | 'satz';

export const VORSCHLAG_TEXTE: Record<VorschlagQuelle, string> = {
  hinweis: 'Vorschlag aus dem Hinweis – passe ihn an.',
  satz: 'Vorschlag aus dem Satz – passe ihn an.',
};
