import { ueberTastatur } from '../beitragsformular/formular-leiste/formular-leiste.component';
import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, ViewChild, ViewRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { TextFieldModule } from '@angular/cdk/text-field';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import {
  Einwurf,
  EinwurfService,
  EinwerfenRequest,
  HOECHSTENS_THEMEN_JE_EINWURF,
} from '../services/einwurf.service';
import { ThemenService } from '../services/themen.service';
import { Thema } from '../services/dtos/themenDtos';
import { ThemenAuswahlComponent } from '../shared/themen/themen-auswahl.component';
import { ThemenVorschlaege } from '../shared/themen/themen-vorschlaege';
import {
  EinwurfBeitrag,
  StufenAnzeige,
  beitraegeVonEinwurf,
  stufenAnzeigeVonEinwurf,
} from '../beitragskarte/karten-daten';
import { EinwurfBeitragSheetComponent } from '../fangkorb/einwurf-beitrag-sheet.component';
import {
  GeteilteFelder,
  SHARE_FELDER_SCHLUESSEL,
  felderAusShareDaten,
} from '../share-target/share-target.guard';
import { trackingParameterEntfernen, urlsInTextBereinigen } from '../shared/url-bereinigen';
import { FANGKORB_BESCHREIBUNG, MENUE_ICONS } from '../shared/fangkorb-texte';
import { Cc0HinweisComponent } from '../shared/cc0-hinweis/cc0-hinweis.component';
import { CC0_ERKLAERUNG_URL } from '../shared/consent-hinweis';
import { oeffnetTastatur, tastaturSichtbar } from '../shared/components/hauptnavigation/hauptnavigation.component';
import { LoggingService } from '../services/logging.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';
import { Meilenstein } from '../services/usage-tracking.service';
import { NavigationService } from '../services/navigation.service';
import { NavHinweiseService } from '../shared/components/hauptnavigation/nav-hinweise.service';
import { RouterLink } from '@angular/router';
import { ROUTES } from '../shared/constants/app.constants';
import { SHARED_IMPORTS } from '../shared/shared-imports';
import { FundArt } from '../shared/stufen-bild/stufen-bild';
import { FundIconComponent } from '../shared/stufen-bild/fund-icon.component';
import { BRAUN_TEXTE } from '../fangkorb/braunbrocken';
import { EinwilligungHinweisComponent } from '../einwilligung/einwilligung-hinweis.component';
import { einwilligungFehlt } from '../services/art9-einwilligung.service';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { Subject, of, timer } from 'rxjs';
import { catchError, map, switchMap, takeUntil, tap } from 'rxjs/operators';
import { TAGESDECKEL_MELDUNG, tagesdeckelErreicht } from '../beitragsformular/speicherfehler';

export const HINWEIS_LIMIT = 5000;

/** So lange nach dem letzten Tastendruck wird gefragt, ob es den Link schon gibt. */
export const LINK_PRUEFEN_NACH_MS = 400;

/** Ein vorhandener Einwurf mit gleichem Link, wie das Formular ihn zeigt. */
export interface GleicherEinwurf {
  stufe: StufenAnzeige;
  /**
   * Die verknuepften Beitraege; leer, solange er nicht ausformuliert ist. Auch ein
   * verworfener Einwurf kann welche haben, wenn ihn jemand vorher ausformuliert
   * hat - dann zeigt das Formular die Stufe "Verworfen" und trotzdem den Beitrag,
   * denn den gibt es ja. Gesperrte und geloeschte Beitraege fehlen; ist keiner
   * mehr sichtbar, steht statt "Ausformuliert" ihr Zustand (#507).
   */
  beitraege: EinwurfBeitrag[];
}

function alsGleicherEinwurf(einwurf: Einwurf): GleicherEinwurf {
  return {
    stufe: stufenAnzeigeVonEinwurf(einwurf),
    beitraege: beitraegeVonEinwurf(einwurf),
  };
}

