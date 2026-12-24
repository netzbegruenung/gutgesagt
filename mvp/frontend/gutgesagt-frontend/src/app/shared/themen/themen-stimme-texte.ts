import { Thema, ThemaZahl } from '../../services/dtos/themenDtos';

/** Der Schalter „Themen gemeinsam zuordnen“ (GLOSSARY.md). */
export const THEMEN_GEMEINSAM = 'themen_gemeinsam';

/** Sichtbare Texte von „Themen gemeinsam zuordnen“ an einer Stelle. Kein „falsch“, kein Abzug. */
export const THEMEN_STIMME_TEXTE = {
  /** Kurzer Hinweis am Knopf (Jura 23.12.2026). */
  hinweis: 'Deine Wahl speichern wir zu deinem Konto. Andere sehen sie nicht mit deinem Namen.',
  speichern: 'Wahl speichern',
  speichert: 'Speichert …',
  gespeichert: 'Gespeichert.',
  regel: 'Ein Thema gilt, sobald zwei dasselbe wählen.',
  eigene: 'Bei deiner eigenen Aussage wählen andere die Themen.',
  niemand: 'Noch hat niemand sonst gewählt.',
  andere: (andere: ThemaZahl[]) => `Andere haben gewählt: ${andere.map((t) => `${t.name} (${t.anzahl})`).join(', ')}.`,
  meine: (meine: Thema[]) => `Deine Wahl: ${meine.map((t) => t.name).join(', ')}.`,
  gilt: (themen: Thema[]) => `Jetzt gilt: ${themen.map((t) => t.name).join(', ')}.`,
  ladeFehler: 'Deine Wahl konnte nicht geladen werden.',
  nochNicht: 'Für diese Aussage gilt noch kein Thema. Ein Thema gilt, sobald zwei dasselbe wählen.',
  startkonto: 'Mit einem Startkonto speichern wir keine Themenwahl.',
  naechste: 'Nächste Aussage',
  /** Ersetzt den Leersatz der Themen-Runde: Offen können Aussagen bleiben, zu denen man schon gewählt hat. */
  rundeLeer: 'Gerade gibt es für dich nichts einzuordnen. Danke fürs Vorbeischauen!',
} as const;
