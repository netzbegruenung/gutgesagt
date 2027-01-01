import { HaeppchenArt } from '../services/haeppchen.service';
import type { NeuesArt } from '../seit-letztem-besuch/neues-liste';

/**
 * Alle sichtbaren Texte der einfachen Startseite (Schalter `start_einfach`, Mockup des
 * Startseiten-Checks 13.12.2026): kurz, ein Ziel je Bildschirm, „dumb it down“.
 */

export const SLOGAN = 'Nie wieder sprachlos';
/** Über dem Netz ganz unten: die leise Einladung zum Antippen (Tester 17.12.2026: „wie spiele ich damit?“). */
export const NETZ_EINLADUNG = 'Tipp einen Stern an';
/** Unter dem Slogan: was es ist. Wer dahintersteht, nennt der Fuß (Sebastian 19.12.2026: Zeile „Ein Projekt der Netzbegrünung e.V.“ raus, mehr Platz in der Blase). */
export const SLOGAN_SATZ: readonly string[] = ['Gute Antworten, frei für deine Diskussionen.'];
export function hallo(vorname: string): string {
  return `Hallo ${vorname}!`;
}
/** Unter der Begrüßung mit Namen, nur ab 900 px. */
export const HALLO_SATZ: readonly string[] = ['Schön, dass du da bist.'];

// --- Suche ---
export const SUCHE = 'Antwort finden';
/** In der Such-Karte, nur beim Besuch gleich nach der ersten Einwilligung (Schalter nach_und_nach). */
export const ERSTE_BEGRUESSUNG = 'Schön, dass du dabei bist. Was hat dich zuletzt sprachlos gemacht? Tipp es ein.';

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

// --- Ziel-Karten je Richtung (Wegweiser, Entwurf 17.12.2026) ---
/** Finden mit Konto: unter der Aussage des Tages. */
export const HEUTE_SATZ = 'Taucht gerade oft auf. Hol dir eine Antwort.';
export const ANTWORT_HOLEN = 'Antwort holen';
/** Mitschreiben: das nächste Fundstück aus dem Stapel. */
export const GEBRAUCHT = 'Hier wirst du gebraucht';
export const IN_EINEM_SATZ = 'In einem Satz sagen';
export function fundVon(herkunft: string): string {
  return `Ein Fundstück von ${herkunft}`;
}
export const FUND_BILD = 'Ein Fundstück mit Bild';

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

// --- Worum geht's? (Themen-Reihe unter der Suche, Entwurf start-karten V1, 17.12.2026) ---
export const THEMEN_TITEL = 'Worum geht\u2019s?';
export const ALLE_THEMEN = 'Alle Themen';

// --- Gemerkt ---
export const GEMERKT = 'Gemerkt';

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
