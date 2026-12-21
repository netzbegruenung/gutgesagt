/**
 * Die Regeln der kleinen Rundgang-Angebote ohne Angular (Navigation v1.9.0, 20.12.2026): Nichts
 * startet von selbst. Nach vier ersten Malen bietet die App einmal einen kurzen Rundgang an, ein
 * kleines, wegklickbares Angebot. Der Vermerk „beantwortet“ liegt je Auslöser im Browser; sein
 * Name trägt „angeboten“, damit „Mein Konto wie neu ansehen“ ihn zurücksetzt
 * (gesehenMerkerLoeschen in konto-menue.component.ts).
 */

import { RundgangId } from './rundgang-daten';
import { aufKernweg } from '../shared/buehne/buehne-regel';
import { PFLICHTSEITEN, liegtAuf } from './rundgang-logik';

export type AngebotAusloeser = 'suche' | 'mitschreiben' | 'fundstueck' | 'level';

export interface AngebotText {
  rundgang: RundgangId;
  /** Browser-Vermerk, dass das Angebot beantwortet ist. */
  schluessel: string;
  /** Der Satz unter „Kurzer Rundgang?“. */
  satz: string;
  /** Nur mit Konto: ohne Konto gibt es die Seiten oder den Rundgang nicht. */
  nurAngemeldet: boolean;
}

export const ANGEBOT_TITEL = 'Kurzer Rundgang?';

export const ANGEBOTE: Readonly<Record<AngebotAusloeser, AngebotText>> = {
  suche: {
    rundgang: 'antwort-finden',
    schluessel: 'gutgesagt-angebot-suche-angeboten',
    satz: 'Gerade zum ersten Mal gesucht? Zwei Minuten: Antwort finden und kopieren.',
    nurAngemeldet: false,
  },
  mitschreiben: {
    rundgang: 'mitmachen',
    schluessel: 'gutgesagt-angebot-mitschreiben-angeboten',
    satz: 'Zum ersten Mal beim Mitschreiben? Drei Schritte zeigen, wo was liegt.',
    nurAngemeldet: true,
  },
  fundstueck: {
    rundgang: 'fangkorb',
    schluessel: 'gutgesagt-angebot-fundstueck-angeboten',
    satz: 'Erstes Fundstück? Kurz gezeigt, wie aus einem Fund eine Antwort wird.',
    nurAngemeldet: true,
  },
  level: {
    rundgang: 'fortschritt',
    schluessel: 'gutgesagt-angebot-level-angeboten',
    satz: 'Das erste Level ist geschafft. Ein kurzer Blick, was Punkte und Teams bringen.',
    nurAngemeldet: true,
  },
};

export const ANGEBOT_AUSLOESER = Object.keys(ANGEBOTE) as AngebotAusloeser[];

/** Ab diesem Level gilt „das erste Level geschafft“ (Level 1 ist der Anfang). */
export const ERSTES_LEVEL = 2;

/** Welcher erste Besuch einer Seite einen Auslöser meldet; null: keiner. */
export function ausloeserFuerUrl(url: string): AngebotAusloeser | null {
  if (liegtAuf(url, '/result')) return 'suche';
  if (liegtAuf(url, '/mitschreiben')) return 'mitschreiben';
  if (liegtAuf(url, '/fangkorb')) return 'fundstueck';
  return null;
}

export interface AngebotLage {
  url: string;
  angemeldet: boolean;
  /** Ein Rundgang läuft oder startet gerade. */
  rundgangLaeuft: boolean;
  dialogOffen: boolean;
}

/**
 * Das Angebot, das jetzt dran ist: das älteste wartende, soweit die Lage es zulässt; sonst null.
 * Auf der Startseite steht die Gruß-Blase mit ihrer Aktion, auf Pflichtseiten (Anmeldung,
 * Einwilligung, Einladung) die Frage der Seite, auf dem Kernweg (Treffer, Beitrag, Varianten) hat die
 * Antwort zum Kopieren das Wort: dort kein Angebot. Es kommt auf der nächsten freien Seite.
 */
export function angebotJetzt(wartend: readonly AngebotAusloeser[], lage: AngebotLage): AngebotAusloeser | null {
  if (lage.rundgangLaeuft || lage.dialogOffen) return null;
  if (aufKernweg(lage.url) || liegtAuf(lage.url, '/search') || PFLICHTSEITEN.some((s) => liegtAuf(lage.url, s))) return null;
  return wartend.find((a) => lage.angemeldet || !ANGEBOTE[a].nurAngemeldet) ?? null;
}

/** Der Auslöser, dessen Angebot zu diesem Rundgang gehört (ein Start über Hilfe beantwortet es). */
export function ausloeserFuerRundgang(id: RundgangId): AngebotAusloeser | null {
  return ANGEBOT_AUSLOESER.find((a) => ANGEBOTE[a].rundgang === id) ?? null;
}
