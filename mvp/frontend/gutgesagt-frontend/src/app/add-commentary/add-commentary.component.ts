import { ChangeDetectorRef, Component, DestroyRef, ElementRef, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, ViewChild, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TextFieldModule } from '@angular/cdk/text-field';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSelectModule } from '@angular/material/select';
import { MatDialog } from '@angular/material/dialog';
import { fromEvent, merge } from 'rxjs';
import { filter, take } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { CommentaryService } from '../services/commentary.service';
import { VotingService } from '../services/voting.service';
import { LoggingService } from '../services/logging.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';
import { AddCommentaryRequest, AddCommentaryResponse, Commentary } from '../services/dtos/commentaryDtos';
import { BeitragskarteComponent } from '../beitragskarte/beitragskarte.component';
import { KartenDaten, adresseKurz, ausSuchergebnis } from '../beitragskarte/karten-daten';
import { VORLAGE_HINWEIS_GEBEN, VORLAGE_PARAM, Vorlage, vorlageHinweis } from '../beitragsformular/vorlage';
import { hinweisDialogOeffnen } from '../shared/hinweis/hinweis-dialog.component';
import { ReferenceInputComponent } from '../reference-input/reference-input.component';
import { SHARED_IMPORTS } from '../shared/shared-imports';
import type { Vorbefuellung } from '../destillieren/destillier-uebergabe.service';
import { Cc0HinweisComponent } from '../shared/cc0-hinweis/cc0-hinweis.component';
import { typFarbe } from '../shared/content-type-registry';
import { STIL_LABEL, Stil, ZWECK_LABEL, ZWECK_STANDARD, Zweck, stileFuer, stilPasst } from '../shared/zweck-stil';
import { einzeilig } from '../beitragsformular/einzeilig';
import { titelVorschlag } from '../beitragsformular/titel-vorschlag';
import {
  KommentarEntwurfWerte,
  kommentarEntwurfGespeichert,
  kommentarEntwurfHolen,
  kommentarEntwurfLoeschen,
  kommentarEntwurfSichern,
} from '../beitragsformular/kommentar-entwurf';
import { AuthService } from '../auth/auth.service';
import { ActivatedRoute } from '@angular/router';
import { EINWURF_PARAM } from '../destillieren/einwurf-adresse';
import { beanstandetesFeld, validierungsMeldung } from '../beitragsformular/speicherfehler';
import { EinwilligungHinweisComponent } from '../einwilligung/einwilligung-hinweis.component';
import { VorschlagHinweisComponent } from '../shared/vorschlag/vorschlag-hinweis.component';
import { einwilligungFehlt } from '../services/art9-einwilligung.service';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { istAussageId } from '../shared/formular-adresse';
import { AntwortAuf, AntwortAufComponent, OHNE_AUSSAGE, zuKurz } from '../beitragsformular/antwort-auf/antwort-auf.component';
import { AussageInAnfrage, aussageFuerAnfrage, themenHinweisNachSpeichern } from '../beitragsformular/aussage-fuer-anfrage';
import { Thema } from '../services/dtos/themenDtos';
import { ThemenWahl } from '../beitragsformular/themen-wahl';
import { ThemenNeueAussageComponent } from '../beitragsformular/themen-neue-aussage.component';
import { FormularInhalt, FormularStand, inhaltEinsetzen, inhaltLesen } from '../beitragsformular/reiter/formular-stand.service';
import type { ReiterFormular } from '../beitragsformular/reiter/reiter-wechsel';
import { Vorbefuellen } from '../beitragsformular/vorbefuellen';
import { AussageThemenComponent } from '../shared/themen/aussage-themen.component';
import { FormularHilfeComponent } from '../beitragsformular/formular-hilfe/formular-hilfe.component';
import { KuerzungsvorschlagComponent } from '../beitragsformular/kuerzungsvorschlag/kuerzungsvorschlag.component';
import { GegenlesenComponent } from '../beitragsformular/gegenlesen/gegenlesen.component';
import { SprachhinweisComponent } from '../shared/components/sprachhinweis/sprachhinweis.component';
import { FormularLeisteComponent } from '../beitragsformular/formular-leiste/formular-leiste.component';
import type { BeitragGespeichert } from '../beitragsformular/beitrag-gespeichert/gespeichert-adresse';
import { BeitragAnsehenService } from '../beitragsformular/beitrag-ansehen.service';
import { DublettenHinweisComponent } from '../beitragsformular/dublette/dubletten-hinweis.component';
import {
  DublettenTexte,
  Vorhanden as VorhandenBeitrag,
  dublettenHinweis,
  DUBLETTE_LEISTENHINWEIS,
  offeneEntscheidung,
  vorhandenAus,
} from '../beitragsformular/dublette/dublette';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';
import { KOMMENTAR_TEXT_MAX, KURZFASSUNG_MAX, LANGFASSUNG_MAX, TITEL_MAX } from '../shared/beitrag-grenzen';
import { einspaltig } from '../beitragsformular/gegenlesen/einspaltig';
import { herkunftOhneFundstelle } from '../beitragsformular/gegenlesen/herkunftsangaben';
import { AUFZAEHLUNG_HINWEIS, mitPunkten } from '../shared/aufzaehlung';

export { TITEL_MAX } from '../shared/beitrag-grenzen';
export const TEXT_MAX = KOMMENTAR_TEXT_MAX;
/** Zeichengrenze von X und Bluesky; nur ein Hinweis, keine Pruefung. */
export const PLATTFORM_GRENZE = KURZFASSUNG_MAX;
/** Ein Link als Herkunft in der Langfassung (hatHerkunft). */
const LINK = /\bhttps?:\/\/\S|\bwww\.\S/i;

/** Die Fassungen Kurz und Lang (#355), wie im Backend (dtos/commentary.py). */
export const KURZ_MAX = PLATTFORM_GRENZE;
export const LANG_MAX = LANGFASSUNG_MAX;

/** Die eigene Dublette: Das hat die Person schon gespeichert (#616). */
export const DUBLETTE_EIGEN_HINWEIS = 'Diese Antwort hast du schon gespeichert.';

/** Dublette von jemand anderem: die wird nicht mit der eigenen Aussage verknüpft. */
export const DUBLETTE_FREMD_HINWEIS = 'Es gibt schon eine sehr ähnliche Antwort von jemand anderem.';

/** Die Absicht geht nicht verloren - nur über einen anderen Weg. */
export const DUBLETTE_FREMD_ZUORDNEN = 'Du kannst sie dieser Aussage später über die Karte zuordnen.';

/** Hinweis, wenn der genommene vorhandene Kommentar jetzt auch an der gewaehlten Aussage haengt. */
export function dubletteVerknuepftHinweis(aussage: string): string {
  return `Diese Antwort gibt es schon – sie ist jetzt auch mit „${aussage}“ verknüpft.`;
}

/** Nach dem Zustimmen: Die Stimme ist gezaehlt, gespeichert wurde nichts. */
export const ZUGESTIMMT_HINWEIS = 'Du hast der vorhandenen Antwort zugestimmt.';

/** Der eigene vorhandene Kommentar ist gewaehlt: keine Stimme, gespeichert wurde nichts. */
export const GENOMMEN_HINWEIS = 'Du nimmst deine vorhandene Antwort.';

export const ZUSTIMMEN_FEHLGESCHLAGEN = 'Zustimmen hat nicht geklappt. Versuch es gleich noch einmal.';

