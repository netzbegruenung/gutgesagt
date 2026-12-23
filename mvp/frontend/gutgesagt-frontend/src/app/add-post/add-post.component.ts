import { Component, ViewChild, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TextFieldModule } from '@angular/cdk/text-field';
import { MatSelectModule } from '@angular/material/select';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { filter } from 'rxjs/operators';

import { PostService, AddPostRequest } from '../services/post.service';
import { LoggingService } from '../services/logging.service';
import { BeitragskarteComponent } from '../beitragskarte/beitragskarte.component';
import { KartenDaten, ausSuchergebnis } from '../beitragskarte/karten-daten';
import { SHARED_IMPORTS } from '../shared/shared-imports';
import type { Vorbefuellung } from '../destillieren/destillier-uebergabe.service';
import { Cc0HinweisComponent } from '../shared/cc0-hinweis/cc0-hinweis.component';
import { typFarbe } from '../shared/content-type-registry';
import { PLATTFORMEN, Plattform, plattformAusUrl, plattformName } from '../shared/plattform';
import { einzeilig } from '../beitragsformular/einzeilig';
import { validierungsMeldung } from '../beitragsformular/speicherfehler';
import { EinwilligungHinweisComponent } from '../einwilligung/einwilligung-hinweis.component';
import { VorschlagHinweisComponent } from '../shared/vorschlag/vorschlag-hinweis.component';
import { einwilligungFehlt } from '../services/art9-einwilligung.service';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { FormularHilfeComponent } from '../beitragsformular/formular-hilfe/formular-hilfe.component';
import { GegenlesenComponent } from '../beitragsformular/gegenlesen/gegenlesen.component';
import { SprachhinweisComponent } from '../shared/components/sprachhinweis/sprachhinweis.component';
import { FormularLeisteComponent } from '../beitragsformular/formular-leiste/formular-leiste.component';
import type { BeitragGespeichert } from '../beitragsformular/beitrag-gespeichert/gespeichert-adresse';
import {
  AntwortAuf,
  AntwortAufComponent,
  OHNE_AUSSAGE,
  zuKurz,
} from '../beitragsformular/antwort-auf/antwort-auf.component';
import { alsGespeichert, aussageFuerAnfrage } from '../beitragsformular/aussage-fuer-anfrage';
import { ThemenWahl } from '../beitragsformular/themen-wahl';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';
import { ThemenNeueAussageComponent } from '../beitragsformular/themen-neue-aussage.component';
import { FormularInhalt, FormularStand, inhaltEinsetzen, inhaltLesen } from '../beitragsformular/reiter/formular-stand.service';
import type { ReiterFormular } from '../beitragsformular/reiter/reiter-wechsel';
import { Vorbefuellen } from '../beitragsformular/vorbefuellen';
import { AussageThemenComponent } from '../shared/themen/aussage-themen.component';
import { einspaltig } from '../beitragsformular/gegenlesen/einspaltig';
import { AUFZAEHLUNG_HINWEIS, mitPunkten } from '../shared/aufzaehlung';
import { FunktionenService } from '../services/funktionen.service';
import { KNIFFE, KNIFFE_HOECHSTENS, KOPIERVORLAGE_MAX, KniffWert, LERNPUNKT_MAX, LERNPUNKTE_HOECHSTENS } from '../shared/kniffe';
import { AnregungKachelComponent } from '../anregungen/anregung-kachel.component';
import type { Anregung } from '../services/anregungen.service';
import { MatIconModule } from '@angular/material/icon';

/**
 * Sätze am Post-Formular für Anregungen (#804), wörtlich aus der Jura-Ampel vom 09.12.2026
 * (Bedingungen 1 und 5); nur mit dem Schalter `anregungen`.
 */
export const ANREGUNG_FORMULAR_TEXTE = {
  gepostetVonRegel:
    '‚Gepostet von‘ nur bei öffentlichen Konten von Organisationen, Mandatsträger:innen oder Creators, oder wenn der Post selbst offen politisch ist. Sonst leer lassen.',
  personenRegel:
    'Keine Konten von Kindern oder Jugendlichen; in Titel und im Feld „Darum wirkt’s“ keine Namen oder Beschreibungen anderer Personen.',
  eigeneWorte: 'In eigenen Worten – den Post nicht abschreiben',
} as const;

