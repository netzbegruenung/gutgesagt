import { Einwurf } from '../services/einwurf.service';
import { TITEL_BEISPIELE } from '../shared/schreibregeln';
import { plattformAusUrl, plattformName } from '../shared/plattform';
import { FangkorbFilter, FangkorbTab, passtZumFilter, passtZumTab } from './fangkorb-filter';

/**
 * Der Stapel im Fangkorb (Schalter `fangkorb_stapel`, Startseiten-Check 13.12.2026,
 * Glossar „Stapel“): eine Karte nach der anderen statt zwei Arbeitslisten mit allen Karten.
 * Hier steht nur die Logik ohne Angular; die Ansicht ist FangkorbStapelComponent.
 */
export const FANGKORB_STAPEL_SCHALTER = 'fangkorb_stapel';

/** Nach so vielen erledigten Karten fragt der Stapel einmal „Genug für heute?“. */
export const GENUG_NACH = 3;

/** Die Texte des Stapels an einer Stelle, kurz („dumb it down“, Sebastian 13.12.). */
export const STAPEL_TEXTE = {
  satzFrage: 'Was ist der Punkt? Ein Satz.',
  /** Was man selbst sagen will, nicht die Aussage, auf die man antwortet: Der Satz wird später ihr Titel (Glossar „Satz“). */
  satzBeispiel: `Zum Beispiel: ${TITEL_BEISPIELE.gut[0]}.`,
  satzSpeichern: 'Satz speichern',
  satzFehlt: 'Schreib erst einen Satz.',
  speichernFehler: 'Der Satz konnte gerade nicht gespeichert werden. Versuch es gleich noch einmal.',
  ausformulieren: 'Antwort schreiben',
  ueberspringen: 'Überspringen',
  passtNicht: 'Passt nicht',
  original: 'Original ansehen',
  bild: 'Bild ansehen',
  /** Die Rückmeldung nach „Satz speichern“: Wirkung statt Punkte. */
  gespeichert: 'Gespeichert. Jetzt kann jemand die Antwort schreiben.',
  /** Nach „Passt nicht“: nur für diese Runde weggelegt, nicht verworfen. */
  weggelegt: 'Okay, für heute weggelegt.',
  genugTitel: 'Genug für heute?',
  genugText: 'Danke. Deine Sätze helfen beim Antworten.',
  genugFertig: 'Fertig',
  genugWeiter: 'Noch einer',
  alleGesehen: 'Du hast alle angesehen.',
  vonVorn: 'Noch einmal von vorn',
  alleAnsehen: 'Alle ansehen',
  zumStapel: 'Eins nach dem anderen',
  filter: 'Filter',
} as const;

/** Was an einer Karte als Nächstes dran ist: ein Satz oder die Antwort. */
export function arbeitDerKarte(einwurf: Einwurf): FangkorbTab {
  return passtZumTab(einwurf, 'ausformulieren', true) ? 'ausformulieren' : 'destillieren';
}

function zeit(einwurf: Einwurf): number {
  const millis = new Date(einwurf.created_at).getTime();
  return Number.isNaN(millis) ? 0 : millis;
}

/**
 * Höchstens so viele fremde Karten mit Satz in Folge, dann kommt eine offene, solange es noch
 * eine gibt (Maintainer 13.12.2026: „So nehmen, nach 3 offen“): Karten mit Satz bieten nur
 * „Ausformulieren“, das dauert; jede dritte Karte bleibt schnell erledigbar.
 */
export const SATZ_IN_FOLGE_HOECHSTENS = 2;

/** Fremd und mit Satz: fehlt nur noch die Antwort. */
export function istFremdMitSatz(einwurf: Einwurf): boolean {
  return einwurf.ist_eigener_einwurf !== true && arbeitDerKarte(einwurf) === 'ausformulieren';
}

/** Rang der vier Gruppen im Stapel, kleiner = früher (siehe stapelReihe). */
const RANG: Record<'eigen' | 'fremd', Record<FangkorbTab, number>> = {
  eigen: { destillieren: 0, ausformulieren: 1 },
  fremd: { ausformulieren: 2, destillieren: 3 },
};

