import { Buchstabe, HaeppchenArt } from '../services/haeppchen.service';

/**
 * Alle sichtbaren Texte des Kontern-Häppchens an einer Stelle (Klickdummy v10, 08.12.2026):
 * je Bildschirm ein Ziel, ein Hauptknopf, wenig Text, Icons mit zwei, drei Wörtern.
 */

export const HAEPPCHEN_NAME = 'Kontern-Häppchen';

export const EINSTIEG_KNOPF = '🥨 In 1 Minute kontern üben';
export const EINSTIEG_FRAGE = 'Was sagst du darauf?';

/** „Später“ hat den Stand gemerkt: der Knopf auf der Startseite führt zurück. */
export function weiterUebenKnopf(nochSchritte: number): string {
  return `🥨 Weiterüben: noch ${nochSchritte} ${nochSchritte === 1 ? 'Schritt' : 'Schritte'}`;
}

export const SPAETER = 'Später';
export const SPAETER_GEMERKT = 'Gemerkt. Du machst genau da weiter, wo du warst.';

/** Die drei Schritte der Leiste (nicht „posten“: die Übung endet mit der Regel). */
export const SCHRITTE: readonly string[] = ['🗨️ wählen', '💡 verstehen', '📌 merken'];

export const UEBERSPRINGEN = 'Überspringen';
export const WARUM_KNOPF = 'Warum wirkt das?';
export const WEITER = 'Weiter';
export const VERSTANDEN_WEITER = 'Verstanden, weiter';
export const DEIN_TIPP = 'dein Tipp';
export const GESCHAFFT = 'Geschafft';
export const SO_KLINGT_DAS = 'So klingt das:';
export const NEUES_AB_MONTAG = 'Neues Häppchen ab Montag';
export const DIESE_WOCHE_GESCHAFFT = 'Diese Woche geschafft';
export const SPICKZETTEL_OEFFNEN = 'Spickzettel ansehen';
export const SPICKZETTEL_LEER = 'Noch keine Regel im Spickzettel.';
export const ZUR_SUCHE = 'Zur Suche';
export const ZUR_STARTSEITE = 'Zur Startseite';
export const QUELLE = 'Quelle:';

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
export const ZUM_NEUEN_HAEPPCHEN = 'Zum neuen Häppchen';
export const MIT_QUELLE = 'mit Quelle';
/** „🥨 3 Häppchen geübt“, aus den gemerkten Wochen im Browser. */
export function geuebtZeile(n: number): string {
  return n === 1 ? '1 Häppchen geübt' : `${n} Häppchen geübt`;
}

export const LEER =
  'Gerade gibt es hier kein Häppchen. Komm gern wieder, wann du magst.';
export const LADEFEHLER = 'Das Häppchen konnte gerade nicht geladen werden. Die Seite versucht es weiter.';

/** „📌 Neu im Spickzettel · 3 von 6“ oder, schon drin, „📌 Im Spickzettel · 3 von 6“. */
export function spickzettelZeile(neu: boolean, n: number, m: number): string {
  return `${neu ? 'Neu im Spickzettel' : 'Im Spickzettel'} · ${n} von ${m}`;
}

export interface ArtTexte {
  /** Etikett über der Aussage auf der Startseite */
  einstiegEtikett: string;
  /** Überschrift beim Wählen */
  frage: string;
  /** Chip neben der Frage, optional */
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
  /** Etikett der Merkkarte */
  karteArt: string;
  /** „Noch eins? …“ führt zu dieser Art */
  ueben: string;
}

export const ART_TEXTE: Record<HaeppchenArt, ArtTexte> = {
  antworten: {
    einstiegEtikett: 'Diese Woche liest du oft',
    frage: 'Was wirkt?',
    hinweis: '👀 viele lesen mit',
    eigenerEntwurf: false,
    beste: (b) => `${b} wirkt am besten`,
    genau: (b) => `Genau: ${b} wirkt`,
    daneben: (b) => `Knapp daneben: ${b} wirkt besser`,
    hilfe: 'Achte darauf, welche Antwort zeigt, was man gewinnt.',
    alleDrei: 'So wirken alle drei',
    karteArt: '💬 Antworten',
    ueben: '💬 Antworten üben',
  },
  nachfragen: {
    einstiegEtikett: 'Diese Woche hörst du oft',
    frage: 'Was öffnet?',
    eigenerEntwurf: false,
    beste: (b) => `${b} öffnet am besten`,
    genau: (b) => `Genau: ${b} öffnet`,
    daneben: (b) => `Knapp daneben: ${b} öffnet mehr`,
    hilfe: 'Achte darauf, welche Frage wirklich wissen will, wie es gemeint ist.',
    alleDrei: 'So passen alle drei',
    karteArt: '❓ Nachfragen',
    ueben: '❓ Nachfragen üben',
  },
  einladen: {
    einstiegEtikett: 'Diese Woche üben',
    frage: 'Was lädt ein?',
    eigenerEntwurf: true,
    beste: (b) => `${b} lädt am besten ein`,
    genau: (b) => `Genau: ${b} lädt ein`,
    daneben: (b) => `Knapp daneben: ${b} lädt besser ein`,
    hilfe: 'Achte darauf, welche Antwort die Wahl bei den anderen lässt.',
    alleDrei: 'So passen alle drei',
    karteArt: '🤝 Einladen',
    ueben: '🤝 Einladen üben',
  },
};

export const BUCHSTABEN: readonly Buchstabe[] = ['a', 'b', 'c'];

export function grossBuchstabe(b: Buchstabe): string {
  return b.toUpperCase();
}

export function nochEins(art: HaeppchenArt): string {
  return `Noch eins? ${ART_TEXTE[art].ueben}`;
}

// --- Punkte, Team, Meilenstein (Schalter haeppchen_punkte, #931, #936) ---

export function punkteLaut(dazu: number, woche: number | null, meilenstein: string | null): string {
  const teile = [`${dazu} Punkte dazu`];
  if (woche !== null) {
    teile.push(`diese Woche ${woche}`);
  }
  return teile.join(', ') + '.' + (meilenstein ? ` Neuer Meilenstein: ${meilenstein}.` : '');
}

export function teamZiel(ziel: number): string {
  return `Ziel diese Woche: ${ziel} Häppchen`;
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
export const TEAM_ZAEHLT = 'Dein Häppchen zählt fürs Team.';

export const TEAM_WAECHST = 'Euer Team wächst noch, ab 5 zeigen wir eure gemeinsame Wirkung.';
export const TEAM_ERST_NACH_SONNTAG = 'Euren Stand zeigen wir ab Montag, nie gegen andere Teams.';

export function teamVorigeGeschafft(haeppchen: string | null | undefined): string {
  return haeppchen ? `Letzte Woche Häppchen-Ziel geschafft: ${haeppchen} Häppchen.` : 'Letzte Woche Häppchen-Ziel geschafft.';
}

export function teamVorige(haeppchen: string): string {
  return `Letzte Woche: ${haeppchen} Häppchen.`;
}

export function punkteWoche(n: number): string {
  return `${n} Punkte diese Woche`;
}

export function meilensteinBalken(name: string, n: number, von: number): string {
  return `Meilenstein ${name}: ${Math.min(n, von)} von ${von}`;
}
