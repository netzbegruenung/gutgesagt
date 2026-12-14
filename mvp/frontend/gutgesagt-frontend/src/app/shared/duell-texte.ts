/**
 * Texte zum Duell der Woche (Schalter `team_duelle`, ADR 0004, Ergänzung 10.12.2026; Glossar
 * „Duell der Woche“, „Wimpel“, „Bestmarke“). Nie „verloren“, kein Countdown: Wer hinten lag,
 * liest zuerst, was beide zusammen geschafft haben. Den Wortlaut der Einwilligung liefert der
 * Server (von Jura geprüft am 10.12.2026), er steht hier nicht.
 */

export const DUELL_TITEL = 'Duell der Woche';
export const DUELL_NEU = 'Neu: Duell der Woche';
export const DUELL_ERKLAERUNG =
  'Zwei ähnlich große Teams, dieselbe Liste von Aussagen ohne Antwort. Schafft ihr sie zusammen, gewinnen beide.';
export const DUELL_WARTET = 'Euer Team ist ab Montag dabei, sobald genug mitmachen.';
export const DUELL_OHNE = 'Du bist ohne Duell dabei.';
export const DUELL_DOCH = 'Doch mitmachen';
export const DUELL_ZURUECK = 'Ohne Duell weiter';
/** Ein gespeichertes Ja, obwohl das Duell gerade nicht erscheint (Schalter aus, „nicht ins Duell“, andere Saison). */
export const DUELL_JA_GESPEICHERT = 'Du hast dem Duell der Woche zugestimmt.';
/** Während der Woche statt Paarung und Balken (13.12.2026: nur das Ergebnis der Vorwoche). */
export const DUELL_ERGEBNIS_KOMMT = 'Euer Ergebnis dieser Woche steht ab Montag hier.';
export const DUELL_LETZTE_WOCHE = 'Letzte Woche';

/** Was beide Teams in der vorigen Woche zusammen geschafft haben. */
export function duellZusammen(beantwortet: number, liste: number): string {
  return `Zusammen ${beantwortet} von ${liste} beantwortet`;
}

export function duellDoppelsieg(liste: number): string {
  return `Doppelsieg: zusammen alle ${liste} beantwortet!`;
}

/** Wer nach Wochenende vorn lag, je Mitglied gerechnet; ohne Wertung des anderen Teams. */
export function duellVorn(
  vorn: 'wir' | 'partner' | 'gleichauf' | null | undefined,
  abstand: 'knapp' | 'deutlich' | null | undefined,
  partner: string,
): string | null {
  const wie = abstand === 'deutlich' ? 'deutlich' : 'knapp';
  switch (vorn) {
    case 'wir':
      return `Je Mitglied lagt ihr ${wie} vorn.`;
    case 'partner':
      return `Diesmal lag ${partner} ${wie} vorn, je Mitglied gerechnet.`;
    case 'gleichauf':
      return `Je Mitglied gleichauf mit ${partner}.`;
    default:
      return null;
  }
}

export function duellWimpel(anzahl: number): string {
  return anzahl === 1 ? '1 Wimpel diese Saison' : `${anzahl} Wimpel diese Saison`;
}

/** Die fünf Stufen der Bestmarke (ab 0,5, 1, 2, 4 und 7 je Mitglied; GLOSSARY.md „Bestmarke“), Zahlen stehen nie da. */
export const BESTMARKE_STUFEN: ReadonlyArray<{ zeichen: string; name: string }> = [
  { zeichen: '🌱', name: 'Keim' },
  { zeichen: '🌿', name: 'Spross' },
  { zeichen: '🪴', name: 'Busch' },
  { zeichen: '🌳', name: 'Baum' },
  { zeichen: '🌲', name: 'Wald' },
];

/** Stufe 1 bis 5; sonst null. */
export function bestmarkeName(stufe: number): string | null {
  return BESTMARKE_STUFEN[stufe - 1]?.name ?? null;
}

/** Noch keine Stufe: statt „Eure Bestmarke“ über den grauen Plätzen (14.12.2026). */
export const BESTMARKE_SAMMELN = 'Bestmarke zum Sammeln';

/** Unter den offenen Stufen: wie man die nächste bekommt, ohne Stand und ohne Zahl (14.12.2026). */
export const BESTMARKE_WEG = 'Was eure Antworten bei anderen bewirken, bringt die nächste Stufe.';

export function bestmarkeNeu(stufe: number): string {
  return `Neue Bestmarke: ${bestmarkeName(stufe) ?? ''}!`;
}

export function bestmarkeStand(stufe: number): string {
  return `Eure Bestmarke: ${bestmarkeName(stufe) ?? ''}`;
}