/**
 * Die Reihenfolge im Stapel: eigene Einwürfe zuerst, darin die offenen vor den destillierten,
 * dann die fremden destillierten (mit Satz, fehlt nur noch die Antwort), dann die fremden
 * offenen; je Gruppe neueste zuerst. Fremde mit Satz vorn (Maintainer 13.12.2026): so wird
 * aus der Arbeit anderer schneller eine Antwort, statt dass sie hinter neuen Einwürfen liegt.
 * Bei eigenen bleibt es umgekehrt: den Satz zum eigenen Einwurf kann nur man selbst am besten.
 * Nach SATZ_IN_FOLGE_HOECHSTENS fremden mit Satz in Folge zieht die Reihe die nächste fremde
 * offene vor, solange es eine gibt. `satzInFolge` sagt, wie viele fremde mit Satz die Person
 * direkt davor schon gesehen hat: Der Stapel baut die Reihe nach jeder Karte neu (ohne die
 * erledigten und übersprungenen), ohne diesen Zähler finge die Folge jedes Mal bei null an.
 * Verworfenes und Ausformuliertes kommen nicht in den Stapel (sie haben keine nächste Arbeit
 * bzw. wurden weggelegt), ebensowenig was `ausser` nennt (in dieser Runde erledigt oder
 * übersprungen). Die Plattform-Filter der Liste gelten auch hier; „nur meine“ nicht, denn die
 * eigenen stehen ohnehin vorn.
 */
export function stapelReihe(
  einwuerfe: readonly Einwurf[],
  filter: FangkorbFilter,
  ausser: ReadonlySet<string> = new Set(),
  satzInFolge = 0,
): Einwurf[] {
  const gruppe = (einwurf: Einwurf): number =>
    RANG[einwurf.ist_eigener_einwurf === true ? 'eigen' : 'fremd'][arbeitDerKarte(einwurf)];
  const sortiert = einwuerfe
    .filter((einwurf) => !ausser.has(einwurf.id))
    .filter((einwurf) => passtZumFilter(einwurf, { ...filter, nurMeine: false }))
    .filter((einwurf) => passtZumTab(einwurf, 'destillieren', false) || passtZumTab(einwurf, 'ausformulieren', false))
    .sort((links, rechts) => gruppe(links) - gruppe(rechts) || zeit(rechts) - zeit(links));
  return mitOffenenDazwischen(sortiert, satzInFolge);
}

/**
 * Zieht nach SATZ_IN_FOLGE_HOECHSTENS fremden mit Satz die nächste fremde offene vor. Eigene
 * stehen vorn und zählen nicht; nach den eigenen folgen nur noch fremde, die offenen hinten.
 */
function mitOffenenDazwischen(sortiert: Einwurf[], satzInFolge: number): Einwurf[] {
  const reihe: Einwurf[] = [];
  const offen = sortiert.filter((einwurf) => einwurf.ist_eigener_einwurf !== true && !istFremdMitSatz(einwurf));
  let folge = satzInFolge;
  for (const einwurf of sortiert) {
    if (reihe.includes(einwurf)) {
      continue;
    }
    if (istFremdMitSatz(einwurf) && folge >= SATZ_IN_FOLGE_HOECHSTENS) {
      const vorgezogen = offen.find((kandidat) => !reihe.includes(kandidat));
      if (vorgezogen) {
        reihe.push(vorgezogen);
        folge = 0;
      }
    }
    reihe.push(einwurf);
    folge = istFremdMitSatz(einwurf) ? folge + 1 : 0;
  }
  return reihe;
}

/** „vor 3 Stunden“, „vor 2 Tagen“: grob reicht über einer Karte. */
export function wannKurz(iso: string, jetzt: number = Date.now()): string {
  const millis = new Date(iso).getTime();
  if (Number.isNaN(millis)) {
    return '';
  }
  const stunden = Math.floor((jetzt - millis) / 3_600_000);
  if (stunden < 1) {
    return 'gerade eben';
  }
  if (stunden < 24) {
    return stunden === 1 ? 'vor 1 Stunde' : `vor ${stunden} Stunden`;
  }
  const tage = Math.floor(stunden / 24);
  return tage === 1 ? 'vor 1 Tag' : `vor ${tage} Tagen`;
}

/** Die Zeile über der Karte: warum gerade diese, woher, wie alt. */
export function grundZeile(einwurf: Einwurf, jetzt: number = Date.now()): string {
  const wer = einwurf.ist_eigener_einwurf === true ? 'Dein Fundstück' : 'Fundstück';
  const plattform = plattformAusUrl(einwurf.url);
  // „Web“ sagt nichts: nur echte Plattformen nennen
  return [wer, plattform && plattform !== 'web' ? plattformName(plattform) : null, wannKurz(einwurf.created_at, jetzt)]
    .filter((teil) => !!teil)
    .join(' · ');
}

/** Der Satz, an dem das Ausformulieren ansetzt: der eigene, sonst der erste fremde. */
export function satzDerKarte(einwurf: Einwurf): string | null {
  const eigener = einwurf.own_draft?.trim();
  if (eigener) {
    return eigener;
  }
  return (einwurf.drafts ?? []).map((satz) => satz.sentence.trim()).find((satz) => !!satz) ?? null;
}
