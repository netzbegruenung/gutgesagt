/**
 * Wie man einen noch offenen Meilenstein bekommt, als eine kurze Zeile unter seinem Namen
 * (Entscheidung Maintainer 14.12.2026: „Grau, mit Hinweis wie“). Ohne Stand, ohne „noch X“:
 * nur der Weg, wie ein leerer Platz im Sammelalbum. Wörter nach dem Wörterbuch
 * (scripts/sichtbare-woerter.txt). Unbekannte Kennungen bekommen keine Zeile; die Liste folgt
 * den Kennungen in backend domain/meilensteine.py (meilenstein-wege.spec.ts). Die zwei
 * Meilensteine auf dem Gerät stehen erst da, wenn erreicht, und brauchen keine Zeile.
 */
export const MEILENSTEIN_WEGE: Readonly<Record<string, string>> = {
  'einwurf-1': 'Leg ein Fundstück ab.',
  'beitrag-gehalten-1': 'Schreib deine erste Antwort.',
  'aussage-kommentiert-1': 'Antworte auf eine Aussage.',
  'bewertungen-10': 'Bewerte 10 Antworten von anderen.',
  'ausformuliert-1': 'Schreib eine Antwort zum Fundstück von jemand anderem.',
  'ausformuliert-10': 'Schreib Antworten zu 10 Fundstücken von anderen.',
  'eingeworfen-10': 'Andere schreiben Antworten zu 10 deiner Fundstücke.',
  'nutzung-1': 'Jemand nutzt eine deiner Antworten.',
  'nutzung-10': 'Deine Antworten werden 10-mal genutzt.',
  'nutzung-50': 'Deine Antworten werden 50-mal genutzt.',
  'nutzung-100': 'Deine Antworten werden 100-mal genutzt.',
  'zustimmung-1': 'Jemand stimmt einer deiner Antworten zu.',
};

export function meilensteinWeg(kennung: string): string | null {
  return MEILENSTEIN_WEGE[kennung] ?? null;
}
