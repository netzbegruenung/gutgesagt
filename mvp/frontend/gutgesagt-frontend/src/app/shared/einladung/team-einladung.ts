import { TEAM_MOTIVE as MOTIV_LISTE, TeamArt, motivBild } from '../teams/teams';

/**
 * Teams über Einladungen beim Einlösen (api/v1/einladungen.py): was /pruefen zum Team
 * sagt, was /beitreten antwortet. Die Texte der Einwilligungen kommen vom Backend
 * (domain/teams.py), damit gezeigter und gespeicherter Wortlaut nie auseinanderlaufen.
 */

/**
 * Das Team an einer einlösbaren Einladung, nur bei wirksamem Schalter teams. Ist die
 * Einladung nicht mehr einlösbar, kommt es nur angemeldet: für ein Mitglied (mit
 * eigene_nummer), damit es „Du bist schon dabei“ sieht, oder mit gültiger Beitrittsmarke
 * (beitritt_offen), damit die Frage noch kommt.
 */
export interface TeamBeimPruefen {
  name: string;
  /** Motiv: Emoji der festen Liste oder einer der sechs früheren Schlüssel (TEAM_MOTIVE). */
  motiv: string | null;
  /** Name des Motivs (deutscher CLDR-Kurzname); ältere Server schicken keinen. */
  motiv_name?: string | null;
  saison: string;
  /**
   * Teamart: bei „gruppe“ steht über der Frage der Satz, dass das Team mit Zustimmung
   * der Gruppe nach ihr benannt ist (teamGruppeSatz). Ältere Server schicken keine Art.
   */
  art?: TeamArt;
  mitglieder: number;
  /** Die Nummer, die als nächste vergeben wird; fest erst beim Speichern. */
  naechste_nummer: number;
  /** Nummer der angemeldeten Person, wenn sie schon im Team ist. */
  eigene_nummer: number | null;
  einwilligung_kennung: string;
  einwilligung_text: string;
  knopf_ja: string;
  knopf_nein: string;
  /** Zweite Frage „Team öffentlich am Namen zeigen“; null: nicht fragen. */
  oeffentlich_kennung: string | null;
  oeffentlich_text: string | null;
}

/** Antwort von POST /einladungen/pruefen. */
export interface PruefenAntwort {
  einloesbar: boolean;
  team: TeamBeimPruefen | null;
  /** Angemeldet mit gültiger Beitrittsmarke: Beitreten geht, auch wenn sie nicht mehr einlösbar ist. */
  beitritt_offen?: boolean;
}

/** Antwort von POST /einladungen/einloesen. */
export interface EinloesenAntwort {
  success: boolean;
  /** Nur bei einer Einladung mit Team (GLOSSARY „Beitrittsmarke“). */
  beitrittsmarke?: string | null;
}

/** Was beim Beitreten zum Team mitgeht. */
export interface TeamAntwort {
  /** Knopf „Ja, speichert, dass ich im Team X bin“ */
  einwilligung: boolean;
  /** Kennung des gezeigten Wortlauts (aus /pruefen); gespeichert wird genau diese. */
  einwilligungKennung: string;
  /** Zweite Frage, zählt nur mit einwilligung */
  oeffentlich: boolean;
  /** Kennung des gezeigten Wortlauts der zweiten Frage; null, wenn sie nicht gestellt wurde. */
  oeffentlichKennung: string | null;
}

/** Antwort von POST /einladungen/beitreten. */
export interface BeitretenAntwort {
  team: { name: string; motiv: string | null; motiv_name?: string | null; saison: string };
  nummer: number;
  /** false: schon dabei, nichts gezählt */
  neu: boolean;
}

/** Die sechs früheren Motive, Schlüssel → Name; eine Quelle mit shared/teams/teams.ts. */
export const TEAM_MOTIVE: Record<string, string> = Object.fromEntries(
  MOTIV_LISTE.map((m) => [m.schluessel, m.name]),
);

/** Pfad des Motivbilds oder null, wenn das Motiv unbekannt ist (dann nur der Name). */
export function teamMotivBild(motiv: string | null | undefined): string | null {
  return motivBild(motiv);
}
