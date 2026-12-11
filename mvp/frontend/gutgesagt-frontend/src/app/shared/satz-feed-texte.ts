/**
 * Texte des Satz-Feeds (Glossar „Satz-Feed“, Jura-Akte 08.12.2026 „Satz-Feed ohne Häkchen“).
 *
 * Ein Satz erscheint ohne Namen auf der Startseite nur, wenn seine Autorin ihn unter dem
 * eigenen Satz mit dem Knopf freigibt. Über dem Knopf steht die Erklärung in Ich-Form; ihre
 * Kennung wird mit der Freigabe gespeichert (Nachweis, Art. 7 Abs. 1 DSGVO). Wer den
 * Wortlaut ändert, vergibt eine neue Kennung und trägt sie im Backend ein
 * (domain/satz_feed.py, STARTSEITE_ERKLAERUNGEN); die alte bleibt dort stehen.
 */
export const STARTSEITE_ERKLAERUNG = {
  kennung: 'startseite-satz-2026-12-08',
  text:
    'Ich willige ein, dass dieser Satz ohne meinen Namen für alle sichtbar auf der Startseite ' +
    'steht, auch für Suchmaschinen. Angemeldete sehen ihn im Fangkorb weiter mit meinem Namen. ' +
    'Ich kann ihn jederzeit mit ‚Von der Startseite nehmen‘ herunternehmen; was bis dahin kopiert ' +
    'oder gefunden wurde, holt das nicht zurück.',
} as const;

/** Content-Typ einer Meldung zu einem Satz im Feed (Backend domain/satz_feed.py, MELDE_TYP). */
export const SATZ_MELDE_TYP = 'feed_satz';

export const STARTSEITE_KNOPF = 'Ja, ohne Namen auf die Startseite';
export const STARTSEITE_ZURUECK_KNOPF = 'Von der Startseite nehmen';
/** Steht nach der Freigabe über „Von der Startseite nehmen“. */
export const STARTSEITE_FREIGEGEBEN =
  'Freigegeben: Nach einer Wartezeit steht dein Satz ohne deinen Namen auf der Startseite. Änderst du ihn, verschwindet er dort, bis du ihn neu freigibst.';

/** Steht statt „Freigegeben …“, solange eine Meldung zum Satz offen ist (Jura 08.12.2026, SOLL). */
export const STARTSEITE_GEMELDET = 'Gemeldet, wird geprüft.';

/** Statt des Knopfs, wenn der Satz den Hinweis des Einwurfs übernimmt (Jura 08.12.2026, MUSS). */
export const STARTSEITE_AUS_DEM_HINWEIS =
  'Dieser Satz übernimmt den Hinweis des Einwurfs. Formuliere ihn mit eigenen Worten, dann kannst du ihn für die Startseite freigeben.';

/**
 * Am Satz, wenn die Moderation ihn von der Startseite genommen hat (Art. 17 DSA, Jura
 * 08.12.2026): Grund und Rechtsbehelfe. Davor steht der Grund, danach die Kontaktadresse.
 */
export const STARTSEITE_GESPERRT_VOR = 'Die Moderation hat diesen Satz von der Startseite genommen: ';
export const STARTSEITE_GESPERRT_NACH = '. Nicht einverstanden? Schreib an ';
export const STARTSEITE_GESPERRT_ENDE =
  '; du kannst auch vor Gericht gehen und, soweit der DSA das vorsieht, eine zugelassene Streitbeilegungsstelle anrufen.';

/**
 * Ob der Satz den Hinweis des Einwurfs übernimmt: ohne Links, Satzzeichen und
 * Groß-/Kleinschreibung gleich, ihn enthaltend oder ein Stück aus ihm. Enthalten und Stück
 * zählen erst ab STUECK_MIN_WOERTER Wörtern im Satz; bei kürzeren nur „gleich“ (sonst bekäme
 * „Nein.“ keinen Knopf). Gleich im Backend (domain/satz_feed.py, ``uebernimmt_hinweis``),
 * das solche Sätze nie zeigt.
 */
export const STUECK_MIN_WOERTER = 4;

export function uebernimmtHinweis(satz: string | null | undefined, hinweis: string | null | undefined): boolean {
  const normal = (text: string | null | undefined) =>
    (text ?? '')
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .join(' ');
  const s = normal(satz);
  const h = normal(hinweis);
  if (!s || !h) {
    return false;
  }
  if (s === h) {
    return true;
  }
  if (s.split(' ').length < STUECK_MIN_WOERTER) {
    return false;
  }
  return ` ${h} `.includes(` ${s} `) || ` ${s} `.includes(` ${h} `);
}

/** Grobes Alter eines Satzes im Feed: „heute“, „gestern“, „vor 3 Tagen“. */
export function alterText(tage: number): string {
  if (tage <= 0) {
    return 'heute';
  }
  if (tage === 1) {
    return 'gestern';
  }
  return `vor ${tage} Tagen`;
}

/** Wenn die Freigabe nicht klappt und der Server keinen Grund nennt. */
export const STARTSEITE_FEHLER = 'Das hat nicht geklappt. Versuch es gleich noch einmal.';
