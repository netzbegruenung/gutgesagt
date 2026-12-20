import { Injectable, inject, signal } from '@angular/core';

import { HAEPPCHEN_GERAET } from '../shared/geraetespeicher-schalter';
import { Buchstabe, HAEPPCHEN_ARTEN, HaeppchenArt } from '../services/haeppchen.service';

/** Fester Schlüssel im localStorage, ohne Angaben über die Person. */
export const HAEPPCHEN_SCHLUESSEL = 'gutgesagt-haeppchen';

/** So viele Wochen merkt sich der Browser, welche Arten geübt sind. */
export const WOCHEN_GEMERKT = 8;
/** So viele Regeln hält der Spickzettel höchstens. */
export const REGELN_MAX = 100;

export type HaeppchenSchritt = 'waehlen' | 'verstehen';

/** Stand nach „Später“: dieselbe Woche, Art, Schritt und Tipp. */
export interface SpaeterStand {
  woche: string;
  art: HaeppchenArt;
  schritt: HaeppchenSchritt;
  /** null: übersprungen oder noch nicht getippt */
  tipp: Buchstabe | null;
  /**
   * Der erste Tipp, wenn er daneben lag (zweiter Versuch, UX-Recherche Nr. 6); sonst null.
   * Gleiche Art Angabe wie ``tipp``, im selben Eintrag; nur damit der erste Treffer nach
   * „Später“ der erste bleibt.
   */
  erster?: Buchstabe | null;
}

interface Gespeichert {
  regeln: string[];
  erledigt: Record<string, HaeppchenArt[]>;
  spaeter: SpaeterStand | null;
}

function leer(): Gespeichert {
  return { regeln: [], erledigt: {}, spaeter: null };
}

/** Gleicher Schlüssel wie am Server (_regel_schluessel): Leerraum und Großschreibung zählen nicht. */
export function regelSchluessel(regel: string): string {
  return regel.split(/\s+/).join(' ').trim().toLowerCase();
}

function istTipp(x: unknown): x is Buchstabe | null {
  return x === null || x === 'a' || x === 'b' || x === 'c';
}

function istArt(x: unknown): x is HaeppchenArt {
  return (HAEPPCHEN_ARTEN as readonly unknown[]).includes(x);
}

/**
 * Was das Häppchen im Browser merkt (Schalter HAEPPCHEN_GERAET): den Spickzettel, die
 * diese Woche geübten Arten (für „Noch eins?“ und den Einstieg) und den Stand nach
 * „Später“. Kein Server sieht es. Ohne Speicher (privater Modus, voll) läuft das Häppchen
 * ohne diese Hilfen weiter.
 */
@Injectable({ providedIn: 'root' })
export class HaeppchenGeraet {
  private readonly aktiv = inject(HAEPPCHEN_GERAET);

  /** Zählt bei jedem Schreiben hoch, damit Anzeigen (Reiter „Spickzettel“) der Zahl der Regeln folgen. */
  readonly regelnStand = signal(0);

  private _geuebtJetzt = false;
  /** In diesem App-Start ein Häppchen zu Ende geübt; nur im Arbeitsspeicher (einfache Startseite). */
  get geuebtJetzt(): boolean {
    return this._geuebtJetzt;
  }

  /** Die Zahl der Regeln im Spickzettel. */
  /** Die Regeln im Spickzettel, älteste zuerst (nur aus dem Browser). */
  regeln(): string[] {
    return [...this.lesen().regeln];
  }

  regelnImSpickzettel(): number {
    return this.lesen().regeln.length;
  }

  /** Legt die Regel in den Spickzettel; true, wenn sie neu ist. */
  regelMerken(regel: string): boolean {
    const daten = this.lesen();
    const s = regelSchluessel(regel);
    if (daten.regeln.some((r) => regelSchluessel(r) === s)) {
      return false;
    }
    daten.regeln = [...daten.regeln, regel].slice(-REGELN_MAX);
    this.schreiben(daten);
    return true;
  }

  /** „Entfernen“ im Spickzettel: die Regel aus dem Browser nehmen; true, wenn sie drin war. */
  regelEntfernen(regel: string): boolean {
    const daten = this.lesen();
    const s = regelSchluessel(regel);
    const rest = daten.regeln.filter((r) => regelSchluessel(r) !== s);
    if (rest.length === daten.regeln.length) {
      return false;
    }
    daten.regeln = rest;
    this.schreiben(daten);
    return true;
  }

  /** Die diese Woche geübten Arten. */
  erledigt(woche: string): HaeppchenArt[] {
    return this.lesen().erledigt[woche] ?? [];
  }

  /**
   * „X Häppchen geübt“: nur aus den schon gemerkten WOCHEN_GEMERKT Wochen gezählt, ohne
   * etwas Neues zu speichern (Jura 08.12.2026); zählt nicht für Punkte, Rangliste oder Team.
   */
  geuebt(): number {
    return Object.values(this.lesen().erledigt).reduce((summe, arten) => summe + arten.length, 0);
  }

  /**
   * Ob seit dem Montag dieser Woche ein Häppchen geübt wurde (nur aus dem Browser). Ohne Speicher
   * (privates Fenster) weiß der Browser es nicht: null.
   */
  dieseWocheGeuebt(heute: Date = new Date()): boolean | null {
    if (!this.aktiv) {
      return null;
    }
    const montag = new Date(Date.UTC(heute.getFullYear(), heute.getMonth(), heute.getDate() - ((heute.getDay() + 6) % 7)));
    const ab = montag.toISOString().slice(0, 10);
    return Object.entries(this.lesen().erledigt).some(([woche, arten]) => woche >= ab && arten.length > 0);
  }

