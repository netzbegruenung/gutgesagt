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
