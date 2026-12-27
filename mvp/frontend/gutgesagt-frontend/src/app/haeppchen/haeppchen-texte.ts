import { Buchstabe, HaeppchenArt } from '../services/haeppchen.service';

/**
 * Alle sichtbaren Texte des Kontern-Häppchens an einer Stelle (Klickdummy v10, 08.12.2026):
 * je Bildschirm ein Ziel, ein Hauptknopf, wenig Text, Icons mit zwei, drei Wörtern.
 */

export const HAEPPCHEN_NAME = 'Kontern-Übung';

/** „Später“ hat den Stand gemerkt: der Knopf in der Tür „Üben“ führt zurück. */
export function weiterKnopf(nochSchritte: number): string {
  return `Weiter: noch ${nochSchritte} ${nochSchritte === 1 ? 'Schritt' : 'Schritte'}`;
}

export const SPAETER = 'Später';
export const SPAETER_GEMERKT = 'Gemerkt. Du machst genau da weiter, wo du warst.';

export const UEBERSPRINGEN = 'Überspringen';
export const WARUM_KNOPF = 'Warum wirkt das?';
export const WEITER = 'Weiter';
export const VERSTANDEN_WEITER = 'Verstanden, weiter';
export const DEIN_TIPP = 'dein Tipp';
export const GESCHAFFT = 'Geschafft';
export const SO_KLINGT_DAS = 'So klingt das:';
export const NEUES_AB_MONTAG = 'Neue Übung ab Montag';
export const DIESE_WOCHE_GESCHAFFT = 'Diese Woche geschafft';
export const SPICKZETTEL_OEFFNEN = 'Spickzettel ansehen';
export const SPICKZETTEL_LEER = 'Noch keine Regel im Spickzettel.';
export const ZUR_SUCHE = 'Zur Suche';
/** Stille Zeile nach der ersten Übung (Schalter fortschritt_zeile oder nach_und_nach, Maintainer 23.12.2026). */
export const PUNKTE_SAMMELN = 'Punkte sammeln, nur für dich?';
export const PUNKTE_FREIWILLIG = 'Freiwillig, jederzeit abschaltbar.';
export const ZUR_STARTSEITE = 'Zur Startseite';
/** Leere Seite: der Weg weiter (Maintainer 22.12.2026). */
export const ZUM_MITSCHREIBEN = 'Mitschreiben';
export const QUELLE = 'Quelle:';

/** „Woche 07.12.2026, Antworten“; ohne Woche nur die Art. So findet die Redaktion eine Meldung wieder. */
export function wocheUndArt(woche: string | null, art: HaeppchenArt): string {
  const name = `${art.charAt(0).toUpperCase()}${art.slice(1)}`;
  return woche ? `Woche ${woche.split('-').reverse().join('.')}, ${name}` : name;
}

/** „Melden“ an einer eingereichten Übung (Art. 16 DSA, Jura 23.12.2026): Mail mit Woche und Art. */
export const MELDEN = 'Melden';
export function meldenLink(mail: string, woche: string, art: HaeppchenArt): string {
  const betreff = `Meldung Übung, ${wocheUndArt(woche, art)}`;
  return `mailto:${mail}?subject=${encodeURIComponent(betreff)}&body=${encodeURIComponent('Was stimmt nicht und warum?')}`;
}

/** Daneben getippt (UX-Recherche Nr. 6): erst die Hilfe, ohne Urteil, dann ein zweiter Versuch. */
export const HILFE_KOPF = 'Tipp:';
export const NOCH_EIN_VERSUCH = 'Versuch’s noch mal.';
export const SCHON_PROBIERT = 'schon probiert';
export const ERSTER_VERSUCH = '1. Versuch';

/** Masche benennen (UX-Recherche Nr. 2): eine Zeile mit Motiv über den Antworten. */
export const MASCHE = 'Masche:';
/** Ohne gepflegtes Motiv: 🎭 Masken (aus der festen Emoji-Liste) */
export const MASCHE_MOTIV = '🎭';

/** Auffrischen (UX-Recherche Nr. 4): eine Frage aus der Vorwoche, ohne Punkte, überspringbar. */
export const AUFFRISCHEN_FRAGE = 'Erkennst du die Masche noch?';
export const AUFFRISCHEN_KONTEXT = '📅 Aus der Vorwoche';
export const AUFFRISCHEN_GENAU = 'Genau:';
export const AUFFRISCHEN_WAR = 'Die Masche war:';
export const AUS_DEM_SPICKZETTEL = 'Aus deinem Spickzettel:';
export const ZUM_NEUEN_HAEPPCHEN = 'Zur neuen Übung';
export const MIT_QUELLE = 'mit Quelle';
/** „🎯 3 Übungen geschafft“, aus den gemerkten Wochen im Browser (wie „Geschafft“, nie „geübt“). */
export function geschafftZeile(n: number): string {
  return n === 1 ? '1 Übung geschafft' : `${n} Übungen geschafft`;
}

export const LEER =
  'Noch keine Übung da. Bald kannst du selbst welche vorschlagen.';
/** Dieselbe Stelle, wenn das Einreichen an ist: der zweite Satz ist der Weg zum Formular. */
export const LEER_KURZ = 'Noch keine Übung da.';
export const LEER_EINREICHEN = 'Schlag selbst eine vor';
/** „Das will ich“ auf der leeren Seite (Schalter uebung_wunsch, Maintainer 22.12.2026). */
export const DAS_WILL_ICH = 'Das will ich';
export const NOCH_MAL_TIPPEN = 'Noch mal tippen nimmt es zurück.';
/** Unter dem Knopf, danach der Link „Datenschutz“ zum Absatz der Erklärung. */
export const WUNSCH_SPEICHERN = 'Wir speichern dazu dein Konto und den Tag.';
export const BIS_DAHIN = 'Bis dahin: Mitschreiben ›';
export const WUNSCH_FEHLER = 'Das hat nicht geklappt. Versuch es noch einmal.';
export function wollenDas(n: number): string {
  return `${n} wollen das.`;
}