/**
 * Womit ein Seitentitel frueher im Hinweis-Feld vorbelegt war. Neue Vorbelegungen tragen
 * es nicht mehr, es sah nach Debug-Ausgabe aus (Persona-Runde 2, P44); die Vorbelegung
 * zeigt das Feld selbst ("Vorschlag aus dem Teilen"). Die Karte schneidet es bei alten
 * Einwuerfen weiter ab (SEITENTITEL_MARKE in karten-daten.ts).
 */
export const SEITENTITEL_PRAEFIX = 'Seitentitel: ';

/** Ein angehaengter Seitenname wie "… | tagesschau.de" am Ende eines Seitentitels. */
const SEITENNAME_AM_ENDE = /\s+\|\s+[^|]+$/;

/** Der Seitentitel ohne angehaengten Seitennamen; bleibt nichts davor, der ganze Titel. */
export function ohneSeitenname(titel: string): string {
  const ohne = titel.replace(SEITENNAME_AM_ENDE, '').trim();
  return ohne || titel.trim();
}

/** Ein Link und nur ein Link. Der Server prueft ihn noch einmal richtig. */
const NUR_EIN_LINK = /^https?:\/\/\S+$/i;

function nurEinLink(control: AbstractControl): ValidationErrors | null {
  const wert = (control.value ?? '').trim();
  return wert && !NUR_EIN_LINK.test(wert) ? { keinLink: true } : null;
}

/** Der Vorschlag fuer das Hinweis-Feld aus geteilten Feldern, oder null. */
export function hinweisVorschlag(geteilt: GeteilteFelder): string | null {
  const zeilen = [
    geteilt.titel ? ohneSeitenname(geteilt.titel) : null,
    geteilt.text,
  ].filter((zeile): zeile is string => !!zeile);
  return zeilen.length ? zeilen.join('\n').slice(0, HINWEIS_LIMIT) : null;
}

/** Die Erfolgskarte nach dem Einwerfen; ``einwurfId`` legt den Fund im Stapel nach oben. */
interface Erfolg {
  meilensteine: Meilenstein[];
  einwurfId: string | null;
}

/**
 * Einwerfen: zwei Felder, Link und Hinweis fuer andere. Eines davon genuegt.
 *
 * Kein Titel, kein Typ, keine Schalter -- das ist schon Destillieren. Optional bis zu
 * zwei Themen aus der festen Liste, eingeklappt hinter "Thema (optional)": Wer keins
 * waehlt, ist so schnell wie vorher; die Themen sind ein Fingerzeig fuer andere und
 * beim Ausformulieren die Vorauswahl fuer eine neue Aussage. Kommt der Einwurf aus dem Teilen-Menue, steht der Link im
 * Link-Feld; Seitentitel (ohne Seitenname) und uebriger Text stehen als markierte Vorbelegung im
 * Hinweis-Feld und werden nur gespeichert, wenn die Person sie stehen laesst.
 *
 * Liegt derselbe Link schon im Fangkorb, steht unter dem Link-Feld eine Anzeige mit
 * der Stufe des vorhandenen Einwurfs und, falls ausformuliert, seinem Beitrag
 * (#263). Sie haelt nicht auf: Einwerfen geht trotzdem.
 */
@Component({
  selector: 'app-einwerfen',
  standalone: true,
  imports: [
    ...SHARED_IMPORTS,
    CommonModule,
    RouterLink,
    TextFieldModule,
    Cc0HinweisComponent,
    EinwilligungHinweisComponent,
    ThemenAuswahlComponent,
    FundIconComponent,
  ],
  templateUrl: './einwerfen.component.html',
  styleUrls: ['./einwerfen.component.css'],
})
export class EinwerfenComponent implements OnInit, OnDestroy {
  private readonly einwilligungZustand = inject(Art9EinwilligungZustand);
  private destroy$ = new Subject<void>();

