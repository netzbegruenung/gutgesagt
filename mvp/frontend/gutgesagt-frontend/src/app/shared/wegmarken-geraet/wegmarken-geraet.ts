import type { Meilenstein } from '../../services/usage-tracking.service';

/**
 * Zwei Wegmarken, die es nur auf dem Gerät gibt (28.11.2026, GLOSSARY.md „Wegmarke“, ADR 0004):
 * „Erste Antwort gepostet“ (nach dem ersten „Ja, gepostet“ mit Konto) und „Neugier befriedigt“
 * (nach dem letzten Schritt eines Rundgangs). Der Server kennt sie nicht: „Ja, gepostet“
 * speichert absichtlich nicht, wer gemeldet hat (services/gepostet_service.py), und den
 * Rundgang sieht er gar nicht. Deshalb merkt sich nur der Browser, dass sie erreicht sind.
 *
 * Unter einem festen Schlüssel steht eine Liste der erreichten Kennungen, etwa
 * ["neugier-1"], ohne Kennung der Person und ohne Prüfwert. Geschrieben wird nur für
 * Angemeldete mit Spielgefühl ab „Nur für mich“ (WegmarkenGeraetService); gelöscht beim
 * An- und Abmelden, bei Spielgefühl „Aus“ und beim Art.-9-Widerruf, wie der
 * Meilenstein-Merker (meilenstein-merker.ts), mit dem dieser Eintrag sonst nichts teilt.
 * Nichts davon geht an den Server: keine Punkte, kein Abzeichen, keine Rangliste, keine
 * Teamsumme. Not-Aus: WEGMARKEN_GERAET in shared/geraetespeicher-schalter.ts.
 */
export const WEGMARKEN_GERAET_SCHLUESSEL = 'gutgesagt-wegmarken-geraet';

export type WegmarkeGeraetKennung = 'antwort-gepostet-1' | 'neugier-1';

/** Eine Wegmarke auf dem Gerät, im Format der Meilensteine vom Server, immer erreicht. */
export interface WegmarkeGeraet extends Meilenstein {
  kennung: WegmarkeGeraetKennung;
  /** Steht nur in diesem Browser: Das Medaillon sagt „auf diesem Gerät“. */
  geraet: true;
}

/** Nachweis der Fluent-Motive, wie FLUENT_EMOJI in domain/meilensteine.py. */
const FLUENT_EMOJI = 'Motiv: Fluent Emoji, © Microsoft Corporation, MIT-Lizenz';

function wegmarke(
  kennung: WegmarkeGeraetKennung,
  name: string,
  untertitel: string,
  beschreibung: string,
  datei: string,
): WegmarkeGeraet {
  return {
    kennung,
    name,
    untertitel,
    beschreibung,
    bild: `meilensteine/${datei}`,
    bildnachweis: FLUENT_EMOJI,
    art: 'weg',
    schwelle: 1,
    stand: 1,
    erreicht: true,
    geraet: true,
  };
}

/**
 * Name, Untertitel mit Redewendung, Beschreibung und Bild im Stil der Meilensteine in
 * domain/meilensteine.py. Die Bilder holt scripts/meilensteine_holen.py wie die anderen.
 * Die Kennungen bleiben, auch wenn sich ein Name ändert: Unter ihnen steht der Vermerk.
 */
export const WEGMARKEN_GERAET: Readonly<Record<WegmarkeGeraetKennung, WegmarkeGeraet>> = {
  'antwort-gepostet-1': wegmarke(
    'antwort-gepostet-1',
    'Erste Antwort gepostet',
    'Gesagt, getan',
    'Du hast nicht nur kopiert, sondern draußen auch widersprochen. Irgendwo liest jetzt ' +
      'jemand deine Antwort, der sonst nur die Behauptung gelesen hätte.',
    'ausgang.svg',
  ),
  'neugier-1': wegmarke(
    'neugier-1',
    'Neugier befriedigt',
    'Einmal rundherum',
    'Du hast den Rundgang bis zum letzten Schritt mitgemacht. Wo was steht, weißt du ' +
      'jetzt; was du daraus machst, entscheidest du.',
    'kompass.svg',
  ),
};

/** In dieser Reihenfolge stehen sie hinter den Wegmarken vom Server. */
export const WEGMARKEN_GERAET_REIHENFOLGE: readonly WegmarkeGeraetKennung[] = ['antwort-gepostet-1', 'neugier-1'];

function istKennung(wert: unknown): wert is WegmarkeGeraetKennung {
  return typeof wert === 'string' && Object.hasOwn(WEGMARKEN_GERAET, wert);
}

/**
 * Die erreichten Kennungen aus dem Speicher, oder null ohne Speicher (privates Fenster,
 * gesperrt). Unbekannte Einträge zählen nicht. Nur aufrufen, wenn der Schalter an ist.
 */
export function wegmarkenGeraetLesen(): Set<WegmarkeGeraetKennung> | null {
  try {
    const roh = localStorage.getItem(WEGMARKEN_GERAET_SCHLUESSEL);
    const liste: unknown = roh ? JSON.parse(roh) : [];
    return new Set(Array.isArray(liste) ? liste.filter(istKennung) : []);
  } catch {
    return null;
  }
}

/**
 * Diese Wegmarke als erreicht vermerken. true nur, wenn sie neu im Speicher steht; false,
 * wenn sie schon da war oder es keinen Speicher gibt. Wer schreiben darf, prüft der
 * Aufrufer (WegmarkenGeraetService).
 */
export function wegmarkeGeraetVermerken(kennung: WegmarkeGeraetKennung): boolean {
  const erreicht = wegmarkenGeraetLesen();
  if (!erreicht || erreicht.has(kennung)) {
    return false;
  }
  erreicht.add(kennung);
  try {
    localStorage.setItem(
      WEGMARKEN_GERAET_SCHLUESSEL,
      JSON.stringify(WEGMARKEN_GERAET_REIHENFOLGE.filter((k) => erreicht.has(k))),
    );
    return true;
  } catch {
    return false;
  }
}

/** Beim An- und Abmelden, bei Spielgefühl „Aus“ und beim Widerruf: den Eintrag entfernen. */
export function wegmarkenGeraetEntfernen(): void {
  try {
    localStorage.removeItem(WEGMARKEN_GERAET_SCHLUESSEL);
  } catch {
    // Ohne Speicher gibt es nichts zu entfernen.
  }
}
