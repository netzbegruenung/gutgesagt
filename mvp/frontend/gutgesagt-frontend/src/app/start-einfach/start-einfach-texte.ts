import { HaeppchenArt } from '../services/haeppchen.service';
import type { NeuesArt } from '../seit-letztem-besuch/neues-liste';
import { SPIEL_ZEICHEN } from '../haeppchen/haeppchen-texte';

/**
 * Alle sichtbaren Texte der einfachen Startseite (Schalter `start_einfach`, Mockup des
 * Startseiten-Checks 13.12.2026): kurz, ein Ziel je Bildschirm, „dumb it down“.
 */

export const SLOGAN = 'Nie wieder sprachlos';
/** Über dem Netz ganz unten: die leise Einladung zum Antippen (Tester 17.12.2026: „wie spiele ich damit?“). */
export const NETZ_EINLADUNG = 'Tipp einen Stern an';
/** Unter dem Slogan: was es ist und wer dahintersteht (Wortlaut Maintainer 15.12.2026, erste Zeile 17.12.2026). */
export const SLOGAN_SATZ: readonly string[] = ['Gute Antworten, frei für deine Diskussionen.', 'Ein Projekt der Netzbegrünung e.V.'];
export function hallo(vorname: string): string {
  return `Hallo ${vorname}!`;
}
/** Unter der Begrüßung mit Namen, nur ab 900 px. */
export const HALLO_SATZ: readonly string[] = ['Schön, dass du da bist.'];

// --- Weg-Zeile (Perle mit Namen darunter, Entscheidung Maintainer 13.12.2026: „Mit Namen“;
// seit 14.12.2026 der ganze Weg, Geschafftes mit Haken, Offenes sanft und grau als Einladung,
// kein „N von 4“, keine hervorgehobene nächste Station) ---
export const WEG_SYMBOL: readonly string[] = ['🔎', '📋', SPIEL_ZEICHEN, '+'];
export const WEG_NAME: readonly string[] = ['Finden', 'Kopieren', 'Üben', 'Beitragen'];
export const WEG_AUSBLENDEN = 'Weg-Zeile ausblenden';
/** Name der Liste für Screenreader: nur das Geschaffte, keine nächste Station. */
export function wegLaut(geschafft: readonly string[]): string {
  if (geschafft.length === 0) {
    return 'Dein Weg';
  }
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
/** Knopf in der Sprechblase am Handy: „Ansehen“ allein sagt dort nicht, was man ansieht. */
export const DEINS_ANSEHEN = 'Deins ansehen';
/** Kurzform des Lohns als Chip in der Sprechblase (am Handy mit Konto): Symbol, Zahl, ein Wort. */
export type LohnArt = Extract<NeuesArt, 'echo' | 'nutzung' | 'danke'>;
export const LOHN_KURZ: Readonly<Record<LohnArt, { symbol: string; wort: string }>> = {
  echo: { symbol: '📣', wort: 'gepostet' },
  nutzung: { symbol: '🔁', wort: 'genutzt' },
  danke: { symbol: '💚', wort: 'Danke' },
};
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
/** Ohne Dauer: „wartet seit 95 Tagen“ las sich wie ein Vorwurf (Designrunde 15.12.2026). */
function wartet(was: string): string {
  return `Dein Fundstück${was} wartet.`;
}
export function einwurfWartet(text: string): string {
  return wartet(` „${kurz(text)}“`);
}
/** Ohne Text: woher es kommt (Plattform oder Domain), damit man es wiedererkennt. */
export function einwurfVonWartet(herkunft: string): string {
  return wartet(` von ${herkunft}`);
}
export function einwurfOhneTextWartet(mitBild: boolean): string {
  return wartet(mitBild ? ' mit Bild' : '');
}

// --- Seit deinem letzten Besuch (eine Zeile) ---
export const SEIT_LETZTEM = 'Seit deinem letzten Besuch:';

// --- Darunter ---
/** Vorlesetext vor den Sprechblasen; sichtbar sagen es Seite und Motiv. */
export const BLASE_AUSSAGE = 'Aussage: ';
export const BLASE_ANTWORT = 'Antwort: ';
/** Höchstlänge der Antwort in der Sprechblase; die ganze steht auf der Beitragsseite. */
export const ANTWORT_MAX = 280;
export const ANTWORT_ANSEHEN = 'Antwort ansehen';
export const ANTWORT_BEITRAGEN = 'Antwort beitragen';

// --- Beispielaussagen zum Antippen (ab 900 px), Sätze aus shared/startbeispiel.ts ---
export const BEISPIELE = 'Zum Ausprobieren';