/**
 * Wie beim Bild: Der Post-Titel beschreibt, er folgt der Behauptungsregel fuer
 * Kommentar und Hintergrundinfo nicht (CODING_STANDARDS.md). Das Backend erlaubt 500; die
 * Titelbox der Karte kuerzt Laengeres ohnehin nach drei Zeilen.
 */
export const TITEL_MAX = 200;
export const TEXT_MAX = 2000;
/** Ein Konto-Name oder Handle, kein Text. */
export const AUTOR_MAX = 200;

export const SPEICHERN_FEHLGESCHLAGEN =
  'Speichern hat nicht geklappt. Deine Eingaben sind noch da – versuch es gleich noch einmal.';

/** Rueckfrage vor dem Leeren, wie in Kommentar und Hintergrundinfo. */
function zuruecksetzenFrage(mitThemen: boolean): BestaetigungsDialogDaten {
  return {
    titel: 'Formular zurücksetzen?',
    text: `Link, Plattform, Gepostet von, Titel, Text, ${mitThemen ? 'Themen und ' : ''}Aussage werden geleert.`,
    ja: 'Zurücksetzen',
    nein: 'Abbrechen',
  };
}

/**
 * Das Post-Formular: Link, Plattform, wer ihn gepostet hat, Titel und in eigenen
 * Worten, worum es geht - daneben (am Handy darunter) die Vorschau.
 *
 * Der Link fuehrt zum Post selbst; die Plattform folgt ihm, bis die Person sie
 * selbst waehlt. Ein eigenes Herkunft-Feld hat das Formular nicht: Der Link ist
 * der Post selbst (Fachfrage in #338). Wie Kommentar und Hintergrundinfo kann ein
 * Post auf eine Aussage antworten (optional, #619); eine Dublettenpruefung kennt er
 * nicht. Nach dem Speichern meldet `success` ID, Aussage und ob verknuepft wurde;
 * wohin es weitergeht, entscheidet der Workflow.
 */
@Component({
  standalone: true,
  selector: 'app-add-post',
  templateUrl: './add-post.component.html',
  styleUrls: ['./add-post.component.scss'],
  imports: [
    ...SHARED_IMPORTS,
    EinwilligungHinweisComponent,
    VorschlagHinweisComponent,
    CommonModule,
    ReactiveFormsModule,
    TextFieldModule,
    MatSelectModule,
    BeitragskarteComponent,
    FormularHilfeComponent,
    AntwortAufComponent,
    ThemenNeueAussageComponent,
    AussageThemenComponent,
    GegenlesenComponent,
    SprachhinweisComponent,
    FormularLeisteComponent,
    Cc0HinweisComponent,
    AnregungKachelComponent,
    MatIconModule,
  ],
})
export class AddPostComponent implements OnChanges, ReiterFormular {
  private readonly einwilligungZustand = inject(Art9EinwilligungZustand);
  /** Einspaltig steht das Gegenlesen kompakt unter dem Textfeld (Nutzerfuehrung 13.11.). */
  readonly einspaltig = einspaltig();
  /** Streifen ueber dem Formular in der Farbe des Kartenbands. */
  readonly typFarbe = typFarbe('post');
  readonly plattformen = PLATTFORMEN;
  readonly titelMax = TITEL_MAX;
  readonly textMax = TEXT_MAX;
  readonly autorMax = AUTOR_MAX;
  /** Anregungen (#804): Kniff, Lernpunkte und Kopiervorlage nur mit dem Schalter. */
  readonly anregungenAn = inject(FunktionenService).an('anregungen');
  readonly texte = ANREGUNG_FORMULAR_TEXTE;
  readonly kniffe = KNIFFE;
  readonly kniffeHoechstens = KNIFFE_HOECHSTENS;
  readonly lernpunktNummern = Array.from({ length: LERNPUNKTE_HOECHSTENS }, (_, i) => i);
  readonly lernpunktMax = LERNPUNKT_MAX;
  readonly kopiervorlageMax = KOPIERVORLAGE_MAX;

  /** Aus dem Destillier-Ablauf: Satz als Titel, Link des Einwurfs, der Einwurf als Kopf. */
  @Input() vorbefuellung: Vorbefuellung | null = null;
  /** Was der vorige Formular-Reiter mitgibt; null ohne Wechsel. */
  @Input() stand: FormularStand | null = null;
  /** Die Aussage aus der Adresse, wenn sie erst hier geladen wurde (nur mit den Formular-Reitern). */
  @Input() adressAussage: AntwortAuf | null = null;

