import { Einwurf } from '../services/einwurf.service';
import { TITEL_BEISPIELE } from '../shared/schreibregeln';
import { FundArt, Stufe } from '../shared/stufen-bild/stufen-bild';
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
  /**
   * Überschriften der Arbeit, nur für Screenreader: Was dran ist, zeigt das Stufen-Bild (V3,
   * Sebastian 17.12.2026; bis dahin sichtbar mit der Schrittzeile „① … → ② Antwort“).
   */
  ueberschriftSatz: 'Was ist der Punkt?',
  ueberschrift: 'Mach eine Antwort draus',
  satzFrage: 'Dein Satz',
  /** Was man selbst sagen will, nicht die Aussage, auf die man antwortet: Der Satz wird später ihr Titel (Glossar „Satz“). */
  satzBeispiel: `Zum Beispiel: ${TITEL_BEISPIELE.gut[0]}.`,
  satzSpeichern: 'Satz speichern',
  satzFehlt: 'Schreib erst einen Satz.',
  speichernFehler: 'Der Satz konnte gerade nicht gespeichert werden. Versuch es gleich noch einmal.',
  ausformulieren: 'Antwort schreiben',
  /** Legt die Karte nach hinten; nach „Noch einmal von vorn“ kommt sie wieder (bis 17.12.2026 „Überspringen“). */
  ueberspringen: 'Später',
  /** Legt die Karte für diese Runde weg, verwirft nicht (bis 17.12.2026 „Passt nicht“). */
  passtNicht: 'Nicht für mich',
  /** Die Rückmeldung nach „Satz speichern“: Wirkung statt Punkte. */
  gespeichert: 'Gespeichert. Jetzt kann jemand die Antwort schreiben.',
  /** Nach „Nicht für mich“: nur für diese Runde weggelegt, nicht verworfen, für andere bleibt es. */
  weggelegt: 'Okay, kommt diese Runde nicht wieder. Für andere bleibt es da.',
  genugTitel: 'Genug für heute?',
  genugText: 'Danke. Deine Sätze helfen beim Antworten.',
  genugFertig: 'Fertig',
  genugWeiter: 'Noch einer',
  alleGesehen: 'Du hast alle angesehen.',
  vonVorn: 'Noch einmal von vorn',
  alleAnsehen: 'Alle ansehen',
  zumStapel: 'Eins nach dem anderen',
  /** Nach einem Weg am Braunbrocken: zur nächsten Karte, der Braunbrocken ist erledigt. */
  weiter: 'Weiter',
  filter: 'Filter',
} as const;

/** Mehr Blätter liegen nie hinter der Karte (Maintainer 22.12.2026). */
export const BLAETTER_HOECHSTENS = 10;
/** Bis hierher je Fund ein Blatt, darüber je angefangene zwei Funde eins („Je 2 Funde 1 Blatt“, 22.12.2026). */
const EINZELNE_BLAETTER = 5;

/** Ein Blatt hinter der Karte: Ränder in px gegen die Karte, Drehung in Grad, ob eine Ecke fehlt. */
export interface StapelBlatt {
  id: string;
  links: number;
  rechts: number;
  /** Wie weit das Blatt unten weiter hervorschaut: längere Funde sind höhere Zettel. */
  mehr: number;
  drehung: number;
  ecke: boolean;
}

/** Kleine feste Zahl aus der Kennung (FNV-1a): derselbe Fund liegt bei jedem Laden gleich da. */
function streuwert(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
  }
  return h;
}

/**
 * Die Blätter hinter der Karte: bis fünf wartende Funde je eins, darüber je zwei eins, höchstens BLAETTER_HOECHSTENS. Nur ein
 * Gefühl, wie viele da liegen (Rückmeldung 16.12.2026): Der Stapel nennt weiter keine Gesamtzahl.
 */
export function stapelBlaetter(danach: readonly Einwurf[]): StapelBlatt[] {
  const n = danach.length;
  const zahl = n <= EINZELNE_BLAETTER ? n : EINZELNE_BLAETTER + Math.ceil((n - EINZELNE_BLAETTER) / 2);
  return danach.slice(0, Math.min(zahl, BLAETTER_HOECHSTENS)).map((einwurf) => {
    const h = streuwert(einwurf.id);
    return {
      id: einwurf.id,
      links: (h % 6) - 2,
      rechts: ((h >>> 4) % 6) - 2,
      mehr: Math.min(3, Math.floor((einwurf.content?.length ?? 0) / 80)),
      drehung: (((h >>> 8) % 21) - 10) / 10,
      ecke: (h >>> 16) % 4 === 0,
    };
  });
}

/**
 * Die Stufe einer Karte im Stufen-Bild: ohne Satz der Fund, mit Satz der Satz (die Antwort ist
 * dann das, was als Nächstes dran ist).
 */
export function stufeDerKarte(einwurf: Einwurf): Stufe {
  return arbeitDerKarte(einwurf) === 'ausformulieren' ? 'satz' : 'fund';
}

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

/** Der Satz, an dem das Ausformulieren ansetzt: der eigene, sonst der erste fremde. */
export function satzDerKarte(einwurf: Einwurf): string | null {
  const eigener = einwurf.own_draft?.trim();
  if (eigener) {
    return eigener;
  }
  return (einwurf.drafts ?? []).map((satz) => satz.sentence.trim()).find((satz) => !!satz) ?? null;
}

/** Wer es abgelegt hat, wie auf den Karten der Liste: „Du“, ein Name, „Mitglied“; null, wenn der Server nichts dazu sagt. */
export function einwurfVon(einwurf: Einwurf | null | undefined): string | null {
  if (!einwurf || (!einwurf.submitted_by && einwurf.ist_eigener_einwurf == null)) {
    return null;
  }
  return einwurf.ist_eigener_einwurf ? 'Du' : einwurf.submitted_by_name || 'Mitglied';
}

/**
 * Die Kopfzeile der Fund-Karte, überall derselbe Satz (Maintainer 22.12.2026): Material, kein Angriff. `von` wie
 * in der Liste: „Du“, ein Name, „Mitglied“ oder nichts, wenn der Server nichts dazu sagt.
 */
export function fundZeile(von: string | null, art: FundArt = 'gold'): string {
  const was = art === 'braun' ? 'Mist' : 'Gold';
  if (von === 'Du') {
    return `Du hast ${was} gefunden`;
  }
  if (!von || von === 'Mitglied') {
    return `Jemand hat ${was} gefunden`;
  }
  return `${von} hat ${was} gefunden`;
}
