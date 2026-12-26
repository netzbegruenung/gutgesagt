import { LEGAL_ENTITY } from '../shared/legal-entity';
import { EigenerText, TextArt } from './eigene-texte.service';

/**
 * Kennung des Wortlauts am Pflichthäkchen (services/eigene_inhalte_service.py,
 * LOESCH_FASSUNG). Ändert sich EINLEITUNG oder ZUSTIMMUNG, ändert sie sich an beiden Stellen.
 */
export const LOESCH_FASSUNG = '2026-12-24';

/**
 * Die Einleitung in drei Absätzen: was in jedem Fall wegfällt, was die Person wählt, worauf sie
 * achtet. Zusammen mit je einem Leerzeichen ergeben sie den Wortlaut der rechtlichen Einschätzung.
 */
const EINLEITUNG_ABSAETZE = [
  'Hier siehst du, was du geschrieben hast. Deine Einwürfe löschen wir in jedem Fall, samt der Sätze anderer daran.',
  'Von den Texten hier löschen wir ganz, was du anhakst. Der Rest bleibt ohne deinen Namen stehen.',
  'Ein Text kann trotzdem verraten, wer du bist, etwa durch Namen, ein Amt mit Ort, eigene Erlebnisse oder ' +
    'Kontaktdaten, und er kann zeigen, wie du politisch denkst. Nennt ein Text andere Menschen, hak ihn auch an. ' +
    'Du musst nicht wählen; dann sehen wir deine Texte selbst durch.',
] as const;

/** Wortlaut der rechtlichen Einschätzung (23.12.2026); nur mit ihr ändern. */
export const EIGENE_TEXTE = {
  titel: 'Was soll ganz weg?',
  einleitung: EINLEITUNG_ABSAETZE.join(' '),
  einleitungAbsaetze: EINLEITUNG_ABSAETZE,
  achtHinweis: 'Achte auch auf deinen Kontonamen und auf Bilder.',
  alle: 'Alle ganz löschen',
  auswahl: 'Weiter mit meiner Auswahl',
  zustimmung:
    'Ich habe meine Texte angesehen. Was ich nicht angehakt habe, soll ohne meinen Namen stehen bleiben, auch wenn ' +
    'sich daraus schließen lässt, wer ich bin und wie ich politisch denke. Darin willige ich ausdrücklich ein. Ich ' +
    `kann das jederzeit widerrufen: mit einer Nachricht an ${LEGAL_ENTITY.KONTAKT_MAIL} und dem Link oder dem Text.`,
  ohneAuswahl: 'Ohne Auswahl weiter, das Team sieht durch',
  nichtRueckholbar: 'Das lässt sich nicht rückgängig machen.',
  leer: 'Du hast keine Texte bei uns.',
} as const;

/** Abschnitte der Liste in dieser Reihenfolge. */
export const ABSCHNITTE: { arten: TextArt[]; titel: string }[] = [
  { arten: ['beitrag'], titel: 'Beiträge' },
  { arten: ['aussage'], titel: 'Aussagen' },
  { arten: ['herkunft'], titel: 'Herkünfte' },
  { arten: ['satz'], titel: 'Sätze zu Fundstücken' },
  { arten: ['uebung'], titel: 'Erschienene Übungen' },
  { arten: ['einwurf', 'einreichung'], titel: 'Wird in jedem Fall gelöscht' },
];

const TYPEN: Record<string, string> = {
  commentary: 'Antwort',
  generic_text: 'Hintergrundinfo',
  post: 'Post',
  image: 'Bild',
  statement: 'Aussage',
  reference: 'Herkunft',
  satz: 'Satz',
  uebung: 'Übung',
  einwurf: 'Fundstück',
};

export function typName(text: Pick<EigenerText, 'typ' | 'art'>): string {
  return text.art === 'einreichung' ? 'Einreichung' : (TYPEN[text.typ] ?? 'Text');
}

export function schluessel(text: { art: TextArt; id: string }): string {
  return `${text.art}:${text.id}`;
}

export function anzahlTexte(n: number): string {
  return n === 1 ? '1 Text' : `${n} Texte`;
}