  readonly hinweisLimit = HINWEIS_LIMIT;
  readonly fangkorbBeschreibung = FANGKORB_BESCHREIBUNG;
  readonly fangkorbPfad = ROUTES.RAW_INPUT_LIST;
  private readonly navHinweise = inject(NavHinweiseService);
  readonly menueIcons = MENUE_ICONS;
  readonly hoechstensThemen = HOECHSTENS_THEMEN_JE_EINWURF;

  /** Die feste Themenliste; leer, solange sie nicht geladen (oder nicht ladbar) ist. */
  themenListe: Thema[] = [];
  /** Ob die Themenauswahl aufgeklappt ist; bleibt nach dem Einwerfen, wie die Person sie hatte. */
  themenOffen = false;
  /** Themenvorschlaege (#401) zum Hinweis-Text, hoechstens zwei wie die Wahl. */
  readonly themenVorschlaege = new ThemenVorschlaege(HOECHSTENS_THEMEN_JE_EINWURF);

  einwurfForm: FormGroup;

  wirdGespeichert = false;
  fehler: string | null = null;
  /**
   * Die Erfolgskarte nach dem Einwurf, statt des Formulars (Review 15.12.2026: Darunter sah
   * die Eingabe verloren aus); mit eingeschalteten Punkten dazu neu erreichte Meilensteine
   * (#351). Die Karte steht sofort, die Meilensteine kommen nach.
   */
  erfolg: Erfolg | null = null;
  @ViewChild('linkFeld') linkFeld?: ElementRef<HTMLInputElement>;
  @ViewChild('felder') private felder?: ElementRef<HTMLElement>;
  @ViewChild('leiste') private leiste?: ElementRef<HTMLElement>;
  /** Die Bildschirmtastatur ist offen: nur die schlanke Leiste klebt, das Textfeld bekommt drei Zeilen. */
  tastaturOffen = false;
  readonly cc0Url = CC0_ERKLAERUNG_URL;
  /** Hebt das Klebende über die Bildschirmtastatur, wie die Formular-Leiste (#616). */
  private readonly ueberTastaturSetzen = (): void => {
    const ausschnitt = window.visualViewport;
    if (ausschnitt) {
      this.felder?.nativeElement.style.setProperty('--ueber-tastatur', `${ueberTastatur(window.innerHeight, ausschnitt)}px`);
    }
  };
  /**
   * Die Tastatur geht auf, zu oder ändert ihre Höhe. Am sichtbaren Ausschnitt, nicht am Fokus: Beim Tippen
   * auf „Ablegen“ verliert das Feld den Fokus zuerst, und der Knopf darf dabei nicht wegrücken.
   */
  private readonly ausschnittGroesse = (): void => {
    this.ueberTastaturSetzen();
    this.tastaturOffen = tastaturSichtbar();
    this.cdr.detectChanges();
    // Auch Zoomen ändert den Ausschnitt: Wer hineingezoomt hat, wird nicht zurückgerollt
    if ((window.visualViewport?.scale ?? 1) <= 1.01) {
      this.feldAntippen();
    }
  };

  /** Rückt das Feld, in das man tippt, zwischen Kopf und Leiste; erst nach dem eigenen Scrollen des Browsers. */
  feldAntippen(beimTippen = false): void {
    requestAnimationFrame(() => this.feldFreiStellen(beimTippen));
  }