/** Verknuepfen gescheitert - voruebergehend oder weil es die Aussage nicht mehr gibt. */
export const NEHMEN_FEHLGESCHLAGEN =
  'Deine vorhandene Antwort ließ sich nicht mit der Aussage verknüpfen. Versuch es noch einmal oder wähl eine andere Aussage.';

/** Der gewaehlte vorhandene ist inzwischen weg: Die Eingaben bleiben, Speichern legt neu an. */
export const VORHANDEN_WEG = 'Die vorhandene Antwort gibt es nicht mehr. Du kannst deine jetzt speichern.';

export const SPEICHERN_FEHLGESCHLAGEN =
  'Speichern hat nicht geklappt. Deine Eingaben sind noch da – versuch es gleich noch einmal.';

/** Die vorhandene Dublette mit der Anfrage, die sie gefunden hat (beitragsformular/dublette). */
export type Vorhanden = VorhandenBeitrag<AddCommentaryRequest>;

/** Die Hinweise zur Dublette, fuer den gemeinsamen Baustein. */
export const DUBLETTEN_TEXTE: DublettenTexte = {
  eigenHinweis: DUBLETTE_EIGEN_HINWEIS,
  fremdHinweis: DUBLETTE_FREMD_HINWEIS,
  fremdZuordnen: DUBLETTE_FREMD_ZUORDNEN,
  zugestimmt: ZUGESTIMMT_HINWEIS,
  genommen: GENOMMEN_HINWEIS,
  verknuepft: dubletteVerknuepftHinweis,
};

/**
 * Die optionalen Angaben zum Kommentar: Zweck mit Standard, Stil ohne Vorgabe (#357),
 * die Themen einer neuen Aussage (#455).
 */
interface OptionaleAngaben {
  zweck: Zweck;
  stil: Stil | null;
  /** Gehoeren zur Aussage, nicht zum Kommentar: gehen mit ihrem Text (aussageFuerAnfrage). */
  themen: string[];
}

/**
 * Ob unter "Mehr Angaben" schon etwas steht (Vorlage, Entwurf): Kurz, Lang, ein anderer Zweck
 * als der Standard, ein Stil oder eine Herkunft. Dann bleibt der Bereich offen, nichts
 * Eingetragenes ist versteckt.
 */
function mehrAngabenVorbelegt(werte: {
  kurz?: string | null;
  lang?: string | null;
  zweck?: string | null;
  stil?: string | null;
  references?: unknown[] | null;
}): boolean {
  return !!(
    werte.kurz ||
    werte.lang ||
    werte.stil ||
    (werte.zweck && werte.zweck !== ZWECK_STANDARD) ||
    werte.references?.length
  );
}

/** Die Felder unter "Mehr Angaben" und wie die Anfrage sie nennt (im ``loc`` einer 422). */
const MEHR_ANGABEN_FELDER = ['kurz', 'lang', 'zweck', 'stil', 'references'] as const;
const MEHR_ANGABEN_IN_ANFRAGE = ['short_text', 'long_text', 'zweck', 'style', 'references'];

/**
 * Die optionalen Angaben, wie sie im leeren Formular stehen. Ein weiteres Feld dieser
 * Art kommt hier, in `OptionaleAngaben`, in `optionaleAngabenFuerAnfrage` (die Themen
 * gehoeren zur Aussage und gehen ueber `aussageFuerAnfrage`) und, wenn die Karte es
 * zeigt, in der Vorschau dazu; Zuruecksetzen, Rueckfrage und Vorschau-Cache leiten
 * sich hieraus ab (der Cache ohne die Themen, siehe `fuerDieVorschau`).
 */
const OPTIONALE_ANGABEN_LEER: Readonly<OptionaleAngaben> = { zweck: ZWECK_STANDARD, stil: null, themen: [] };
const OPTIONALE_ANGABEN = Object.keys(OPTIONALE_ANGABEN_LEER) as (keyof OptionaleAngaben)[];

/** Die Controls der optionalen Angaben; eingepackt, weil FormBuilder ein Array sonst als Konfiguration liest. */
const OPTIONALE_ANGABEN_CONTROLS = Object.fromEntries(OPTIONALE_ANGABEN.map((feld) => [feld, [OPTIONALE_ANGABEN_LEER[feld]]]));

function gleicherWert(a: unknown, b: unknown): boolean {
  return Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => x === b[i]) : a === b;
}

/** Feld fuer Feld gleich; Arrays (die Themen) nach Inhalt. */
function gleicheAngaben<T extends object>(a: T, b: T): boolean {
  return (Object.keys(a) as (keyof T)[]).every((feld) => gleicherWert(a[feld], b[feld]));
}

/** Was die Vorschau aus den optionalen Angaben zeigt: alles ausser den Themen, die die Karte nicht zeigt. */
type VorschauAngaben = Omit<OptionaleAngaben, 'themen'>;

function fuerDieVorschau(angaben: OptionaleAngaben): VorschauAngaben {
  const { themen: _ohneThemen, ...vorschau } = angaben;
  return vorschau;
}

/** Die Rueckfrage nennt die Themen nur, wenn ihre Auswahl zu sehen ist. */
function zuruecksetzenFrage(mitThemen: boolean): BestaetigungsDialogDaten {
  return {
    titel: 'Formular zurücksetzen?',
    text: `Titel, Text, weitere Fassungen, Zweck, Stil, ${mitThemen ? 'Themen, ' : ''}Aussage und Herkunft werden geleert.`,
    ja: 'Zurücksetzen',
    nein: 'Abbrechen',
  };
}

/**
 * Das Kommentarformular: Antwort auf, Titel, Kommentar (die Mittelfassung),
 * aufklappbar die weiteren Fassungen Kurz und Lang (#355), Zweck und Stil (#357),
 * fuer eine neue Aussage ihre Themen (#455), Herkunft, Leiste - und
 * daneben (am Handy darunter) die Vorschau.
 *
 * Gespeichert wird in einem Aufruf, samt Aussage: mit ID, wenn eine gewaehlt ist,
 * sonst mit ihrem Text. Danach meldet `success` ID, Aussage und ob verknuepft
 * wurde; wohin es weitergeht, entscheidet der Workflow.
 *
 * Ist der Kommentar eine Dublette, wird nichts gespeichert und nichts verknuepft: Das
 * Formular zeigt den vorhandenen, und die Person entscheidet. Zustimmen gibt einem
 * fremden eine Stimme. Den eigenen kann sie ohne Stimme nehmen - mit Aussage schickt
 * das dasselbe noch einmal mit `vorhanden_nehmen`, und erst dann haengt er an der
 * Aussage. Beides meldet ihn ueber `vorhandenGewaehlt`. Trotzdem speichern schickt
 * dasselbe mit `trotz_dublette_von` und endet wie jedes Speichern in `success`; an der
 * Aussage haengt dann nur der neue.
 */