  /** Merkt die Art als geübt; ältere Wochen als WOCHEN_GEMERKT fallen weg. Löscht „Später“. */
  geschafft(woche: string, art: HaeppchenArt): void {
    this._geuebtJetzt = true;
    const daten = this.lesen();
    const arten = new Set(daten.erledigt[woche] ?? []);
    arten.add(art);
    daten.erledigt[woche] = HAEPPCHEN_ARTEN.filter((a) => arten.has(a));
    const wochen = Object.keys(daten.erledigt).sort().slice(-WOCHEN_GEMERKT);
    daten.erledigt = Object.fromEntries(wochen.map((w) => [w, daten.erledigt[w]]));
    if (daten.spaeter?.art === art && daten.spaeter.woche === woche) {
      daten.spaeter = null;
    }
    this.schreiben(daten);
  }

  /**
   * „Mein Konto wie neu ansehen“: nur das Geübte vergessen (Üben-Punkt kommt zurück), nicht den
   * Spickzettel und nicht den Stand nach „Später“.
   */
  erledigtVergessen(): void {
    const daten = this.lesen();
    if (Object.keys(daten.erledigt).length > 0) {
      daten.erledigt = {};
      this.schreiben(daten);
    }
  }

  /** Der Stand nach „Später“, nur für diese Woche. */
  spaeter(woche: string): SpaeterStand | null {
    const stand = this.lesen().spaeter;
    return stand && stand.woche === woche ? stand : null;
  }

  spaeterMerken(stand: SpaeterStand): void {
    const daten = this.lesen();
    daten.spaeter = stand;
    this.schreiben(daten);
  }

  /** Wieder von vorn: der gemerkte Stand gilt nicht mehr. */
  spaeterVergessen(): void {
    const daten = this.lesen();
    if (daten.spaeter) {
      daten.spaeter = null;
      this.schreiben(daten);
    }
  }

  private lesen(): Gespeichert {
    if (!this.aktiv) {
      return leer();
    }
    try {
      const roh = JSON.parse(localStorage.getItem(HAEPPCHEN_SCHLUESSEL) ?? 'null');
      if (!roh || typeof roh !== 'object') {
        return leer();
      }
      const regeln = Array.isArray(roh.regeln) ? roh.regeln.filter((r: unknown) => typeof r === 'string') : [];
      const erledigt: Record<string, HaeppchenArt[]> = {};
      if (roh.erledigt && typeof roh.erledigt === 'object') {
        for (const [w, arten] of Object.entries(roh.erledigt)) {
          if (/^\d{4}-\d{2}-\d{2}$/.test(w) && Array.isArray(arten)) {
            erledigt[w] = arten.filter(istArt);
          }
        }
      }
      const s = roh.spaeter;
      const spaeter: SpaeterStand | null =
        s &&
        typeof s.woche === 'string' &&
        istArt(s.art) &&
        (s.schritt === 'waehlen' || s.schritt === 'verstehen') &&
        istTipp(s.tipp)
          ? { woche: s.woche, art: s.art, schritt: s.schritt, tipp: s.tipp, erster: istTipp(s.erster) ? s.erster : null }
          : null;
      return { regeln, erledigt, spaeter };
    } catch {
      return leer();
    }
  }

  private schreiben(daten: Gespeichert): void {
    if (!this.aktiv) {
      return;
    }
    try {
      localStorage.setItem(HAEPPCHEN_SCHLUESSEL, JSON.stringify(daten));
      this.regelnStand.update((n) => n + 1);
    } catch {
      // Ohne Speicher (privater Modus, voll) geht es ohne Merken weiter
    }
  }
}

/**
 * Wohin der Einstieg führt: der gemerkte Stand nach „Später“, sonst die erste Art dieser
 * Woche, die noch nicht geübt ist, sonst die erste.
 */
export function einstiegsArt(
  verfuegbar: readonly HaeppchenArt[],
  erledigt: readonly HaeppchenArt[],
  spaeter: SpaeterStand | null,
): HaeppchenArt | null {
  if (spaeter && verfuegbar.includes(spaeter.art)) {
    return spaeter.art;
  }
  return verfuegbar.find((a) => !erledigt.includes(a)) ?? verfuegbar[0] ?? null;
}

/** „Noch eins?“: die nächste Art nach dieser, die diese Woche noch nicht geübt ist. */
export function naechsteArt(
  verfuegbar: readonly HaeppchenArt[],
  erledigt: readonly HaeppchenArt[],
  jetzt: HaeppchenArt,
): HaeppchenArt | null {
  const start = verfuegbar.indexOf(jetzt);
  const reihe = [...verfuegbar.slice(start + 1), ...verfuegbar.slice(0, Math.max(start, 0))];
  return reihe.find((a) => a !== jetzt && !erledigt.includes(a)) ?? null;
}

/** Der Montag der Vorwoche (JJJJ-MM-TT), ohne Zeitzone. */
export function vorwoche(woche: string): string {
  const [j, m, t] = woche.split('-').map(Number);
  return new Date(Date.UTC(j, m - 1, t - 7)).toISOString().slice(0, 10);
}

/** Beim Abmelden: den Eintrag entfernen (geteilte Geräte, Jura 08.12.2026). Nur removeItem. */
export function haeppchenGeraetEntfernen(): void {
  try {
    localStorage.removeItem(HAEPPCHEN_SCHLUESSEL);
  } catch {
    // Ohne Speicher gibt es nichts zu entfernen.
  }
}
