import { BraunbrockenWeg, Einwurf } from '../services/einwurf.service';
import { FundArt } from '../shared/stufen-bild/stufen-bild';

/**
 * Braunbrocken (Fundstück-Woche, GLOSSARY.md „Braunbrocken“, „Braunbrocken-Weg“): Texte, Icons
 * und Links an einer Stelle, ohne Angular. Kurz nach Entwurf 2 („Dumb it down“, Sebastian
 * 17.12.2026: „A ⭐ Ja, mit Kurzfassung“).
 */

/** Die Art eines Einwurfs; ältere Antworten ohne Feld sind Goldnuggets. */
export function artDesEinwurfs(einwurf: Pick<Einwurf, 'art'> | null | undefined): FundArt {
  return einwurf?.art === 'braun' ? 'braun' : 'gold';
}

export interface WegAnzeige {
  emoji: string;
  name: string;
}

/** Icon und Wort je Weg, in der Reihenfolge von „Andere Wege“. */
export const WEGE: Readonly<Record<BraunbrockenWeg, WegAnzeige>> = {
  uebertoenen: { emoji: '📣', name: 'Übertönen' },
  antworten: { emoji: '💬', name: 'Antworten' },
  ignorieren: { emoji: '🙈', name: 'Ignorieren' },
  melden: { emoji: '🚩', name: 'Melden' },
  anzeigen: { emoji: '⚖️', name: 'Anzeigen' },
};

export const WEG_REIHENFOLGE: readonly BraunbrockenWeg[] = ['uebertoenen', 'antworten', 'ignorieren', 'melden', 'anzeigen'];

/** Die anderen vier Wege, ohne den empfohlenen. */
export function andereWege(empfohlen: BraunbrockenWeg | null): BraunbrockenWeg[] {
  return WEG_REIHENFOLGE.filter((weg) => weg !== empfohlen);
}

export const BRAUN_TEXTE = {
  /** Beim Ablegen: die Wahl der Art, zwei Bildknöpfe. */
  artFrage: 'Was hast du gefunden?',
  gut: 'Gut',
  mist: 'Mist',
  /** Platzhalter im Hinweisfeld: die Bitte, keine Namen Dritter zu nennen. */
  ohneNamen: 'Was steht da? Bitte ohne Namen.',
  zeigen: 'Zeigen',
  verdecktName: 'Zitat verdeckt',
  vorschlag: 'Vorschlag',
  andereWege: 'Andere Wege',
  /** Sebastians Kurzfassung (17.12.2026) statt des langen Tipps. */
  uebertoenenTipp: 'Eigener Kommentar, nicht an die Person. Gute liken.',
  keineAntworten: 'Dazu gibt es noch keine Antwort.',
  kopieren: 'Kopieren',
  kopiert: 'Kopiert',
  ignoriert: 'Gute Entscheidung – Trolle wachsen mit Aufmerksamkeit.',
  naechster: 'Nächster Fund',
  screenshot: 'Erst Screenshot mit Datum und Link sichern.',
  soGehts: 'So geht’s',
  nichtsWeiter: 'Gut gesagt schickt nichts weiter.',
  /** Jura 17.12.2026 (Frage 5, RDG): beim Melden und Anzeigen. */
  keineRechtsberatung: 'Allgemeine Hinweise, keine Rechtsberatung.',
  /** Statt einer Bewertung: die Entscheidung bleibt bei der Person (Jura 17.12.2026, Frage 5). */
  wennNoetig: 'Du kannst melden oder Anzeige erstatten, wenn du das für nötig hältst.',
  aussageName: 'Die Aussage',
  /** Jura 17.12.2026: kein Zitat vorbelegt, die Aussage in eigenen Worten. */
  aussageFrage: 'Was wird hier behauptet? Schreib es als Aussage, in deinen Worten, ohne Namen.',
  aussageKnopf: 'Antwort anfragen',
  /** Erscheint erst nach der Prüfzeit wie der Satz-Feed, nicht sofort. */
  aussageFertig: 'Danke! Nach einer Prüfzeit steht sie bei „Hier fehlt eine Antwort“.',
  aussageAnsehen: 'Ansehen',
  laden: 'Einen Moment …',
  fehler: 'Das ging gerade nicht. Versuch es gleich noch einmal.',
  zurueck: 'Andere Wege',
} as const;