  private feldFreiStellen(beimTippen: boolean): void {
    const aktiv = document.activeElement;
    const ausschnitt = window.visualViewport;
    const leiste = this.leiste?.nativeElement;
    if (!this.tastaturOffen || !ausschnitt || !leiste || !oeffnetTastatur(aktiv) || !this.felder?.nativeElement.contains(aktiv)) {
      return;
    }
    // Nur am Handy klebt die Leiste (einwerfen.component.css)
    if (getComputedStyle(leiste).position !== 'sticky') {
      return;
    }
    const feld = (aktiv!.closest('mat-form-field') ?? aktiv!).getBoundingClientRect();
    const kopf = document.querySelector('app-mobile-header')?.getBoundingClientRect().bottom ?? 0;
    const oben = Math.max(ausschnitt.offsetTop, kopf) + 8;
    const unten = ausschnitt.offsetTop + ausschnitt.height - leiste.offsetHeight - 8;
    let weg = feld.top < oben ? feld.top - oben : Math.max(0, Math.min(feld.bottom - unten, feld.top - oben));
    // Passt das Feld nicht ganz hinein, zählt beim Antippen sein oberer Rand; wer am Ende weiterschreibt,
    // braucht den unteren, sonst läge die Schreibmarke hinter der Leiste
    if (beimTippen && feld.height > unten - oben) {
      const text = aktiv as HTMLTextAreaElement;
      weg = text.selectionStart === text.value.length ? feld.bottom - unten : 0;
    }
    if (weg) {
      window.scrollBy({ top: weg, behavior: 'instant' });
    }
  }
  @ViewChild('erfolgKarte') erfolgKarte?: ElementRef<HTMLElement>;
  private readonly cdr = inject(ChangeDetectorRef);
  /**
   * Ob der aktuelle Feldinhalt aus dem Teilen-Menue stammt. Steuert nur den
   * Weg des naechsten Einwurfs und wird danach zurueckgesetzt: das
   * Formular bleibt offen, und was jemand danach von Hand eintippt, ist wieder
   * ein Web-Einwurf.
   */
  ausShare = false;
  /** Der Text, mit dem das Hinweis-Feld aus dem Teilen vorbelegt wurde. */
  vorbelegung: string | null = null;
  /** Einwuerfe mit gleichem Link wie im Link-Feld, neueste zuerst. */
  gleicheEinwuerfe: GleicherEinwurf[] = [];

  /** Ein kurzer Hinweis, wenn der Einwurf einen Meilenstein bringt (#351). */
  private meilensteinHinweis = inject(MeilensteinHinweisService);

  constructor(
    private fb: FormBuilder,
    private einwurfService: EinwurfService,
    private logger: LoggingService,
    private navigationService: NavigationService,
    private bottomSheet: MatBottomSheet,
    private themenService: ThemenService,
  ) {
    this.einwurfForm = this.fb.group({
      link: ['', nurEinLink],
      hinweis: ['', Validators.maxLength(HINWEIS_LIMIT)],
      themen: [[] as string[]],
    });
    // Nur bei aufgeklappter Themenwahl: Wer sie nicht sieht, schickt den Hinweis nicht ab.
    this.einwurfForm
      .get('hinweis')!
      .valueChanges.pipe(takeUntilDestroyed())
      .subscribe(() => this.vorschlagsTextSetzen());
  }

  /** Themenwahl auf- oder zuklappen; aufgeklappt fragt sie nach Vorschlaegen zum Hinweis. */
  themenUmschalten(): void {
    this.themenOffen = !this.themenOffen;
    this.vorschlagsTextSetzen();
  }

  private vorschlagsTextSetzen(): void {
    this.themenVorschlaege.text(this.themenOffen ? this.einwurfForm.value.hinweis : '');
  }

  ngOnInit(): void {
    window.visualViewport?.addEventListener('resize', this.ausschnittGroesse);
    window.visualViewport?.addEventListener('scroll', this.ueberTastaturSetzen);
    // Ist die Liste nicht ladbar, fehlt die Themenwahl; einwerfen geht trotzdem.
    this.themenService
      .liste()
      .pipe(takeUntil(this.destroy$))
      .subscribe({ next: (liste) => (this.themenListe = liste), error: () => (this.themenListe = []) });
    // Vor der Vorbelegung: Auch ein geteilter Link wird geprueft.
    this.gleichenLinkPruefen();
    const geteilt = this.geteilteFelderHolen();
    if (geteilt) {
      this.vorbelegung = hinweisVorschlag(geteilt);
      this.einwurfForm.patchValue({ link: geteilt.url ?? '', hinweis: this.vorbelegung ?? '' });
      this.ausShare = true;
    }
  }