@Component({
  standalone: true,
  selector: 'app-add-commentary',
  templateUrl: './add-commentary.component.html',
  styleUrls: ['./add-commentary.component.scss'],
  imports: [
    ...SHARED_IMPORTS,
    EinwilligungHinweisComponent,
    VorschlagHinweisComponent,
    CommonModule,
    ReactiveFormsModule,
    TextFieldModule,
    MatButtonToggleModule,
    MatSelectModule,
    BeitragskarteComponent,
    ReferenceInputComponent,
    AntwortAufComponent,
    FormularHilfeComponent,
    GegenlesenComponent,
    SprachhinweisComponent,
    KuerzungsvorschlagComponent,
    FormularLeisteComponent,
    ThemenNeueAussageComponent,
    AussageThemenComponent,
    Cc0HinweisComponent,
    DublettenHinweisComponent,
  ],
})
export class AddCommentaryComponent implements OnChanges, OnInit, ReiterFormular {
  private readonly einwilligungZustand = inject(Art9EinwilligungZustand);
  /** Einspaltig steht das Gegenlesen kompakt unter dem Textfeld (Nutzerfuehrung 13.11.). */
  readonly einspaltig = einspaltig();
  /** Streifen ueber dem Formular in der Farbe des Kartenbands. */
  readonly typFarbe = typFarbe('commentary');
  readonly titelMax = TITEL_MAX;
  readonly textMax = TEXT_MAX;
  readonly plattformGrenze = PLATTFORM_GRENZE;
  readonly kurzMax = KURZ_MAX;
  readonly langMax = LANG_MAX;
  readonly zwecke = Object.keys(ZWECK_LABEL) as Zweck[];
  readonly zweckLabel = ZWECK_LABEL;
  readonly stilLabel = STIL_LABEL;
  /** Die Themen einer neuen Aussage (#455). */
  readonly themenWahl: ThemenWahl;
  /** Fuellt aus dem Fund nur, was die Person noch nicht selbst geschrieben hat. */
  private readonly ausFund: Vorbefuellen;

  @Input() statementText = '';
  @Input() statementId = '';
  /** Die Aussage aus der Adresse war nicht ladbar: Hinweis zeigen, Feld leer. */
  @Input() aussageHinweis: string | null = null;
  /** Aus dem Destillier-Ablauf: Satz als Titel, Link als Herkunft, der Einwurf als Kopf. */
  @Input() vorbefuellung: Vorbefuellung | null = null;
  /** Themen als Vorauswahl einer neuen Aussage ohne Einwurf (Weg „Antworten“ am Braunbrocken). */
  @Input() themenVorschlag: string[] | null = null;
  /** "Als Vorlage nehmen" (#356): das Original, dessen Text das Formular vorbelegt. */
  @Input() vorlage: Vorlage | null = null;
  /** Was der vorige Formular-Reiter mitgibt; null ohne Wechsel. */
  @Input() stand: FormularStand | null = null;
  @Output() success = new EventEmitter<BeitragGespeichert>();
  /** Den vorhandenen Kommentar gewaehlt (zugestimmt oder genommen) statt zu speichern: seine ID. */
  @Output() vorhandenGewaehlt = new EventEmitter<string>();

  @ViewChild(ReferenceInputComponent) referenceInput?: ReferenceInputComponent;
  @ViewChild(ReferenceInputComponent, { read: ElementRef }) private herkunftFeld?: ElementRef<HTMLElement>;
  @ViewChild(AntwortAufComponent) antwortAuf?: AntwortAufComponent;
  /** Der Kasten mit der Wahl zur Dublette; die Leiste am Handy springt dorthin. */
  @ViewChild(DublettenHinweisComponent, { read: ElementRef }) dublettenKasten?: ElementRef<HTMLElement>;

  readonly commentaryForm: FormGroup;

  /** Die Aussage aus der Adresse, fuer den Antwort-auf-Block. */
  aussageAusAdresse: AntwortAuf = OHNE_AUSSAGE;
  /**
   * Die Aussage des Originals beim Weiterschreiben (17.12.2026: „Aussage mitnehmen“), solange
   * die Adresse keine eigene nennt; änderbar wie jede Aussage im Antwort-auf-Block.
   */
  aussageAusVorlage: AntwortAuf | null = null;
  /** Die Aussage aus dem vorigen Formular-Reiter; sie geht vor, auch wenn dort keine mehr stand. */
  private aussageAusStand: AntwortAuf | null = null;
  readonly vorlageHinweisGeben = VORLAGE_HINWEIS_GEBEN;

  /** Was der Antwort-auf-Block vorbelegt zeigt: die Aussage der Adresse, sonst die des Originals. */
  get aussageVorbelegt(): AntwortAuf {
    if (this.aussageAusStand) {
      return this.aussageAusStand;
    }
    return this.aussageAusAdresse.text ? this.aussageAusAdresse : (this.aussageAusVorlage ?? this.aussageAusAdresse);
  }
  /** Was im Antwort-auf-Block gerade gilt. */
  aussage: AntwortAuf = OHNE_AUSSAGE;

  /**
   * "Mehr Angaben" aufgeklappt: Kurz- und Langfassung, Zweck, Stil, Herkunft (alle optional).
   * Zu, solange nichts davon vorbelegt ist; Vorlage und Entwurf klappen auf, ein Fehler darin auch.
   * Die Herkunft aus einem Einwurf nicht: Sie steht als Zeile da (herkunftZeile, UX-Test 23.12.2026).
   */
  zeigtMehrAngaben = false;
  speichert = false;
  fehler: string | null = null;
  /**
   * Eine Meldung, nach der Speichern nicht dasselbe noch einmal schickt (die knappe
   * Validierungsmeldung des Backends bei 422, VORHANDEN_WEG); sonst null.
   */
  validierung: string | null = null;
  /** Gesetzt, sobald der Kommentar gespeichert ist. */
  responseId = '';
  /** Der eigene Kommentar ist eine Dublette dieses vorhandenen; sonst null. */
  vorhanden: Vorhanden | null = null;
  stimmtZu = false;
  /** Nehmen verknuepft gerade den vorhandenen mit der Aussage. */
  nimmt = false;
  /** Fehler beim Zustimmen oder Nehmen; die Entscheidung bleibt offen. */
  entscheidungsFehler: string | null = null;

  /** Ein Aufruf laeuft: Speichern, Zustimmen oder Nehmen. */
  get beschaeftigt(): boolean {
    return this.speichert || this.stimmtZu || this.nimmt;
  }

  /** Zu entscheiden ist, solange es einen vorhandenen gibt und noch nichts gewaehlt ist. */
  get offeneEntscheidung(): boolean {
    return offeneEntscheidung(this.vorhanden);
  }

  /** Zustimmen nur einem fremden Kommentar: sich selbst zuzustimmen sagt nichts. */
  get kannZustimmen(): boolean {
    return this.offeneEntscheidung && !this.vorhanden!.eigen;
  }

  /**
   * Den eigenen nehmen, wenn es etwas zu verknuepfen gibt: die mitgeschickte Aussage
   * oder, aus dem Fangkorb, den Einwurf. Sonst ist der eigene ohnehin da, und es gibt
   * nichts zu waehlen.
   */
  get kannNehmen(): boolean {
    return this.offeneEntscheidung && this.vorhanden!.eigen && (this.mitAussage || !!this.vorbefuellung);
  }

  get dublettenHinweis(): string {
    return dublettenHinweis(this.vorhanden, DUBLETTEN_TEXTE, this.mitAussage);
  }

  /** Ein Satz in der Leiste am Handy, solange die Entscheidung offen ist (#616). */
  get dublettenLeistenHinweis(): string | null {
    return this.offeneEntscheidung ? DUBLETTE_LEISTENHINWEIS : null;
  }

  /** Der Link dahinter: zur Wahl im Kasten, ohne Wahl den vorhandenen ansehen. */
  get dublettenLeistenAktion(): string | null {
    if (this.fehler || !this.offeneEntscheidung) {
      return null;
    }
    return this.kannZustimmen || this.kannNehmen ? 'Zur Auswahl' : 'Ansehen';
  }