export const LADEFEHLER = 'Die Übung konnte gerade nicht geladen werden. Die Seite versucht es weiter.';

/** „📌 Neu im Spickzettel · 3 von 6“ oder, schon drin, „📌 Im Spickzettel · 3 von 6“. */
export function spickzettelZeile(neu: boolean, n: number, m: number): string {
  return `${neu ? 'Neu im Spickzettel' : 'Im Spickzettel'} · ${n} von ${m}`;
}

export interface ArtTexte {
  /** Überschrift beim Wählen */
  frage: string;
  /** Neben dem Kontext in der Sprechblase, optional */
  hinweis?: string;
  /** Die Aussage ist der eigene Entwurf (Einladen): Blase rechts mit „Du“ */
  eigenerEntwurf: boolean;
  /** Ohne Tipp (Überspringen) */
  beste: (b: string) => string;
  /** Richtig getippt */
  genau: (b: string) => string;
  /** Daneben getippt: ehrlich, ohne Strafe */
  daneben: (b: string) => string;
  /** Hilfe beim zweiten Versuch, wenn das Häppchen keine eigene hat */
  hilfe: string;
  /** Beschriftung der Liste „So wirken alle drei“ */
  alleDrei: string;
  /** Etikett der Merkkarte; auch „Noch eins? …“ führt mit ihm zu dieser Art */
  karteArt: string;
  /** Zeichen vor dem Etikett (app-zeichen) */
  karteZeichen: string;
}

export const ART_TEXTE: Record<HaeppchenArt, ArtTexte> = {
  antworten: {
    frage: 'Was wirkt?',
    hinweis: '👀 viele lesen mit',
    eigenerEntwurf: false,
    beste: (b) => `${b} wirkt am besten`,
    genau: (b) => `Genau: ${b} wirkt`,
    daneben: (b) => `Knapp daneben: ${b} wirkt besser`,
    hilfe: 'Achte darauf, welche Antwort zeigt, was man gewinnt.',
    alleDrei: 'So wirken alle drei',
    karteZeichen: 'antwort',
    karteArt: 'Antworten',
  },
  nachfragen: {
    frage: 'Was öffnet?',
    eigenerEntwurf: false,
    beste: (b) => `${b} öffnet am besten`,
    genau: (b) => `Genau: ${b} öffnet`,
    daneben: (b) => `Knapp daneben: ${b} öffnet mehr`,
    hilfe: 'Achte darauf, welche Frage wirklich wissen will, wie es gemeint ist.',
    alleDrei: 'So passen alle drei',
    karteZeichen: '❓',
    karteArt: 'Nachfragen',
  },
  einladen: {
    frage: 'Was lädt ein?',
    eigenerEntwurf: true,
    beste: (b) => `${b} lädt am besten ein`,
    genau: (b) => `Genau: ${b} lädt ein`,
    daneben: (b) => `Knapp daneben: ${b} lädt besser ein`,
    hilfe: 'Achte darauf, welche Antwort die Wahl bei den anderen lässt.',
    alleDrei: 'So passen alle drei',
    karteZeichen: '🤝',
    karteArt: 'Einladen',
  },
};

export const BUCHSTABEN: readonly Buchstabe[] = ['a', 'b', 'c'];

export function grossBuchstabe(b: Buchstabe): string {
  return b.toUpperCase();
}

export function nochEins(art: HaeppchenArt): string {
  return `Noch eins? ${ART_TEXTE[art].karteArt}`;
}

// --- Punkte, Team, Meilenstein (Schalter haeppchen_punkte, #931, #936) ---

export function punkteLaut(dazu: number, woche: number | null, meilenstein: string | null): string {
  const teile = [`${dazu} Punkte dazu`];
  if (woche !== null) {
    teile.push(`diese Woche ${woche}`);
  }
  return teile.join(', ') + '.' + (meilenstein ? ` Neuer Meilenstein: ${meilenstein}.` : '');
}

export const WEITER_ZUM_TEAM = 'Weiter zu deinem Team';
export const RANG_TITEL = 'Saison-Rangliste (du spielst mit)';

export function punkteZahl(n: number): string {
  return `${n} Punkte`;
}

export function meilensteinTitel(name: string, neu: boolean): string {
  return neu ? `Meilenstein geschafft: ${name}` : `Meilenstein: ${name}`;
}

export function meilensteinStand(n: number, von: number): string {
  return `${Math.min(n, von)} von ${von}`;
}

/** Der Name steht schon in der Pille darüber */
export const TEAM_ZAEHLT = 'Deine Übung zählt fürs Team.';

export const TEAM_WAECHST = 'Euer Team wächst noch, ab 5 zeigen wir eure gemeinsame Wirkung.';
export const TEAM_ERST_NACH_SONNTAG = 'Euren Stand zeigen wir ab Montag, nie gegen andere Teams.';

export function teamVorigeGeschafft(haeppchen: string | null | undefined): string {
  return haeppchen ? `Letzte Woche Übungsziel geschafft: ${haeppchen} Übungen.` : 'Letzte Woche Übungsziel geschafft.';
}

export function teamVorige(haeppchen: string): string {
  return `Letzte Woche: ${haeppchen} Übungen.`;
}

export function punkteWoche(n: number): string {
  return `${n} Punkte diese Woche`;
}

export function meilensteinBalken(name: string, n: number, von: number): string {
  return `Meilenstein ${name}: ${Math.min(n, von)} von ${von}`;
}
