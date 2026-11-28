import { Einwurf } from '../../services/einwurf.service';
import { KETTEN_ICONS } from '../../shared/fangkorb-texte';

/** Die Ueberschrift des Fund-Moments (Entscheidung 28.11.2026, V4). */
export const FUND_MOMENT_TITEL = 'Aus dem Fund ist ein Beitrag geworden.';

/** Eine Zeile der Kette im Fund-Moment: „📥 gefunden von Mira K.“ */
export interface FundZeile {
  icon: string;
  wer: string;
  /** „dir“, der Anzeigename wie auf Karte und Satz, oder „jemandem“. */
  name: string;
}

/**
 * Wie eine Person in der Kette heisst, aus dem, was Karte und Satz schon zeigen: die
 * Person selbst „dir“, sonst ihr Anzeigename. Ohne Namen, aber als bekannte andere
 * Person „jemandem“. Weiss der Server niemanden (Einwurf ohne Sitzung: weder eigen noch
 * fremd), faellt die Zeile weg (null).
 */
export function nameInDerKette(eigen: boolean | null | undefined, name: string | null | undefined): string | null {
  if (eigen === true) {
    return 'dir';
  }
  const anzeige = name?.trim();
  if (anzeige) {
    return anzeige;
  }
  return eigen === false ? 'jemandem' : null;
}

/**
 * Die Zeilen des Fund-Moments: wer den Einwurf gefunden, wer ihn auf den Punkt gebracht
 * und wer ihn ausformuliert hat. Nur, wenn der eben gespeicherte Beitrag aus einem
 * destillierten Satz entstanden ist: Die Verknuepfung des Einwurfs mit diesem Beitrag
 * nennt ihren Satz (``draft_id``), und der Satz steht unter den Saetzen des Einwurfs.
 * Sonst null, dann bleibt es bei der Quittung.
 *
 * Keine neuen Daten: Namen und Kennzeichen kommen aus der Einwurf-Antwort, die die
 * Ergebnisseite ohnehin laedt. Eine Team-Zeile gibt es nicht (Wortlaut liegt bei Jura).
 */
export function fundKette(einwurf: Einwurf, beitragId: string): FundZeile[] | null {
  return fundKetteMit(einwurf, beitragId, 'dir');
}

/**
 * Wie fundKette, aber mit dem Namen der Person, die ausformuliert hat, fuer die
 * Beitragsseite: dort ist das der Autor des Beitrags, nicht zwingend die Person, die
 * ihn ansieht. Ohne Namen (null) faellt die letzte Zeile weg.
 */
export function fundKetteMit(einwurf: Einwurf, beitragId: string, ausformuliertVon: string | null): FundZeile[] | null {
  const link = (einwurf.links ?? []).find((verknuepfung) => verknuepfung.content_id === beitragId);
  const satz = link?.draft_id ? (einwurf.drafts ?? []).find((s) => s.id === link.draft_id) : undefined;
  if (!satz) {
    return null;
  }
  const zeilen: FundZeile[] = [];
  const einwerfer = nameInDerKette(einwurf.ist_eigener_einwurf, einwurf.submitted_by_name);
  if (einwerfer) {
    zeilen.push({ icon: KETTEN_ICONS.einwerfen, wer: 'gefunden von', name: einwerfer });
  }
  const destillierer = nameInDerKette(satz.ist_eigener_satz, satz.user_name);
  if (destillierer) {
    zeilen.push({ icon: KETTEN_ICONS.destillieren, wer: 'auf den Punkt gebracht von', name: destillierer });
  }
  if (ausformuliertVon) {
    zeilen.push({ icon: KETTEN_ICONS.verfassen, wer: 'ausformuliert von', name: ausformuliertVon });
  }
  return zeilen;
}

/** Der Moment fuer Screenreader in einem Satz: Ueberschrift und Kette. */
export function fundMomentAnsage(zeilen: FundZeile[]): string {
  const kette = zeilen.map((zeile) => `${zeile.wer} ${zeile.name}`).join(', ');
  return `${FUND_MOMENT_TITEL} ${kette.charAt(0).toUpperCase()}${kette.slice(1)}.`;
}