  dublettenLeistenAktionAusfuehren(): void {
    if (this.kannZustimmen || this.kannNehmen) {
      const kasten = this.dublettenKasten?.nativeElement;
      const ruhig = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      kasten?.scrollIntoView({ behavior: ruhig ? 'auto' : 'smooth', block: 'center' });
      // Fokus mitnehmen, sonst steht er mit Tastatur oder Screenreader weiter in der Leiste
      kasten?.querySelector<HTMLButtonElement>('.dublette-entscheidung button:not([disabled])')?.focus({ preventScroll: true });
    } else {
      this.vorhandenAnsehen();
    }
  }

  /** Mit offener Entscheidung heisst der Hauptknopf "Trotzdem speichern" und tut das (#616). */
  absendenGeklickt(): void {
    if (this.offeneEntscheidung) {
      this.trotzdemSpeichern();
    } else {
      this.speichern();
    }
  }

  private vorschauCache?: {
    titel: string;
    text: string;
    kurz: string;
    lang: string;
    angaben: VorschauAngaben;
    quellen: unknown;
    aussage: string;
    karte: KartenDaten;
  };

  private meilensteinHinweis = inject(MeilensteinHinweisService);

  /**
   * Der zuletzt vorgeschlagene Titel (E2). Steht genau er noch im Feld, wird er beim
   * Schreiben nachgefuehrt; hat die Person ihn geaendert oder kam der Titel aus Vorlage
   * oder Fangkorb, ist das null und der Titel bleibt, wie er ist.
   */
  private titelVorbelegung: string | null = '';

  /**
   * Der Satz aus dem Destillier-Ablauf, der als Titel vorbelegt ist (Vorbelegen, Entscheidung
   * 28.11.2026); null ohne. Solange er unveraendert im Feld steht, sagt eine Zeile darunter,
   * dass er ein Vorschlag ist.
   */
  titelAusSatz: string | null = null;

  /** Steht noch der unveraenderte Satz als Titel im Feld? */
  get zeigtTitelVorschlag(): boolean {
    return !!this.titelAusSatz && this.commentaryForm.get('title')!.value === this.titelAusSatz;
  }

  /** „Leeren“ am Vorschlag: den Titel neu schreiben, gleich im Feld. */
  titelVorschlagLeeren(): void {
    this.titelAusSatz = null;
    this.commentaryForm.get('title')!.setValue('');
    document.getElementById('title')?.focus();
  }

  private readonly authService = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly route = inject(ActivatedRoute, { optional: true });

  /**
   * Zugestimmt oder einen vorhandenen genommen: Der Entwurf ist erledigt und wird nicht
   * wieder gesichert, auch wenn das Formular noch die Eingaben zeigt (Review #686). Ist der
   * vorhandene vergessen (neuer Text, Leeren), gilt das nicht mehr.
   */
  private entwurfErledigt = false;

  /** Wer das Formular geöffnet hat; null, bis die Anmeldung feststeht. */
  private entwurfKennung: string | null = null;

  /**
   * Seitdem ein anderes Konto angemeldet ist. Bleibt so, auch wenn danach wieder das erste
   * Konto angemeldet ist: Der Text gehört zur vorigen Anmeldung und wird nicht mehr gesichert.
   */
  private entwurfAnmeldungVorbei = false;

  private verlassen = false;

  /**
   * Mit Vorlage oder Einwurf aus dem Fangkorb kein Entwurf (Review): Beide laden nach und
   * ueberschrieben einen zurueckgeholten Entwurf, oder er sie. Die Adresse sagt es sofort.
   */
  private get mitVorlageOderEinwurf(): boolean {
    const params = this.route?.snapshot.queryParamMap;
    return !!(this.vorlage || this.vorbefuellung || params?.get(VORLAGE_PARAM) || params?.get(EINWURF_PARAM));
  }