  /**
   * Holt die ueber das Teilen-Menue hereingereichten Felder und raeumt sie weg.
   *
   * Einmalig mit Absicht: bleibt der Wert liegen, befuellt sich das Formular auch
   * beim naechsten regulaeren Aufruf wieder mit demselben Link. Der Zugriff kann
   * werfen (privater Modus, blockierte Seitendaten) -- dann gibt es eben keine
   * Vorbelegung, aber das Formular funktioniert. Liegt noch Klartext einer
   * aelteren Version dort, wird er wie ein geteilter Text zerlegt.
   */
  private geteilteFelderHolen(): GeteilteFelder | null {
    let wert: string | null;
    try {
      wert = sessionStorage.getItem(SHARE_FELDER_SCHLUESSEL);
      if (wert) {
        sessionStorage.removeItem(SHARE_FELDER_SCHLUESSEL);
      }
    } catch {
      return null;
    }
    if (!wert) {
      return null;
    }

    try {
      const gelesen = JSON.parse(wert) as Partial<GeteilteFelder> | null;
      if (gelesen && typeof gelesen === 'object') {
        return {
          url: typeof gelesen.url === 'string' ? gelesen.url : null,
          titel: typeof gelesen.titel === 'string' ? gelesen.titel : null,
          text: typeof gelesen.text === 'string' ? gelesen.text : null,
        };
      }
    } catch {
      // Kein JSON: Klartext einer aelteren Version, siehe unten.
    }
    return felderAusShareDaten({ text: wert });
  }

  /**
   * Fragt nach einer Tipppause, ob ein gleicher Link schon im Fangkorb liegt.
   *
   * Gefragt wird mit dem Link, wie er gespeichert wuerde (ohne Tracking-Parameter);
   * was als gleich gilt, entscheidet der Server. Jede Aenderung am Feld leert die
   * Anzeige und bricht Wartezeit und laufende Frage ab (switchMap vor dem Timer):
   * Eine spaete Antwort zu einem Link, der nicht mehr dasteht, kommt so nie an,
   * auch nicht nach dem Einwerfen, wenn das Feld leer ist. Scheitert die Frage,
   * gibt es eben keine Anzeige - am Einwerfen aendert sie nichts.
   */
  private gleichenLinkPruefen(): void {
    this.einwurfForm
      .get('link')!
      .valueChanges.pipe(
        map((wert: string | null) => (wert ?? '').trim()),
        map((link) => (NUR_EIN_LINK.test(link) ? trackingParameterEntfernen(link) : '')),
        tap(() => (this.gleicheEinwuerfe = [])),
        switchMap((link) =>
          link
            ? timer(LINK_PRUEFEN_NACH_MS).pipe(
                switchMap(() => this.einwurfService.mitGleichemLink(link)),
                catchError((error) => {
                  this.logger.warn('Pruefung auf gleichen Link fehlgeschlagen', error);
                  return of([]);
                }),
              )
            : of([]),
        ),
        takeUntil(this.destroy$),
      )
      .subscribe((einwuerfe) => (this.gleicheEinwuerfe = einwuerfe.map(alsGleicherEinwurf)));
  }

  /**
   * Zugaenglicher Name des Knopfs: Bei mehreren Einwuerfen hiesse sonst jeder
   * Knopf gleich. Die Stufe allein reicht nicht, zwei koennen dieselbe haben.
   */
  beitragAnsehenLabel(einwurf: GleicherEinwurf, index: number): string {
    const was = einwurf.beitraege.length === 1 ? 'Beitrag' : 'Beiträge';
    if (this.gleicheEinwuerfe.length === 1) {
      return `${was} ansehen`;
    }
    return `${was} ansehen, Fundstück ${index + 1} von ${this.gleicheEinwuerfe.length}, ${einwurf.stufe.name}`;
  }