  /**
   * Der Satz aus dem Destillier-Ablauf, der als Titel vorbelegt ist (Vorbelegen, Entscheidung
   * 28.11.2026); null ohne. Solange er unveraendert im Feld steht, sagt eine Zeile darunter,
   * dass er ein Vorschlag ist.
   */
  titelAusSatz: string | null = null;

  /** Steht noch der unveraenderte Satz als Titel im Feld? */
  get zeigtTitelVorschlag(): boolean {
    return !!this.titelAusSatz && this.postForm.get('title')!.value === this.titelAusSatz;
  }

  /** „Leeren“ am Vorschlag: den Titel neu schreiben, gleich im Feld. */
  titelVorschlagLeeren(): void {
    this.titelAusSatz = null;
    this.postForm.get('title')!.setValue('');
    document.getElementById('title')?.focus();
  }
  @Output() success = new EventEmitter<BeitragGespeichert>();

  readonly postForm: FormGroup;
  /** Die Themen einer neuen Aussage (#455). */
  readonly themenWahl: ThemenWahl;
  /** Fuellt aus dem Fund nur, was die Person noch nicht selbst geschrieben hat. */
  private readonly ausFund: Vorbefuellen;

  @ViewChild(AntwortAufComponent) antwortAuf?: AntwortAufComponent;

  /** Was im Antwort-auf-Block gilt. */
  aussage: AntwortAuf = OHNE_AUSSAGE;
  /** Was der Antwort-auf-Block vorbelegt zeigt. */
  aussageVorbelegt: AntwortAuf = OHNE_AUSSAGE;

  speichert = false;
  fehler: string | null = null;
  /** Die knappe Validierungsmeldung des Backends bei 422; dann nicht "Erneut versuchen". */
  validierung: string | null = null;
  /** Gesetzt, sobald der Post gespeichert ist. */
  responseId = '';

  private vorschauCache?: { werte: unknown; aussage: string; karte: KartenDaten };