  constructor(
    fb: FormBuilder,
    private commentaryService: CommentaryService,
    private logger: LoggingService,
    private dialog: MatDialog,
    private beitragAnsehen: BeitragAnsehenService,
    private votingService: VotingService,
  ) {
    this.commentaryForm = fb.group({
      title: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(TITEL_MAX)]],
      text: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(TEXT_MAX)]],
      kurz: ['', [Validators.maxLength(KURZ_MAX)]],
      lang: ['', [Validators.maxLength(LANG_MAX)]],
      ...OPTIONALE_ANGABEN_CONTROLS,
      references: [[]],
    });
    this.themenWahl = new ThemenWahl(this.commentaryForm.get('themen')!);
    this.ausFund = new Vorbefuellen(this.commentaryForm);
    // "Bissig" gibt es nur fuer die eigenen Leute: Wechselt der Zweck, faellt ein
    // Stil weg, der nicht mehr passt. Andere Stile bleiben stehen.
    this.commentaryForm
      .get('zweck')!
      .valueChanges.pipe(takeUntilDestroyed())
      .subscribe((zweck: Zweck) => {
        if (!stilPasst(this.commentaryForm.value.stil, zweck)) {
          this.commentaryForm.patchValue({ stil: null });
        }
      });
    // Ein Fehler unter "Mehr Angaben" sperrt das Speichern: Er darf nicht eingeklappt sein.
    for (const feld of MEHR_ANGABEN_FELDER) {
      const control = this.commentaryForm.get(feld)!;
      control.statusChanges.pipe(takeUntilDestroyed()).subscribe(() => {
        if (control.invalid && !this.zeigtMehrAngaben) {
          control.markAsTouched();
          this.zeigtMehrAngaben = true;
        }
      });
    }
    // Der Hinweis gilt nur fuer den Text, der geprueft wurde: Wer ihn aendert,
    // entscheidet nicht mehr ueber diesen vorhandenen, sondern speichert neu. Titel
    // und Herkunft raeumen ihn nicht weg - die Dublettenpruefung vergleicht nur den Text.
    this.commentaryForm
      .get('text')!
      .valueChanges.pipe(takeUntilDestroyed())
      .subscribe((text: string | null) => {
        if (this.vorhanden && !this.speichert && !this.nimmt) {
          this.vorhandenVergessen();
        }
        this.titelNachfuehren(text);
      });
  }

  /** Den Titel aus dem Text vorschlagen, solange er die unveraenderte Vorbelegung ist (E2). */
  // Der neue Text kommt aus valueChanges: commentaryForm.value zieht erst danach nach.
  private titelNachfuehren(text: string | null): void {
    const titel = this.commentaryForm.get('title')!;
    if (this.titelVorbelegung === null || titel.value !== this.titelVorbelegung) {
      this.titelVorbelegung = null;
      return;
    }
    const vorschlag = titelVorschlag(text, this.aussage.text);
    this.titelVorbelegung = vorschlag;
    if (vorschlag !== titel.value) {
      titel.setValue(vorschlag);
    }
  }

  /**
   * Der Entwurf über einen App- oder Seitenwechsel (E1, kommentar-entwurf.ts): beim Ausblenden
   * und beim Verlassen der Seite sichern, beim Wiederkommen im selben Tab zurückholen, sobald
   * die Anmeldung feststeht.
   */
  ngOnInit(): void {
    merge(
      fromEvent(this.document, 'visibilitychange').pipe(filter(() => this.document.visibilityState === 'hidden')),
      fromEvent(this.document.defaultView ?? window, 'pagehide'),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.entwurfSichern());
    this.destroyRef.onDestroy(() => {
      this.entwurfSichern();
      this.verlassen = true;
    });
    this.authService.userInfo$
      .pipe(
        filter((info) => !!info?.isAuthenticated && !!info.userId),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((info) => {
        this.entwurfKennung = info!.userId;
        this.entwurfHolen(info!.userId);
      });
    this.authService.userInfo$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((info) => {
      const kennung = info?.isAuthenticated ? info.userId : null;
      // Ohne Kennung: Die Sitzung ist abgelaufen (401 beim Speichern) oder abgemeldet. Beim
      // Abmelden sperrt kommentarEntwurfSperren das Sichern; bei Ablauf soll der Text den Weg
      // über die Anmeldung überstehen. Ein anderes Konto sieht ihn nie (Prüfwert der Kennung).
      if (this.entwurfKennung !== null && kennung !== null && kennung !== this.entwurfKennung) {
        this.entwurfAnmeldungVorbei = true;
      }
    });
  }

  /**
   * ``erzwingen``: nach einem 401 beim Speichern. Der Interceptor hat die Sitzung da schon als
   * beendet gemeldet, der Einwilligungsdienst den Stand auf „unbekannt“ gesetzt und den Eintrag
   * gelöscht; die Person hat aber gerade eingewilligt gespeichert. Der Text soll den Weg über
   * die Anmeldung überstehen (nur für dasselbe Konto, Prüfwert der Kennung).
   */
  private entwurfSichern(erzwingen = false): void {
    // Solange die Anmeldung nicht feststeht, bleibt auch ein vorhandener Eintrag liegen. Nach
    // Abmelden oder Kontowechsel gehört der Text zur vorigen Anmeldung.
    if (this.entwurfKennung === null || this.entwurfAnmeldungVorbei) {
      return;
    }
    // Erst ein 403 hat gemeldet, dass die Einwilligung fehlt (Widerruf auf einem anderen Gerät).
    if (!erzwingen && this.einwilligungZustand.wert === 'fehlt' && !this.einwilligungZustand.nbFehlt) {
      kommentarEntwurfLoeschen();
    }
    // Nur mit Einwilligung, also auch nicht, solange der Stand unbekannt ist. Nach dem
    // Speichern, Zustimmen oder Nehmen und mit Vorlage oder Einwurf nicht (Review).
    if (
      (!erzwingen && this.einwilligungZustand.wert !== 'eingewilligt') ||
      this.responseId ||
      this.entwurfErledigt ||
      this.mitVorlageOderEinwurf
    ) {
      return;
    }
    const w = this.commentaryForm.getRawValue();
    const werte: KommentarEntwurfWerte = {
      title: w.title ?? '',
      text: w.text ?? '',
      kurz: w.kurz ?? '',
      lang: w.lang ?? '',
      zweck: w.zweck ?? null,
      stil: w.stil ?? null,
    };
    kommentarEntwurfSichern(werte, this.aussageAusAdresse.text, this.entwurfKennung);
  }

  /** Nur in ein leeres Formular ohne Vorlage und ohne Einwurf aus dem Fangkorb. */
  private entwurfHolen(kennung: string | null): void {
    const { title, text } = this.commentaryForm.value;
    if (this.mitVorlageOderEinwurf || this.stand || title || text) {
      return;
    }
    const entwurf = kommentarEntwurfHolen(this.aussageAusAdresse.text, kennung);
    if (!entwurf) {
      return;
    }
    this.commentaryForm.patchValue({
      text: entwurf.text,
      title: entwurf.title,
      kurz: entwurf.kurz,
      lang: entwurf.lang,
      ...(entwurf.zweck ? { zweck: entwurf.zweck } : {}),
      stil: entwurf.stil,
    });
    this.titelVorbelegung = entwurf.title === titelVorschlag(entwurf.text, this.aussage.text) ? entwurf.title : null;
    if (mehrAngabenVorbelegt(entwurf)) {
      this.zeigtMehrAngaben = true;
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['statementText'] || changes['statementId']) {
      const text = this.statementText?.trim() ?? '';
      const id = text && istAussageId(this.statementId) ? this.statementId : '';
      this.aussageAusAdresse = { id, text };
      this.aussageSetzen(this.aussageVorbelegt);
    }
    if (changes['vorbefuellung'] && this.vorbefuellung) {
      this.vorbefuellungAnwenden(this.vorbefuellung);
    }
    if (changes['themenVorschlag'] && this.themenVorschlag?.length) {
      this.themenWahl.vorschlagen(this.themenVorschlag);
    }
    if (changes['vorlage'] && this.vorlage) {
      this.vorlageAnwenden(this.vorlage);
    }
    if (changes['stand'] && this.stand) {
      this.standEinsetzen(this.stand);
    }
  }

  get reiterGesperrt(): boolean {
    return this.beschaeftigt || !!this.responseId;
  }

  /** Fuer den naechsten Formular-Reiter; eine noch nicht bestaetigte Herkunft geht mit. */
  inhaltFuerReiter(abschliessen = true): FormularInhalt {
    if (abschliessen) {
      this.referenceInput?.flushPendingInput();
    }
    return inhaltLesen(this.commentaryForm, this.aussage);
  }

  private standEinsetzen(stand: FormularStand): void {
    this.aussageAusStand = stand.inhalt.aussage;
    if (stand.inhalt.aussage) {
      this.aussageSetzen(stand.inhalt.aussage);
    }
    this.titelVorbelegung = null;
    inhaltEinsetzen(this.commentaryForm, 'commentary', stand);
    // War der Titel der Vorschlag aus dem Text (oder leer), fuehrt das Schreiben ihn weiter nach.
    const { title, text } = this.commentaryForm.value;
    this.titelVorbelegung = !title || title === titelVorschlag(text, this.aussage.text) ? title : null;
    this.eingabeZurueck();
  }

  /** Der Hinweis ueber dem Formular, solange eine Vorlage gilt. */
  get vorlageHinweis(): string | null {
    return this.vorlage ? vorlageHinweis(this.vorlage) : null;
  }

  /** „Hinweis geben“ hinter dem Vorlage-Hinweis: Fehler im Original melden, ohne das Formular zu verlassen. */
  hinweisZumOriginal(): void {
    if (!this.vorlage) {
      return;
    }
    hinweisDialogOeffnen(this.dialog, { inhaltId: this.vorlage.id, inhaltTyp: this.vorlage.typ ?? '' });
  }

  // "Als Vorlage nehmen": der Text des Originals samt Herkunft (Persona-Test P41: die
  // Variante beruht auf denselben Belegen), alles aenderbar.
  vorlageAnwenden(vorlage: Vorlage): void {
    // Die Aussage des Originals, wenn die Adresse keine nennt (bei mehreren liefert /beitrag die erste).
    this.aussageAusVorlage = vorlage.aussage ? { id: vorlage.aussage.id, text: vorlage.aussage.text } : null;
    if (this.aussageAusVorlage && !this.aussageAusAdresse.text) {
      this.aussageSetzen(this.aussageAusVorlage);
    }
    this.titelVorbelegung = null;
    const references = vorlage.herkunft ?? [];
    this.commentaryForm.patchValue({
      title: vorlage.titel,
      text: vorlage.text,
      kurz: vorlage.kurz ?? '',
      lang: vorlage.lang ?? '',
      ...(vorlage.zweck ? { zweck: vorlage.zweck } : {}),
      stil: vorlage.stil ?? null,
      references,
    });
    // Hat das Original Kurz, Lang, Zweck, Stil oder Herkunft, ist "Mehr Angaben" offen, damit man sie sieht.
    if (mehrAngabenVorbelegt({ ...vorlage, references })) {
      this.zeigtMehrAngaben = true;
    }
  }

  // Titel = Satz aus dem Destillier-Ablauf, Herkunft = Link des Einwurfs. Beides
  // bleibt aenderbar; "Mehr Angaben" bleibt zu, die Herkunft steht als Zeile da.
  vorbefuellungAnwenden(vorbefuellung: Vorbefuellung): void {
    // Die Themen des Einwurfs: Vorauswahl, sobald eine neue Aussage gewaehlt ist (ThemenWahl).
    this.themenWahl.vorschlagen(vorbefuellung.themen ?? []);
    this.titelAusSatz = vorbefuellung.titel || null;
    // Der Titel, den das Formular selbst aus dem Text gebildet hat, weicht dem Satz; ein eigener nicht.
    const automatisch = vorbefuellung.titel && this.titelVorbelegung ? { title: this.titelVorbelegung } : {};
    this.ausFund.einsetzen(
      {
        title: vorbefuellung.titel,
        references: vorbefuellung.url ? [{ reference_string: vorbefuellung.url }] : [],
      },
      automatisch,
    );
    if (this.zeigtTitelVorschlag) {
      this.titelVorbelegung = null;
    }
  }

  /** Die Herkunft in einer Zeile, solange "Mehr Angaben" zu ist: "example.org/studie", bei mehreren "… und 2 weitere". */
  get herkunftZeile(): string | null {
    const [erste, ...weitere] = (this.commentaryForm.value.references ?? []) as { reference_string: string }[];
    if (!erste) {
      return null;
    }
    const text = adresseKurz(erste.reference_string) ?? erste.reference_string;
    return weitere.length ? `${text} und ${weitere.length} weitere` : text;
  }

  /** "Ändern" an der Zeile: "Mehr Angaben" auf und gleich ins Feld der Herkunft. */
  herkunftAendern(): void {
    this.zeigtMehrAngaben = true;
    this.cdr.detectChanges();
    this.herkunftFeld?.nativeElement.querySelector<HTMLInputElement>('.reference-source-input')?.focus();
  }

  /**
   * Fuer das Gegenlesen: Zahlen ohne Herkunft merkt es nur an, solange keine eingetragen
   * ist. Ein Link in der Langfassung zaehlt mit, ihr Platzhalter sagt "Mit Begruendung und
   * Herkunft"; ein "laut X" im Text nicht, das ist oft nur eine Behauptung.
   */
  get hatHerkunft(): boolean {
    return !!this.commentaryForm.value.references?.length || LINK.test(this.commentaryForm.value.lang ?? '');
  }

  /** Herkunft und Links der Langfassung sind nur Startseiten oder lokale Pfade. */
  get herkunftOhneFundstelle(): boolean {
    return herkunftOhneFundstelle(this.commentaryForm.value.references, this.commentaryForm.value.lang);
  }

  /** Der Zaehler „x / max“ erst ab 80 % der Grenze (Geschwaetzigkeit 09.12.). */
  zaehlerSichtbar(laenge: number, max: number): boolean {
    return laenge >= Math.ceil(max * 0.8);
  }

  get titelLaenge(): number {
    return this.commentaryForm.get('title')?.value?.length ?? 0;
  }

  get textLaenge(): number {
    return this.commentaryForm.get('text')?.value?.length ?? 0;
  }

  get kurzLaenge(): number {
    return this.commentaryForm.get('kurz')?.value?.length ?? 0;
  }

  get langLaenge(): number {
    return this.commentaryForm.get('lang')?.value?.length ?? 0;
  }

  /** Was im Antwort-auf-Block gilt; die Themen passen sich an (ThemenWahl). */
  aussageSetzen(aussage: AntwortAuf): void {
    this.aussage = aussage;
    this.themenWahl.anAussageAnpassen(aussage);
  }

  get zeigtThemen(): boolean {
    return this.themenWahl.zeigtFuer(this.aussage);
  }

  /** Die Stile, die zum gewaehlten Zweck passen. */
  get stile(): Stil[] {
    return stileFuer(this.commentaryForm.value.zweck ?? ZWECK_STANDARD);
  }

  get plattformHinweis(): string {
    return this.textLaenge > PLATTFORM_GRENZE ? 'zu lang für Mastodon/Bluesky/X' : 'passt auf Mastodon/Bluesky/X';
  }

  /** Irgendetwas eingetragen oder vorbelegt - dann fragt Zuruecksetzen nach. */
  get hatEingaben(): boolean {
    const { title, text, kurz, lang, references } = this.commentaryForm.value;
    return !!(
      title?.trim() ||
      text?.trim() ||
      kurz?.trim() ||
      lang?.trim() ||
      !gleicheAngaben(this.optionaleAngaben, OPTIONALE_ANGABEN_LEER) ||
      references?.length ||
      this.aussage.id ||
      this.aussage.text
    );
  }

  readonly aufzaehlungHinweis = AUFZAEHLUNG_HINWEIS;

  /**
   * Die Vorschau als KartenDaten, zwischengespeichert, solange sich nichts
   * aendert - sonst setzte jede Change Detection die Karte zurueck.
   *
   * Ohne Nutzung und ohne Datum: "0×" und das Neu-Zeichen sagen ueber einen
   * Entwurf nichts.
   */
  get vorschauKarte(): KartenDaten {
    const { title, text, kurz, lang, references } = this.commentaryForm.value;
    const angaben = fuerDieVorschau(this.optionaleAngaben);
    const cache = this.vorschauCache;
    if (
      cache &&
      cache.titel === title &&
      cache.text === text &&
      cache.kurz === kurz &&
      cache.lang === lang &&
      gleicheAngaben(cache.angaben, angaben) &&
      cache.quellen === references &&
      cache.aussage === this.aussage.text
    ) {
      return cache.karte;
    }
    const karte = ausSuchergebnis({
      commentary_result: {
        id: 'vorschau',
        content_type: 'commentary',
        title: title || 'Titel',
        text: mitPunkten(text) || 'Deine Antwort',
        // Die Karte zeigt Reiter nur fuer Fassungen mit Text.
        short_text: mitPunkten(kurz),
        long_text: mitPunkten(lang),
        zweck: angaben.zweck,
        style: angaben.stil,
        references: (references ?? [])
          .filter((ref: any) => ref?.reference_string?.trim())
          .map((ref: any, index: number) => ({
            reference_id: `vorschau-${index}`,
            reference_text: ref.reference_string,
            reference_description: ref.description || undefined,
          })),
        original_author: 'Du',
      },
      score: 1,
      statement_text: this.aussage.text,
      statement_similarity_score: 0,
      reply_relevance: 0,
    } as any);
    this.vorschauCache = {
      titel: title,
      text,
      kurz,
      lang,
      angaben,
      quellen: references,
      aussage: this.aussage.text,
      karte: { ...karte, nutzung: null, erstellt: '', autorName: 'Du' },
    };
    return this.vorschauCache.karte;
  }

  /**
   * Die Eingabe kam nach dem Umweg ueber die Einwilligung zurueck (EinwilligungHinweis):
   * Steht darin etwas unter "Mehr Angaben", ist der Bereich offen; aus einem Einwurf
   * zaehlt die Herkunft nicht, sie steht als Zeile da.
   */
  eingabeZurueck(): void {
    const werte = this.commentaryForm.getRawValue();
    const ausEinwurf = !!(this.vorbefuellung || this.route?.snapshot.queryParamMap.get(EINWURF_PARAM));
    if (mehrAngabenVorbelegt(ausEinwurf ? { ...werte, references: null } : werte)) {
      this.zeigtMehrAngaben = true;
    }
  }

  /** Klappt "Mehr Angaben" auf oder zu; der Fokus bleibt auf dem Knopf (Disclosure-Muster). */
  mehrAngabenUmschalten(): void {
    this.zeigtMehrAngaben = !this.zeigtMehrAngaben;
  }

  /** Die Person übernimmt den Kürzungsvorschlag (#403) als Kurzfassung. */
  kurzUebernehmen(vorschlag: string): void {
    const kurz = this.commentaryForm.get('kurz')!;
    kurz.setValue(vorschlag);
    kurz.markAsDirty();
  }

  speichern(): void {
    this.absenden(null);
  }

  /** Die Person hat den vorhandenen gesehen und will ihren Kommentar trotzdem. */
  trotzdemSpeichern(): void {
    if (this.offeneEntscheidung) {
      this.absenden(this.vorhanden!.id);
    }
  }

  /** ``trotzDubletteVon``: der gezeigte vorhandene Kommentar, den die Person uebergeht. */
  private absenden(trotzDubletteVon: string | null): void {
    // Noch nicht bestaetigte Herkunft uebernehmen, bevor der Formularwert gelesen
    // wird - sonst geht sie beim Speichern stumm verloren.
    this.referenceInput?.flushPendingInput();

    if (this.commentaryForm.invalid || this.aussageZuKurz) {
      this.commentaryForm.markAllAsTouched();
      return;
    }
    if (this.beschaeftigt) {
      return;
    }

    this.speichert = true;
    this.fehler = null;
    this.validierung = null;
    this.vorhandenVergessen();

    const { text, references } = this.commentaryForm.value;
    // Ein Satz: eingefuegte Umbrueche werden zu Leerzeichen (Enter selbst bricht nicht um).
    const title = einzeilig(this.commentaryForm.value.title);
    const request: AddCommentaryRequest = {
      commentary: { title, text, ...this.fassungenFuerAnfrage(), ...this.optionaleAngabenFuerAnfrage(), references: [] },
      // Die Herkunft als Text; das Backend legt sie an oder findet sie wieder.
      references: references || [],
      ...this.aussageFuerAnfrage(),
      ...(trotzDubletteVon ? { trotz_dublette_von: trotzDubletteVon } : {}),
      ...(this.vorlage ? { beruht_auf: this.vorlage.id } : {}),
    };

    this.commentaryService.addCommentary(request).subscribe({
      next: (antwort) => {
        this.speichert = false;
        if (antwort.vorhanden) {
          // Nichts angelegt und nichts verknuepft: Das Formular bleibt, der Hinweis
          // zeigt den vorhandenen. Kein Erfolg - ein Einwurf aus dem Fangkorb bleibt,
          // wie er war.
          this.vorhanden = vorhandenAus(request, antwort);
          return;
        }
        this.responseId = antwort.id;
        if (this.verlassen) {
          kommentarEntwurfGespeichert(text);
          // Ohne Seite „Gespeichert“ nennt der Hinweis neue Meilensteine, wo die Person jetzt ist
          this.meilensteinHinweis.pruefen();
        } else {
          kommentarEntwurfLoeschen();
        }
        // Neue Meilensteine nennt die Seite „Gespeichert“ selbst, nicht eine Snackbar darüber
        this.success.emit(this.ergebnisAus(request, antwort));
      },
      error: (error: Error) => {
        // Die Eingaben bleiben stehen; "Erneut versuchen" speichert dasselbe noch einmal.
        this.logger.error('Error saving commentary', error);
        this.speichert = false;
        // Sitzung abgelaufen: Der Interceptor führt gleich zur Anmeldung; der Text bleibt erhalten.
        if ((error as { status?: number })?.status === 401) {
          this.entwurfSichern(true);
        }
        // Ohne Einwilligung sagt der Hinweiskasten ueber dem Formular, was zu tun ist (B4).
        if (einwilligungFehlt(error)) {
          this.fehler = null;
          this.einwilligungZustand.hinweisZeigen();
          return;
        }
        // Bei 422 sagt das Backend, was nicht passt - das ist hilfreicher als "nicht geklappt".
        const meldung = validierungsMeldung(error);
        if (meldung) {
          this.meldungZeigen(meldung);
          const feld = beanstandetesFeld(error);
          // Länge und Zweck prüft das Backend am ganzen Kommentar: Dann endet ``loc`` auf "commentary"
          // und sagt nicht, welches Feld es ist. Steht unten etwas, kann es gemeint sein.
          const unten =
            feld.some((name) => MEHR_ANGABEN_IN_ANFRAGE.includes(name)) ||
            (feld.at(-1) === 'commentary' && mehrAngabenVorbelegt({ ...this.commentaryForm.getRawValue(), references: null }));
          if (unten) {
            this.zeigtMehrAngaben = true;
          }
        } else {
          this.fehler = SPEICHERN_FEHLGESCHLAGEN;
        }
      },
    });
  }

  /**
   * Das Ergebnis fuer die Ergebnisseite. Wurde eine Aussage mitgeschickt, gilt sie nur
   * als verknuepft, wenn die Antwort das ausdruecklich sagt - fehlt das Feld (etwa
   * ein aelteres Backend), steht der Hinweis da. Gezeigt wird die tatsaechlich
   * verknuepfte Aussage; bei Text kann das eine schon vorhandene, aehnliche sein.
   */
  private ergebnisAus(
    anfrage: AussageInAnfrage,
    antwort: {
      id: string;
      statement_id?: string | null;
      statement_text?: string | null;
      aussage_neu?: boolean;
      verknuepft?: boolean;
      themen?: Thema[];
    },
  ): BeitragGespeichert {
    const aussageGeschickt = !!(anfrage.statement_id || anfrage.statement_text);
    const verknuepft = !aussageGeschickt || antwort.verknuepft === true;
    const aussage =
      aussageGeschickt && verknuepft && antwort.statement_id
        ? { id: antwort.statement_id, text: antwort.statement_text ?? this.aussage.text }
        : this.aussage;
    // Nur, was der Server sagt: Auch ein als neu gewaehlter Text kann eine vorhandene treffen.
    const aussageNeu = aussageGeschickt && verknuepft && antwort.aussage_neu === true;
    return {
      id: antwort.id,
      aussage,
      verknuepft,
      ...(aussageNeu ? { aussageNeu } : {}),
      ...themenHinweisNachSpeichern(anfrage, antwort, verknuepft),
    };
  }

  /** Kurz und Lang nur, wenn sie Text haben: Leere zeigte die Karte als Reiter ohne Inhalt. */
  private fassungenFuerAnfrage(): Pick<Commentary, 'short_text' | 'long_text'> {
    const kurz = this.commentaryForm.value.kurz?.trim();
    const lang = this.commentaryForm.value.lang?.trim();
    return { ...(kurz ? { short_text: kurz } : {}), ...(lang ? { long_text: lang } : {}) };
  }

  /** Die optionalen Angaben, wie sie gerade im Formular stehen. */
  private get optionaleAngaben(): OptionaleAngaben {
    const werte = this.commentaryForm.value;
    return Object.fromEntries(OPTIONALE_ANGABEN.map((feld) => [feld, werte[feld] ?? OPTIONALE_ANGABEN_LEER[feld]])) as unknown as OptionaleAngaben;
  }

  /** Der Zweck immer (Standard Kommentarspalte), der Stil nur, wenn einer gewaehlt ist. */
  private optionaleAngabenFuerAnfrage(): Pick<Commentary, 'zweck' | 'style'> {
    const { zweck, stil } = this.optionaleAngaben;
    return { zweck, ...(stil ? { style: stil } : {}) };
  }

  /** Im Antwort-auf-Block steht eine Aussage (per ID oder als Text). */
  get mitAussage(): boolean {
    return !!(this.aussage.id || this.aussage.text);
  }

  /** Aussage ohne Auswahl mit 1-9 Zeichen: Speichern bleibt gesperrt, leer ist erlaubt. */
  get aussageZuKurz(): boolean {
    return !this.aussage.id && zuKurz(this.aussage.text);
  }

  /** Die gewaehlte Aussage per ID, sonst ihr Text mit den gewaehlten Themen, sonst nichts. */
  aussageFuerAnfrage(): Pick<AddCommentaryRequest, 'statement_id' | 'statement_text' | 'themen' | 'themen_wahl'> {
    return aussageFuerAnfrage(this.aussage, this.optionaleAngaben.themen, this.themenWahl.gemeinsam() === true);
  }

  /** Dem vorhandenen, fremden Kommentar eine Stimme geben statt den eigenen zu speichern. */
  zustimmen(): void {
    const vorhanden = this.vorhanden;
    if (!vorhanden || !this.kannZustimmen || this.beschaeftigt) {
      return;
    }
    this.stimmtZu = true;
    this.entscheidungsFehler = null;
    this.votingService.setLike(vorhanden.id).subscribe({
      next: () => {
        this.stimmtZu = false;
        vorhanden.gewaehlt = 'zugestimmt';
        this.entwurfErledigen();
        this.vorhandenGewaehlt.emit(vorhanden.id);
      },
      error: (error: Error) => {
        this.logger.error('Error voting for the existing commentary', error);
        this.stimmtZu = false;
        this.entscheidungsFehler = ZUSTIMMEN_FEHLGESCHLAGEN;
      },
    });
  }

  /**
   * Den eigenen vorhandenen Kommentar nehmen, ohne Stimme und ohne zweite Kopie. Mit
   * Aussage haengt ihn erst diese Wahl an sie: dieselbe Anfrage noch einmal, mit
   * `vorhanden_nehmen`. Scheitert das Verknuepfen, bleibt die Entscheidung offen.
   */
  nehmen(): void {
    const vorhanden = this.vorhanden;
    if (!vorhanden || !this.kannNehmen || this.beschaeftigt) {
      return;
    }
    if (!this.mitAussage) {
      vorhanden.gewaehlt = 'genommen';
      this.entwurfErledigen();
      this.vorhandenGewaehlt.emit(vorhanden.id);
      return;
    }
    if (this.aussageZuKurz) {
      return;
    }
    this.nimmt = true;
    this.entscheidungsFehler = null;
    // Die Aussage, die jetzt im Antwort-auf-Block steht - die Person kann sie seit dem
    // ersten Versuch geaendert haben. Der Text kann es nicht: Dann waere der Hinweis weg.
    const { statement_id, statement_text, themen, ...anfrage } = vorhanden.anfrage;
    const nehmen: AddCommentaryRequest = { ...anfrage, ...this.aussageFuerAnfrage(), vorhanden_nehmen: vorhanden.id };
    this.commentaryService.addCommentary(nehmen).subscribe({
      next: (antwort) => {
        this.nimmt = false;
        if (antwort.vorhanden && antwort.id !== vorhanden.id) {
          // Inzwischen ist ein anderer vorhanden: Die Person sieht erst ihn.
          this.vorhanden = vorhandenAus(nehmen, antwort);
          return;
        }
        if (antwort.verknuepft !== true || !antwort.statement_text) {
          this.entscheidungsFehler = NEHMEN_FEHLGESCHLAGEN;
          return;
        }
        vorhanden.aussage = antwort.statement_text;
        vorhanden.gewaehlt = 'genommen';
        this.entwurfErledigen();
        this.vorhandenGewaehlt.emit(vorhanden.id);
        // Auch der genommene Kommentar kann jetzt eine Aussage beantworten (#351).
        this.meilensteinHinweis.pruefen();
      },
      error: (error: Error) => {
        this.logger.error('Error taking the existing commentary', error);
        this.nimmt = false;
        if (error instanceof HttpErrorResponse && error.status === 409) {
          // Der vorhandene ist weg; die Eingaben bleiben, Speichern legt neu an.
          this.vorhandenVergessen();
          this.meldungZeigen(VORHANDEN_WEG);
          return;
        }
        // Bei 422 sagt das Backend, was nicht passt (etwa eine zu kurze Aussage).
        this.entscheidungsFehler = validierungsMeldung(error) ?? NEHMEN_FEHLGESCHLAGEN;
      },
    });
  }

  /** Nach Zustimmen oder Nehmen: Entwurf löschen und nicht wieder sichern. */
  private entwurfErledigen(): void {
    this.entwurfErledigt = true;
    kommentarEntwurfLoeschen();
  }

  vorhandenAnsehen(): void {
    if (this.vorhanden) {
      this.beitragAnsehen.oeffnen(this.vorhanden.id, 'commentary');
    }
  }

  zuruecksetzen(): void {
    if (!this.hatEingaben) {
      this.leeren();
      return;
    }
    this.dialog
      .open(BestaetigungsDialogComponent, { data: zuruecksetzenFrage(this.zeigtThemen), autoFocus: 'dialog' })
      .afterClosed()
      .pipe(filter((ja) => ja === true))
      .subscribe(() => this.leeren());
  }

  leeren(): void {
    this.titelVorbelegung = '';
    kommentarEntwurfLoeschen();
    this.commentaryForm.reset({ title: '', text: '', kurz: '', lang: '', ...OPTIONALE_ANGABEN_LEER, references: [] });
    this.antwortAuf?.leeren();
    this.aussage = OHNE_AUSSAGE;
    this.themenWahl.zuruecksetzen();
    this.zeigtMehrAngaben = false;
    this.fehler = null;
    // Wer zuruecksetzt, faengt neu an: kein Vorlage-Hinweis, kein beruht_auf (#356), keine Aussage des Originals.
    this.vorlage = null;
    this.aussageAusVorlage = null;
    this.vorhandenVergessen();
  }

  /**
   * Eine Meldung, nach der Speichern nicht dasselbe noch einmal schickt: Die Leiste
   * zeigt sie, und der Knopf heisst "Kommentar speichern" statt "Erneut versuchen".
   */
  private meldungZeigen(meldung: string): void {
    this.validierung = meldung;
    this.fehler = meldung;
  }

  private vorhandenVergessen(): void {
    this.vorhanden = null;
    this.entscheidungsFehler = null;
    // Ohne vorhandenen keine Entscheidung mehr: Ein neuer Text darf wieder Entwurf werden.
    this.entwurfErledigt = false;
  }
}