  /** Die Beitraege eines vorhandenen Einwurfs, im selben Sheet wie im Fangkorb. */
  beitragAnsehen(einwurf: GleicherEinwurf): void {
    this.bottomSheet.open(EinwurfBeitragSheetComponent, {
      data: { beitraege: einwurf.beitraege },
      ariaLabel: 'Antwort zu diesem Fundstück',
    });
  }

  /** Die gewaehlten Schluessel. */
  get themen(): string[] {
    return this.einwurfForm.value.themen ?? [];
  }

  themenSetzen(themen: string[]): void {
    this.einwurfForm.patchValue({ themen });
  }

  /** Die gewaehlten Themen fuer die eingeklappte Zeile, mit Name und Motiv, in der Reihenfolge der Wahl. */
  get gewaehlteThemen(): Thema[] {
    return this.themen
      .map((s) => this.themenListe.find((t) => t.schluessel === s))
      .filter((thema): thema is Thema => !!thema);
  }

  get link(): string {
    return (this.einwurfForm.value.link ?? '').trim();
  }

  get hinweis(): string {
    return (this.einwurfForm.value.hinweis ?? '').trim();
  }

  /** Beide Felder leer - die einzige Pflicht, die der Fangkorb kennt. */
  get istLeer(): boolean {
    return !this.link && !this.hinweis;
  }

  get kannEinwerfen(): boolean {
    return !!this.art && !this.istLeer && this.einwurfForm.valid && !this.wirdGespeichert;
  }

  /** Solange der Vorschlag unveraendert dasteht, ist er als Vorbelegung markiert. */
  get istVorbelegt(): boolean {
    return !!this.vorbelegung && this.einwurfForm.value.hinweis === this.vorbelegung;
  }

  vorbelegungEntfernen(): void {
    this.einwurfForm.patchValue({ hinweis: '' });
    this.vorbelegung = null;
  }

  einwerfen(): void {
    if (!this.kannEinwerfen) {
      this.einwurfForm.markAllAsTouched();
      return;
    }

    // Tracking-Parameter fliegen hier raus und nicht erst im Share-Pfad: dieselbe
    // Adresse von Hand eingefuegt haette sonst dasselbe Problem -- pro Einwurf ein
    // anderer Link, und ein fremdes Token in der Datenbank.
    const anfrage: EinwerfenRequest = {};
    if (this.link) {
      anfrage.url = trackingParameterEntfernen(this.link);
    }
    if (this.hinweis) {
      anfrage.content = urlsInTextBereinigen(this.hinweis);
    }
    if (this.ausShare) {
      anfrage.source_channel = 'share';
    }
    if (this.themen.length) {
      anfrage.themen = this.themen;
    }
    // Ohne Angabe ist ein Fund ein Goldnugget; geschickt wird nur der Braunbrocken
    if (this.art === 'braun') {
      anfrage.art = 'braun';
    }

    this.wirdGespeichert = true;
    this.fehler = null;
    this.erfolg = null;

    this.einwurfService.einwerfen(anfrage).subscribe({
      next: (antwort) => {
        this.wirdGespeichert = false;
        // Das Formular ist leer, wenn „Noch eins ablegen“ es zurueckholt.
        this.einwurfForm.reset({ link: '', hinweis: '', themen: [] });
        this.erfolgBraun = this.art === 'braun';
        this.art = null;
        this.vorbelegung = null;
        this.ausShare = false;
        this.erfolgZeigen(antwort?.id ?? null);
      },
      error: (error) => {
        this.logger.error('Einwurf fehlgeschlagen', error);
        this.wirdGespeichert = false;
        // Ohne Einwilligung sagt der Hinweiskasten ueber dem Formular, was zu tun ist;
        // "versuche es erneut" waere der falsche Rat (B4).
        if (einwilligungFehlt(error)) {
          this.fehler = null;
          this.einwilligungZustand.hinweisZeigen();
          return;
        }
        if (tagesdeckelErreicht(error)) {
          this.fehler = TAGESDECKEL_MELDUNG;
          return;
        }
        this.fehler =
          error?.status === 422
            ? 'Damit lässt sich nichts ablegen. Der Link muss mit http:// oder https:// beginnen, und es sind höchstens zwei Themen möglich.'
            : 'Das Fundstück konnte nicht gespeichert werden. Bitte versuche es erneut.';
      },
    });
  }

