/**
 * Die leisen Zeichen an der Perle „Mitschreiben“ und an „Üben“ (Nutzerführung v1.9.0, 20.12.2026).
 * Reine Regeln und die Merker im Browser; der Dienst (nav-hinweise.service.ts) hängt sie an die Bühne.
 *
 * Die Merker heißen so, dass „Mein Konto wie neu ansehen“ sie löscht (gesehenMerkerLoeschen).
 */
import type { Haeppchen } from '../../../services/haeppchen.service';

/** Woche und Art einer freigegebenen Übung. */
export type Uebung = Pick<Haeppchen, 'woche' | 'art'>;

/** Zahl der Besuche (Browser-Sitzungen) auf diesem Gerät. */
export const BESUCHE_SCHLUESSEL = 'gutgesagt-besuchszahl-letzter-besuch';
/** Sitzungsmerker: Dieser Besuch ist schon gezählt. */
export const BESUCH_GEZAEHLT_SCHLUESSEL = 'gutgesagt-besuch-gezaehlt-gesehen';
/** Eine Antwort wurde auf diesem Gerät kopiert oder geteilt. */
export const KOPIERT_SCHLUESSEL = 'gutgesagt-antwort-kopiert-gesehen';
/** Die Perle „Mitschreiben“ wurde angetippt (oder die Seite geöffnet): kein Puls mehr. */
export const PERLE_ANGETIPPT_SCHLUESSEL = 'gutgesagt-mitschreiben-perle-angetippt-gesehen';

/** Ab dem wievielten Besuch die Perle auch ohne Kopieren pulsiert. */
export const PULS_AB_BESUCH = 3;
/** Wie oft die Perle je Besuch pulsiert, und wie lang ein Puls dauert (muss zur CSS passen). */
export const PULS_ANZAHL = 3;
export const PULS_DAUER_MS = 2200;

export interface PerleLage {
  besuche: number;
  kopiert: boolean;
  angetippt: boolean;
  /** Schon in diesem Besuch gepulst. */
  schonGepulst: boolean;
}

/**
 * Pulsiert die Perle „Mitschreiben“? Nicht im ersten Besuch (dort steht „Finden“ im Vordergrund),
 * dann nach dem ersten Kopieren oder Teilen, sonst ab dem dritten Besuch; nur bis zum ersten Antippen,
 * einmal je Besuch (dreimal pulsen). Bei reduzierter Bewegung steht statt des Pulses ein ruhiger
 * Punkt (gleiche Bedingung, gleicher Rang; der Dienst entscheidet über die Darstellung).
 */
export function perlePulst(l: PerleLage): boolean {
  if (l.angetippt || l.schonGepulst || l.besuche < 2) return false;
  return l.kopiert || l.besuche >= PULS_AB_BESUCH;
}

/** Üben bekommt den ruhigen Punkt nur, wenn wirklich eine Übung da ist, die noch nicht gemacht ist (Maintainer 22.12.2026). */
export function uebenPunkt(uebungen: readonly Uebung[], gemacht: (u: Uebung) => boolean): boolean {
  return uebungen.some((u) => !gemacht(u));
}

function lesen(speicher: Storage | undefined, schluessel: string): string | null {
  try {
    return speicher?.getItem(schluessel) ?? null;
  } catch {
    return null;
  }
}

function schreiben(speicher: Storage | undefined, schluessel: string, wert: string): void {
  try {
    speicher?.setItem(schluessel, wert);
  } catch {
    // Ohne Speicher (privates Fenster) bleibt es beim Arbeitsspeicher
  }
}

/** Zählt diesen Besuch einmal je Browser-Sitzung und liefert die Zahl. */
export function besuchZaehlen(dauer: Storage | undefined, sitzung: Storage | undefined): number {
  const bisher = Number(lesen(dauer, BESUCHE_SCHLUESSEL)) || 0;
  if (lesen(sitzung, BESUCH_GEZAEHLT_SCHLUESSEL) === '1') return Math.max(bisher, 1);
  schreiben(sitzung, BESUCH_GEZAEHLT_SCHLUESSEL, '1');
  schreiben(dauer, BESUCHE_SCHLUESSEL, String(bisher + 1));
  return bisher + 1;
}

/** Ereignis am Fenster: Eine Antwort wurde kopiert oder geteilt (der Dienst der Navigation hört mit). */
export const KOPIERT_EREIGNIS = 'gutgesagt:antwort-kopiert';

/** Merkt auf diesem Gerät, dass eine Antwort kopiert oder geteilt wurde, und sagt es der Navigation. */
export function kopiertVermerken(fenster: Window | undefined | null, merkerAktiv = true): void {
  if (!fenster || !merkerAktiv) return;
  vermerken(fenster.localStorage, KOPIERT_SCHLUESSEL);
  fenster.dispatchEvent(new Event(KOPIERT_EREIGNIS));
}

export function istVermerkt(speicher: Storage | undefined, schluessel: string): boolean {
  return lesen(speicher, schluessel) === '1';
}

export function vermerken(speicher: Storage | undefined, schluessel: string): void {
  schreiben(speicher, schluessel, '1');
}
