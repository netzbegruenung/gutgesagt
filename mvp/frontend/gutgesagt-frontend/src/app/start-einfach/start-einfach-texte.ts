import { HaeppchenArt } from '../services/haeppchen.service';
import { SPIEL_ZEICHEN } from '../haeppchen/haeppchen-texte';

/**
 * Alle sichtbaren Texte der einfachen Startseite (Schalter `start_einfach`, Mockup des
 * Startseiten-Checks 13.12.2026): kurz, ein Ziel je Bildschirm, „dumb it down“.
 */

export const SLOGAN = 'Nie wieder sprachlos';
/** Unter dem Slogan, nur ab 900 px. */
export const SLOGAN_SATZ = 'Gute Antworten zum Kopieren, frei für alle.';
export function hallo(vorname: string): string {
  return `Hallo ${vorname}!`;
}
export const HALLO_SATZ = 'Schön, dass du da bist.';

// --- Weg-Zeile (Perle mit Namen darunter, Entscheidung Maintainer 13.12.2026: „Mit Namen“;
// seit 14.12.2026 der ganze Weg, Geschafftes mit Haken, Offenes sanft und grau als Einladung,
// kein „N von 4“, keine hervorgehobene nächste Station) ---
export const WEG_SYMBOL: readonly string[] = ['🔎', '📋', SPIEL_ZEICHEN, '+'];
export const WEG_NAME: readonly string[] = ['Finden', 'Kopieren', 'Üben', 'Beitragen'];
export const WEG_AUSBLENDEN = 'Weg-Zeile ausblenden';
/** Name der Liste für Screenreader: nur das Geschaffte, keine nächste Station (Finden ist immer dabei). */
export function wegLaut(geschafft: readonly string[]): string {
  const liste = geschafft.length > 1 ? `${geschafft.slice(0, -1).join(', ')} und ${geschafft.at(-1)}` : (geschafft[0] ?? '');
  return `Dein Weg: ${liste} geschafft`;
}

// --- Suche ---
export const SUCHE = 'Antwort finden';

// --- Üben ---
export const UEBEN = 'Üben';
export function uebenSatz(name: string): string {
  return `1 Minute: ${name}`;
}
export const UEBEN_LOS = 'Los geht’s';
export const UEBEN_GESCHAFFT = 'diese Woche geschafft';
export const ART_NAME: Record<HaeppchenArt, string> = {
  antworten: 'Antworten',
  nachfragen: 'Nachfragen',
  einladen: 'Einladen',
};

// --- Beitragen ---
export const BEITRAGEN_TITEL = 'Deine erste eigene Antwort';
export const BEITRAGEN_SATZ = 'Dir fehlt eine gute Antwort? Schreib sie, andere prüfen mit.';
export const BEITRAGEN_KNOPF = '+ Beitragen';

// --- Deins ---
export const DEINS = 'Deins';
export const AUSFORMULIEREN = 'Antwort schreiben';
export const ANSEHEN = 'Ansehen';

/** Länger wird ein Zitat auf der Karte nicht, der Rest steht dahinter. */
export const ZITAT_MAX = 70;
export function kurz(text: string, max = ZITAT_MAX): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

function mal(n: number): string {
  return n === 1 ? 'einmal' : `${n}-mal`;
}
/** Wirkungs-Echo (GLOSSARY.md): wie oft, nie als Zahl von Menschen. */
export function lohnGepostet(n: number, mehrere: boolean): string {
  return mehrere ? `Deine Antworten wurden ${mal(n)} öffentlich gepostet.` : `Deine Antwort wurde ${mal(n)} öffentlich gepostet.`;
}
export function lohnNutzung(titel: string, n: number): string {
  return `Deine Antwort „${kurz(titel, 50)}“ wurde diese Woche ${mal(n)} genutzt.`;
}
export function lohnDanke(n: number): string {
  return n === 1 ? 'Jemand hat sich bei dir bedankt.' : `${n}-mal hat sich jemand bei dir bedankt.`;
}
function wartet(was: string, tage: number): string {
  const seit = tage >= 2 ? ` seit ${tage} Tagen` : tage === 1 ? ' seit gestern' : '';
  return `Dein Fundstück${was} wartet${seit}.`;
}
export function einwurfWartet(text: string, tage: number): string {
  return wartet(` „${kurz(text)}“`, tage);
}
/** Ohne Text: woher es kommt (Plattform oder Domain), damit man es wiedererkennt. */
export function einwurfVonWartet(herkunft: string, tage: number): string {
  return wartet(` von ${herkunft}`, tage);
}
export function einwurfOhneTextWartet(mitBild: boolean, tage: number): string {
  return wartet(mitBild ? ' mit Bild' : '', tage);
}

// --- Seit deinem letzten Besuch (eine Zeile) ---
export const SEIT_LETZTEM = 'Seit deinem letzten Besuch:';

// --- Darunter ---
export const HEUTE_IM_NETZ = 'Heute im Netz';
export const COMMUNITY = 'Frisch aus der Community';
/** Vorlesetext vor den Sprechblasen; sichtbar sagen es Seite und Motiv. */
export const BLASE_AUSSAGE = 'Aussage: ';
export const BLASE_ANTWORT = 'Antwort: ';
/** Höchstlänge der Antwort in der Sprechblase; die ganze steht auf der Beitragsseite. */
export const ANTWORT_MAX = 280;
export const ANTWORT_ANSEHEN = 'Antwort ansehen';
export const ANTWORT_BEITRAGEN = 'Antwort beitragen';

// --- Beispielaussagen zum Antippen (ab 900 px), Sätze aus shared/startbeispiel.ts ---
export const BEISPIELE = 'Zum Ausprobieren';