  /** Die Karte steht sofort und bekommt den Fokus, denn der gedrueckte Knopf verschwindet; Meilensteine kommen nach. */
  private erfolgZeigen(einwurfId: string | null): void {
    const karte: Erfolg = { meilensteine: [], einwurfId };
    this.erfolg = karte;
    // Kommt die Antwort erst nach dem Verlassen der Seite, bleibt die Perle ruhig
    this.navHinweise.fundAbgelegt.set(!(this.cdr as ViewRef).destroyed);
    // Kommt die Antwort erst nach dem Verlassen der Seite, gibt es nichts mehr zu zeigen.
    if (!(this.cdr as ViewRef).destroyed) {
      this.cdr.detectChanges();
      this.erfolgKarte?.nativeElement.focus();
    }
    this.meilensteinHinweis
      .neueErreichte()
      .pipe(takeUntil(this.destroy$))
      .subscribe((neu) => {
        // Nur merken, wenn die Karte noch steht und die Zeile also angezeigt wird.
        if (neu.length && this.erfolg === karte) {
          karte.meilensteine = neu;
          this.meilensteinHinweis.merken(neu);
        }
      });
  }

  /** „Meilenstein erreicht: Erster Einwurf“, bei mehreren alle Namen. */
  get meilensteinZeile(): string {
    const namen = (this.erfolg?.meilensteine ?? []).map((m) => m.name);
    return namen.length === 1 ? `Meilenstein erreicht: ${namen[0]}` : `Meilensteine erreicht: ${namen.join(', ')}`;
  }

  /** Der nächste Schritt: der Stapel von Mitschreiben mit genau diesem Fund oben. */
  weiterZuMitschreiben(): void {
    this.navigationService.navigateToFangkorb(this.erfolg?.einwurfId ?? null);
  }

  meineEinwuerfe(): void {
    this.navigationService.navigateToMeineEinwuerfe();
  }

  /** Goldnugget oder Braunbrocken (Fundstück-Feature): zwei Bildknöpfe „Gut“ / „Mist“, Standard Gold. */
  /** Nichts vorausgewählt (Maintainer 22.12.2026): Sonst landet eiliger Mist als Gold. */
  art: FundArt | null = null;
  readonly braunTexte = BRAUN_TEXTE;
  /** Der zuletzt abgelegte war ein Braunbrocken: Im Stapel warten Wege statt des Satzfelds. */
  erfolgBraun = false;

  artWaehlen(art: FundArt): void {
    this.art = art;
  }

  nochEiner(): void {
    this.erfolg = null;
    this.navHinweise.fundAbgelegt.set(false);
    // Erst einblenden: Ein verstecktes Feld nimmt keinen Fokus.
    this.cdr.detectChanges();
    this.linkFeld?.nativeElement.focus();
  }

  zurueckZurStartseite(): void {
    this.navigationService.navigateToStart();
  }

  ngOnDestroy(): void {
    window.visualViewport?.removeEventListener('resize', this.ausschnittGroesse);
    window.visualViewport?.removeEventListener('scroll', this.ueberTastaturSetzen);
    this.navHinweise.fundAbgelegt.set(false);
    this.destroy$.next();
    this.destroy$.complete();
  }
}