/** Kurzanleitung Melden bzw. Anzeigen, zugeklappt hinter „So geht’s“. */
export const MELDEN_SCHRITTE: readonly string[] = [
  BRAUN_TEXTE.wennNoetig,
  'Screenshot mit Datum, Uhrzeit und Link machen.',
  'Beim Beitrag „Melden“ wählen und den Grund angeben.',
  'Nicht antworten, nicht teilen.',
];

export const ANZEIGEN_SCHRITTE: readonly string[] = [
  BRAUN_TEXTE.wennNoetig,
  'Screenshot mit Datum, Uhrzeit und Link machen.',
  'Bei der Online-Wache deines Landes anzeigen oder HateAid fragen.',
  'Den Beitrag zusätzlich beim Netzwerk melden.',
];

export interface RausLink {
  emoji: string;
  text: string;
  href: string;
}

/**
 * Wegweiser nach außen. Gut gesagt schickt nichts weiter, es öffnet nur die Seite. Die
 * Online-Wachen sind Ländersache; polizei.de führt zu allen.
 */
export const ONLINE_WACHE: RausLink = {
  emoji: '⚖️',
  text: 'Online-Wache',
  href: 'https://www.polizei.de/Polizei/DE/Einrichtungen/Onlinewache/onlinewache_node.html',
};

export const HATEAID: RausLink = {
  emoji: '⚖️',
  text: 'HateAid',
  href: 'https://hateaid.org/betroffenenberatung/',
};

/** Ohne bekanntes Netzwerk: die Internet-Beschwerdestelle von eco und FSM. */
export const BESCHWERDESTELLE: RausLink = {
  emoji: '🚩',
  text: 'Bei der Beschwerdestelle melden',
  href: 'https://www.internet-beschwerdestelle.de/',
};

/** Die Hilfeseiten der Netzwerke zum Melden, nach der Domain des Links. */
const NETZWERKE: readonly { domains: readonly string[]; name: string; href: string }[] = [
  { domains: ['facebook.com', 'fb.com', 'fb.watch'], name: 'Facebook', href: 'https://www.facebook.com/help/1380418588640631' },
  { domains: ['instagram.com'], name: 'Instagram', href: 'https://help.instagram.com/192435014247952' },
  { domains: ['x.com', 'twitter.com'], name: 'X', href: 'https://help.x.com/de/rules-and-policies/x-report-violation' },
  { domains: ['tiktok.com'], name: 'TikTok', href: 'https://support.tiktok.com/de/safety-hc/report-a-problem' },
  { domains: ['youtube.com', 'youtu.be'], name: 'YouTube', href: 'https://support.google.com/youtube/answer/2802027' },
  { domains: ['threads.net', 'threads.com'], name: 'Threads', href: 'https://help.instagram.com/2638385956221960' },
  { domains: ['telegram.org', 't.me'], name: 'Telegram', href: 'https://telegram.org/faq' },
];

/** Der Melde-Link des Netzwerks, aus dem der Fund stammt; null ohne Link oder bei unbekannter Seite. */
export function netzwerkLink(url: string | null | undefined): RausLink | null {
  if (!url) {
    return null;
  }
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
  } catch {
    return null;
  }
  const netz = NETZWERKE.find((n) => n.domains.some((d) => host === d || host.endsWith(`.${d}`)));
  return netz ? { emoji: '🚩', text: `Bei ${netz.name} melden`, href: netz.href } : null;
}

/** Die Links für Melden (Netzwerk zuerst) bzw. Anzeigen (Online-Wache, HateAid). */
export function rausLinks(weg: 'melden' | 'anzeigen', url: string | null | undefined): RausLink[] {
  const netz = netzwerkLink(url);
  if (weg === 'melden') {
    return [netz ?? BESCHWERDESTELLE, ONLINE_WACHE, HATEAID];
  }
  return [ONLINE_WACHE, HATEAID];
}