  constructor(
    fb: FormBuilder,
    private postService: PostService,
    private logger: LoggingService,
    private dialog: MatDialog,
  ) {
    this.postForm = fb.group({
      url: ['', [Validators.required, Validators.pattern(/^https?:\/\/\S+$/)]],
      platform: ['' as Plattform | '', Validators.required],
      author: ['', [Validators.maxLength(AUTOR_MAX)]],
      title: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(TITEL_MAX)]],
      text: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(TEXT_MAX)]],
      themen: [[] as string[]],
      kniffe: [[] as KniffWert[]],
      lernpunkt0: ['', [Validators.maxLength(LERNPUNKT_MAX)]],
      lernpunkt1: ['', [Validators.maxLength(LERNPUNKT_MAX)]],
      lernpunkt2: ['', [Validators.maxLength(LERNPUNKT_MAX)]],
      kopiervorlage: ['', [Validators.maxLength(KOPIERVORLAGE_MAX)]],
    });
    this.themenWahl = new ThemenWahl(this.postForm.get('themen')!);
    this.ausFund = new Vorbefuellen(this.postForm);
    // Die Plattform folgt dem Link, bis die Person sie selbst waehlt.
    this.postForm
      .get('url')!
      .valueChanges.pipe(takeUntilDestroyed())
      .subscribe((url: string) => this.plattformAusLink(url));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['vorbefuellung'] && this.vorbefuellung) {
      // Die Themen des Einwurfs: Vorauswahl, sobald eine neue Aussage gewaehlt ist (ThemenWahl).
      this.themenWahl.vorschlagen(this.vorbefuellung.themen ?? []);
      this.titelAusSatz = this.vorbefuellung.titel || null;
      this.ausFund.einsetzen({ title: this.vorbefuellung.titel, url: this.vorbefuellung.url ?? '' });
    }
    if (changes['stand'] && this.stand) {
      this.aussageVorbelegen(this.stand.inhalt.aussage);
      inhaltEinsetzen(this.postForm, 'post', this.stand);
      // Eine selbst gewaehlte Plattform folgt dem Link auch nach dem Wechsel nicht mehr.
      const { url, platform } = this.postForm.value;
      if (platform !== (plattformAusUrl(url) ?? '')) {
        this.postForm.get('platform')!.markAsDirty();
      }
    }
    if (changes['adressAussage'] && !this.aussage.text) {
      this.aussageVorbelegen(this.adressAussage);
    }
  }

  private aussageVorbelegen(aussage: AntwortAuf | null): void {
    if (aussage) {
      this.aussageVorbelegt = aussage;
      this.aussageSetzen(aussage);
    }
  }

  get reiterGesperrt(): boolean {
    return this.speichert || !!this.responseId;
  }

  /** Fuer den naechsten Formular-Reiter. */
  inhaltFuerReiter(): FormularInhalt {
    return inhaltLesen(this.postForm, this.aussage);
  }

  private plattformAusLink(url: string): void {
    const plattform = this.postForm.get('platform')!;
    if (plattform.dirty) {
      return;
    }
    plattform.setValue(plattformAusUrl(url) ?? '');
  }

  /** Etwas eingetragen oder eine Aussage gewaehlt: dann fragt Zuruecksetzen nach. */
  get hatEingaben(): boolean {
    const werte = this.postForm.value as Record<string, unknown>;
    const ausgefuellt = Object.values(werte).some((w) => (Array.isArray(w) ? w.length > 0 : !!String(w ?? '').trim()));
    return ausgefuellt || !!this.aussage.id || !!this.aussage.text;
  }

  /** "Zuruecksetzen" wie in Kommentar und Hintergrundinfo: mit Eingaben erst nach Rueckfrage. */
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
    this.postForm.reset({
      url: '',
      platform: '',
      author: '',
      title: '',
      text: '',
      themen: [],
      kniffe: [],
      lernpunkt0: '',
      lernpunkt1: '',
      lernpunkt2: '',
      kopiervorlage: '',
    });
    // Die Plattform folgt danach wieder dem Link
    this.postForm.get('platform')!.markAsPristine();
    this.antwortAuf?.leeren();
    this.aussage = OHNE_AUSSAGE;
    this.themenWahl.zuruecksetzen();
    this.fehler = null;
    this.validierung = null;
  }

  /** Was im Antwort-auf-Block gilt; die Themen passen sich an (ThemenWahl). */
  aussageSetzen(aussage: AntwortAuf): void {
    this.aussage = aussage;
    this.themenWahl.anAussageAnpassen(aussage);
  }

  get zeigtThemen(): boolean {
    return this.themenWahl.zeigtFuer(this.aussage);
  }

  /** Aussage ohne Auswahl mit 1-9 Zeichen: Speichern bleibt gesperrt, leer ist erlaubt. */
  get aussageZuKurz(): boolean {
    return !this.aussage.id && zuKurz(this.aussage.text);
  }

  get titelLaenge(): number {
    return this.postForm.get('title')?.value?.length ?? 0;
  }

  get textLaenge(): number {
    return this.postForm.get('text')?.value?.length ?? 0;
  }

  readonly aufzaehlungHinweis = AUFZAEHLUNG_HINWEIS;

  kniffGewaehlt(wert: KniffWert): boolean {
    return (this.postForm.value.kniffe ?? []).includes(wert);
  }

  get kniffeVoll(): boolean {
    return (this.postForm.value.kniffe ?? []).length >= KNIFFE_HOECHSTENS;
  }

  kniffUmschalten(wert: KniffWert): void {
    const gewaehlt: KniffWert[] = this.postForm.value.kniffe ?? [];
    const neu = gewaehlt.includes(wert)
      ? gewaehlt.filter((k) => k !== wert)
      : gewaehlt.length < KNIFFE_HOECHSTENS
        ? [...gewaehlt, wert]
        : gewaehlt;
    this.postForm.get('kniffe')!.setValue(neu);
  }

  /** Die ausgefüllten Lernpunkte, in Reihenfolge, ohne Leerraum am Rand. */
  private get lernpunkte(): string[] {
    const werte = this.postForm.value;
    return [werte.lernpunkt0, werte.lernpunkt1, werte.lernpunkt2]
      .map((punkt: string | null | undefined) => (punkt ?? '').trim())
      .filter((punkt) => !!punkt);
  }

  private anregungVorschauCache?: { werte: unknown; anregung: Anregung };

  /** Die Kachel unter „Anregungen“ als Vorschau, zwischengespeichert wie die Karte. */
  get vorschauAnregung(): Anregung {
    const werte = this.postForm.value;
    const cache = this.anregungVorschauCache;
    if (cache && cache.werte === werte) {
      return cache.anregung;
    }
    const anregung: Anregung = {
      id: 'vorschau',
      title: werte.title || 'Titel',
      text: werte.text || null,
      platform: werte.platform ? plattformName(werte.platform) : 'Web',
      author: (werte.author ?? '').trim() || null,
      url: werte.url || null,
      kniffe: werte.kniffe ?? [],
      lernpunkte: this.lernpunkte,
      kopiervorlage: (werte.kopiervorlage ?? '').trim() || null,
      created: '',
      autor_name: null,
      ist_eigener_beitrag: true,
    };
    this.anregungVorschauCache = { werte, anregung };
    return anregung;
  }

  /**
   * Die Vorschau als KartenDaten, zwischengespeichert, solange sich nichts aendert.
   * Ohne Nutzung und Datum: Ueber einen Entwurf sagen sie nichts.
   */
  get vorschauKarte(): KartenDaten {
    const werte = this.postForm.value;
    const cache = this.vorschauCache;
    if (cache && cache.werte === werte && cache.aussage === this.aussage.text) {
      return cache.karte;
    }
    const karte = ausSuchergebnis({
      post_result: {
        id: 'vorschau',
        content_type: 'post',
        title: werte.title || 'Titel',
        text: mitPunkten(werte.text) || 'Worum es im Post geht',
        platform: werte.platform ? plattformName(werte.platform) : '',
        author: werte.author,
        url: werte.url,
        original_author: 'Du',
      },
      score: 1,
      statement_text: this.aussage.text,
      statement_similarity_score: 0,
      reply_relevance: 0,
    } as any);
    this.vorschauCache = {
      werte,
      aussage: this.aussage.text,
      karte: { ...karte, nutzung: null, erstellt: '', autorName: 'Du' },
    };
    return this.vorschauCache.karte;
  }

  speichern(): void {
    if (this.postForm.invalid || this.aussageZuKurz) {
      this.postForm.markAllAsTouched();
      return;
    }
    if (this.speichert) {
      return;
    }

    this.speichert = true;
    this.fehler = null;
    this.validierung = null;

    const { url, platform, author, text, themen } = this.postForm.value;
    const aussage = aussageFuerAnfrage(this.aussage, themen ?? [], this.themenWahl.gemeinsam() === true);
    const request: AddPostRequest = {
      post: {
        // Ein Titel ist eine Zeile: eingefuegte Umbrueche werden zu Leerzeichen.
        title: einzeilig(this.postForm.value.title),
        text,
        // Gespeichert wird der Name, wie die Karte ihn zeigt.
        platform: plattformName(platform),
        // Optional (#618): leer bleibt leer, damit kein Konto Dritter erfunden wird.
        author: (author ?? '').trim() || null,
        url: url.trim(),
        // Anregungen (#804): nur mit dem Schalter; der Server speichert sie sonst nicht.
        ...(this.anregungenAn()
          ? {
              kniffe: this.postForm.value.kniffe ?? [],
              lernpunkte: this.lernpunkte,
              kopiervorlage: (this.postForm.value.kopiervorlage ?? '').trim() || null,
            }
          : {}),
      },
      ...aussage,
    };

    this.postService.addPost(request).subscribe({
      next: (antwort) => {
        this.speichert = false;
        this.responseId = antwort.id;
        this.success.emit(alsGespeichert(antwort.id, this.aussage, aussage, antwort));
      },
      error: (error: Error) => {
        // Die Eingaben bleiben stehen; der Knopf speichert dasselbe noch einmal.
        this.logger.error('Error saving post', error);
        this.speichert = false;
        // Ohne Einwilligung sagt der Hinweiskasten ueber dem Formular, was zu tun ist (B4).
        if (einwilligungFehlt(error)) {
          this.fehler = null;
          this.einwilligungZustand.hinweisZeigen();
          return;
        }
        this.validierung = validierungsMeldung(error);
        this.fehler = this.validierung ?? SPEICHERN_FEHLGESCHLAGEN;
      },
    });
  }
}
