import { Component, ElementRef, HostListener, OnDestroy, OnInit, inject } from '@angular/core';
import { FormControl, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatRadioModule } from '@angular/material/radio';
import { firstValueFrom, merge, Observable, of, Subject, throwError } from 'rxjs';
import { debounceTime, map, switchMap, take, takeUntil, tap } from 'rxjs/operators';

import { SHARED_IMPORTS } from '../shared/shared-imports';
import { TITEL_BEISPIELE } from '../shared/schreibregeln';
import { LEGAL_ENTITY } from '../shared/legal-entity';
import { sperrgrundLabel } from '../shared/sperrgruende';
import {
  Einwurf,
  Satz,
  EinwurfService,
  SATZ_LIMIT,
} from '../services/einwurf.service';
import { AuthService } from '../auth/auth.service';
import { LoggingService } from '../services/logging.service';
import { typBeschreibung, typLabel } from '../shared/content-type-registry';
import {
  DestillierUebergabeService,
  SCHRITT_PARAM,
  REIHE_PARAM,
  TAB_PARAM,
} from './destillier-uebergabe.service';
import { EINWURF_PARAM, SATZ_PARAM } from './einwurf-adresse';
import { DESTILLIER_MOMENT_MS, DestillierMomentService } from './destillier-moment.service';
import { DestillierMomentComponent } from './destillier-moment.component';
import {
  FangkorbTab,
  LEER_GEFISCHT,
  andererTab,
  passtZumTab,
  tabName,
  tabAus,
  tabMerken,
  verworfenEinblenden,
  wartenImTab,
} from '../fangkorb/fangkorb-filter';
import { NavigationService } from '../services/navigation.service';
import { FORMULAR_PFAD, FormularTyp } from '../shared/formular-adresse';
import { BeitragskarteComponent } from '../beitragskarte/beitragskarte.component';
import { ThemenAufklapperComponent } from '../shared/themen/themen-aufklapper.component';
import { FormularStandService } from '../beitragsformular/reiter/formular-stand.service';
import { FORMULAR_REITER } from '../beitragsformular/reiter/reiter-wechsel';
import { typVorschlag } from '../beitragsformular/reiter/typ-vorschlag';
import { EinwurfThemenComponent } from '../shared/themen/einwurf-themen.component';
import { Thema } from '../services/dtos/themenDtos';
import { BeitragAnsehenService } from '../beitragsformular/beitrag-ansehen.service';
import { KartenDaten, ausEinwurf, istSichtbar, istVerwerfbar } from '../beitragskarte/karten-daten';
import { verwerfenFehlertext } from '../shared/fangkorb-texte';
import { CONSENT_HINWEIS_SATZ } from '../shared/consent-hinweis';
import { HilfeUmschalterComponent } from '../shared/components/hilfe-umschalter/hilfe-umschalter.component';
import { ImRundgangComponent } from '../rundgang/im-rundgang.component';
import { Cc0HinweisComponent } from '../shared/cc0-hinweis/cc0-hinweis.component';
import { EinwilligungHinweisComponent } from '../einwilligung/einwilligung-hinweis.component';
import { entwurfSichern } from '../einwilligung/entwurf-vor-einwilligung';
import { einwilligungFehlt } from '../services/art9-einwilligung.service';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { satzVorschlagAusHinweis } from '../shared/vorschlag/vorschlag';
import { VorschlagHinweisComponent } from '../shared/vorschlag/vorschlag-hinweis.component';
import { FunktionenService } from '../services/funktionen.service';
import {
  STARTSEITE_ERKLAERUNG,
  STARTSEITE_AUS_DEM_HINWEIS,
  STARTSEITE_FEHLER,
  STARTSEITE_FREIGEGEBEN,
  STARTSEITE_GEMELDET,
  STARTSEITE_GESPERRT_ENDE,
  STARTSEITE_GESPERRT_NACH,
  STARTSEITE_GESPERRT_VOR,
  uebernimmtHinweis,
  STARTSEITE_KNOPF,
  STARTSEITE_ZURUECK_KNOPF,
} from '../shared/satz-feed-texte';

/** Wie lange nach dem letzten Tastendruck der Satz gespeichert wird. */
export const AUTOSAVE_VERZOEGERUNG_MS = 1000;

type Beitragstyp = 'commentary' | 'generictext' | 'post';

/** Die Typwahl, mit denselben Saetzen wie auf der Beitragen-Seite (aus der Registry). */
export const TYPEN: ReadonlyArray<{ wert: Beitragstyp; name: string; erlaeuterung: string }> = [
  { wert: 'commentary', name: typLabel('commentary'), erlaeuterung: typBeschreibung('commentary') },
  { wert: 'generictext', name: typLabel('generictext'), erlaeuterung: typBeschreibung('generictext') },
  { wert: 'post', name: typLabel('post'), erlaeuterung: typBeschreibung('post') },
];

/**
 * Destillieren: aus einem Einwurf in einem Satz den Punkt herausarbeiten.
 *
 * Erst der Satz, dann die Typwahl, dann das Beitragsformular. Wer den Satz nicht
 * formulieren kann, verwirft (nur beim eigenen Einwurf) oder stellt zurueck.
 * Saetze anderer zum selben Einwurf stehen lesbar ueber dem eigenen Feld - es
 * gibt keine Sperre, jeder formuliert seinen eigenen.
 *
 * Der Ablauf muss am Handy unterbrechbar sein: Der Satz wird verzoegert beim
 * Tippen, beim Verlassen des Felds, bei jedem Knopf und beim Wegwechseln der App
 * (keepalive) serverseitig gespeichert. Ohne ID in der Adresse oeffnet sich der
 * naechste offene Einwurf ohne eigenen Satz, sonst "Hier wartet gerade nichts." mit dem Hinweis,
 * wie viele Einwuerfe beim Ausformulieren warten.
 *
 * "Naechster Einwurf" (frueher "Spaeter") merkt den Satz oder ueberspringt den
 * Einwurf und oeffnet gleich den naechsten: Destillieren als Serie.
 */
@Component({
  selector: 'app-destillieren',
  standalone: true,
  imports: [
    ...SHARED_IMPORTS,
    MatRadioModule,
    RouterLink,
    BeitragskarteComponent,
    Cc0HinweisComponent,
    EinwilligungHinweisComponent,
    EinwurfThemenComponent,
    ThemenAufklapperComponent,
    DestillierMomentComponent,
    VorschlagHinweisComponent,
    HilfeUmschalterComponent, ImRundgangComponent,
  ],
  templateUrl: './destillieren.component.html',
  styleUrls: ['../shared/erklaerung.css', './destillieren.component.css'],
})
export class DestillierenComponent implements OnInit, OnDestroy {
  private readonly einwilligungZustand = inject(Art9EinwilligungZustand);
  private readonly destillierMoment = inject(DestillierMomentService);
  /**
   * Der Destillier-Moment (V2, Entscheidung 28.11.2026): der eben destillierte Satz des
   * vorigen Einwurfs, als Statuszeile ueber diesem. Steht DESTILLIER_MOMENT_MS lang oder
   * bis zur naechsten Eingabe; null ohne Moment.
   */
  momentSatz: string | null = null;
  private momentTimer: ReturnType<typeof setTimeout> | null = null;
  readonly satzLimit = SATZ_LIMIT;
  readonly satzBeispiel = TITEL_BEISPIELE.gut[0];
  readonly typen = TYPEN;
  readonly consentHinweis = CONSENT_HINWEIS_SATZ;
  /** Satz-Feed (Schalter satz_feed): Freigabe des eigenen Satzes für die Startseite. */
  readonly satzFeedAn = inject(FunktionenService).an('satz_feed');
  private readonly funktionen = inject(FunktionenService);
  private readonly formularStand = inject(FormularStandService);
  /** Reiter im Beitragsformular statt der Typwahl, Themen eingeklappt (Schalter formular_reiter). */
  readonly reiterAn = this.funktionen.an(FORMULAR_REITER);
  /** Ob die Themen am Satz dann aufgeklappt sind. */
  themenOffen = false;
  readonly startseiteErklaerung = STARTSEITE_ERKLAERUNG.text;
  readonly startseiteKnopf = STARTSEITE_KNOPF;
  readonly startseiteZurueckKnopf = STARTSEITE_ZURUECK_KNOPF;
  readonly startseiteAusDemHinweis = STARTSEITE_AUS_DEM_HINWEIS;
  readonly startseiteGesperrtVor = STARTSEITE_GESPERRT_VOR;
  readonly startseiteGesperrtNach = STARTSEITE_GESPERRT_NACH;
  readonly startseiteGesperrtEnde = STARTSEITE_GESPERRT_ENDE;
  readonly KONTAKT_MAIL = LEGAL_ENTITY.KONTAKT_MAIL;
  /** Sperrgrund, wenn die Moderation den eigenen Satz von der Startseite genommen hat (Art. 17 DSA). */
  startseiteGesperrt: string | null = null;
  /** Eine Meldung zum eigenen Satz ist offen. */
  startseiteGemeldet = false;
  /**
   * Der Satz, so wie er für die Startseite freigegeben ist; null ohne Freigabe. Der Server
   * nimmt die Freigabe beim Speichern eines geänderten Satzes zurück, deshalb gilt sie hier
   * nur, solange der gespeicherte Satz derselbe ist (startseiteFreigegeben).
   */
  private startseiteSatz: string | null = null;
  /** Freigeben oder Herunternehmen läuft. */
  startseiteArbeitet = false;
  /** Warum die Freigabe nicht geklappt hat (Text des Servers, z. B. Satz geändert). */
  startseiteFehler = '';
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  satz = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(SATZ_LIMIT)],
  });
  einwurf: Einwurf | null = null;
  schritt: 'satz' | 'typwahl' = 'satz';
  /** Erklärung hinter dem Info-Symbol an der Frage nach dem Satz; anfangs zu. */
  satzErklaert = false;
  /**
   * Der fremde Satz, mit dem ausformuliert wird ("Mit diesem Satz ausformulieren",
   * Entscheidung 28.11.2026); null mit dem eigenen. Steht als ?satz=<id> in der Adresse.
   */
  gewaehlterSatz: Satz | null = null;
  typ: FormularTyp = 'commentary';
  laedt = true;
  arbeitet = false;
  /** Welche Liste leer gefischt ist: "destillieren" oder, in der Serie beim Ausformulieren, "ausformulieren". */
  leer: FangkorbTab | null = null;
  /** Im leeren Zustand: wie viele Einwuerfe im anderen Tab warten; null, solange unbekannt. */
  imAnderenAnzahl: number | null = null;
  fehler: string | null = null;
  readonly leerGefischtText = LEER_GEFISCHT;

  /**
   * Der Vorschlag aus dem Hinweis des Einwurfs (Vorbelegen, Entscheidung 28.11.2026), solange
   * er unveraendert im Feld steht; null ohne oder sobald die Person tippt oder leert. Ein
   * Vorschlag wird nie im Hintergrund gespeichert, nur mit „Ausformulieren“.
   */
  satzVorschlag: string | null = null;

  private zuletztGespeichert = '';
  private destroy$ = new Subject<void>();
  /** Ein anderer Fund: Eine noch offene Weiterleitung des vorigen gilt nicht mehr. */
  private readonly neuGeladen$ = new Subject<void>();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private einwurfService: EinwurfService,
    private authService: AuthService,
    private uebergabe: DestillierUebergabeService,
    private navigation: NavigationService,
    private logger: LoggingService,
    private beitragAnsehenDienst: BeitragAnsehenService,
  ) {}

  ngOnInit(): void {
    // Der Pfeil im Kopf soll den Satz nicht liegen lassen.
    this.navigation.registerBeforeBack(this.satzSichernVorZurueck);
    this.route.paramMap
      .pipe(takeUntil(this.destroy$))
      .subscribe((params) => this.laden(params.get('id')));

    this.satz.valueChanges
      .pipe(debounceTime(AUTOSAVE_VERZOEGERUNG_MS), takeUntil(this.destroy$))
      .subscribe(() => this.satzSpeichern());

    // Die naechste Eingabe nimmt den Destillier-Moment weg: Jetzt geht es um diesen Einwurf.
    // Und sie macht aus dem Vorschlag den eigenen Satz, der wie jeder gespeichert wird.
    this.satz.valueChanges.pipe(takeUntil(this.destroy$)).subscribe((wert) => {
      this.momentAusblenden();
      if (this.satzVorschlag !== null && wert !== this.satzVorschlag) {
        this.satzVorschlag = null;
      }
    });
  }

  /** Android friert die Seite beim App-Wechsel ein - vorher noch sichern. */
  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.visibilityState === 'hidden') {
      this.satzSichern();
    }
  }

  /**
   * Verwerfen duerfen der Einwerfer und Admins, und nur offen oder destilliert -
   * dieselbe Regel wie im Fangkorb. Ueber "Weiter destillieren" kommen auch
   * Ausformuliertes und Verworfenes hierher; dort gaebe es nur ein 409.
   */
  get darfVerwerfen(): boolean {
    const einwurf = this.einwurf;
    if (!einwurf || !istVerwerfbar(einwurf)) {
      return false;
    }
    return einwurf.ist_eigener_einwurf === true || this.istAdmin;
  }

  private get istAdmin(): boolean {
    return !!this.authService.getUserInfo()?.isAdmin;
  }

  /** Steht noch der unveraenderte Vorschlag aus dem Hinweis im Feld? */
  get zeigtVorschlag(): boolean {
    return this.satzVorschlag !== null && this.satz.value === this.satzVorschlag;
  }

  /** „Leeren“ am Vorschlag: neu anfangen, gleich im Feld. */
  vorschlagLeeren(): void {
    this.satzVorschlag = null;
    this.satz.setValue('');
    document.getElementById('satz')?.focus();
  }

  get kannWeiter(): boolean {
    const satz = this.satz.value.trim();
    return satz.length > 0 && satz.length <= SATZ_LIMIT && !this.arbeitet;
  }

  /**
   * Der Einwurf als Kopfband ueber dem Satz-Feld - dasselbe Band wie in der Typwahl und
   * spaeter ueber dem Formular, nur ohne Satz: Der entsteht ja gerade darunter.
   */
  get einwurfBand(): KartenDaten | null {
    return this.kopfband('');
  }

  /**
   * Der Einwurf als Kopfband fuer die Typwahl, mit dem gerade formulierten Satz.
   * Zwischengespeichert, solange Einwurf und Satz gleich bleiben.
   */
  get einwurfKopf(): KartenDaten | null {
    return this.kopfband(this.gewaehlterSatz?.sentence ?? this.satz.value.trim());
  }

  private kopfband(satz: string): KartenDaten | null {
    const einwurf = this.einwurf;
    if (!einwurf) {
      return null;
    }
    if (this.kopfCache?.einwurf !== einwurf || this.kopfCache.satz !== satz) {
      const karte = ausEinwurf(einwurf);
      this.kopfCache = {
        einwurf,
        satz,
        karte: karte.einwurfAngaben
          ? {
              ...karte,
              einwurfAngaben: {
                ...karte.einwurfAngaben,
                kopfSatz: satz || undefined,
                // Der Einwurf ist vor dem Speichern des Satzes geladen; mit Satz ist er
                // schon destilliert, auch wenn seine drafts das noch nicht zeigen.
                stufe: satz && karte.einwurfAngaben.stufe === 'offen' ? 'destilliert' : karte.einwurfAngaben.stufe,
              },
            }
          : karte,
      };
    }
    return this.kopfCache.karte;
  }

  private kopfCache?: { einwurf: Einwurf; satz: string; karte: KartenDaten };

  /**
   * Neue Themen des Einwurfs (app-einwurf-themen): als neues Objekt, damit der Kopf sie
   * gleich zeigt (kopfCache). Das Formular laedt den Einwurf beim Oeffnen neu und nimmt
   * sie als Vorauswahl der neuen Aussage.
   */
  themenGeaendert(themen: Thema[]): void {
    if (this.einwurf) {
      this.einwurf = { ...this.einwurf, themen };
    }
  }

  /**
   * Ein schon verknuepfter Beitrag dieses Einwurfs (der erste sichtbare), fuer den
   * Hinweis in der Typwahl. Ein weiterer Beitrag bleibt moeglich - man soll nur
   * sehen, dass es schon einen gibt, etwa nach dem Zurueck von der Ergebnisseite.
   * Gesperrte und geloeschte zaehlen nicht: Die findet niemand mehr (#507).
   */
  get verknuepfterBeitrag(): { contentId: string; contentType: string | null } | null {
    const link = this.einwurf?.links?.find((verknuepfung) => istSichtbar(verknuepfung));
    return link ? { contentId: link.content_id, contentType: link.content_type } : null;
  }

  get verknuepfterBeitragAnsehbar(): boolean {
    return this.beitragAnsehenDienst.kannAnsehen(this.verknuepfterBeitrag?.contentType);
  }

  beitragAnsehen(): void {
    const beitrag = this.verknuepfterBeitrag;
    if (beitrag) {
      this.beitragAnsehenDienst.oeffnen(beitrag.contentId, beitrag.contentType);
    }
  }

  /**
   * Die Saetze anderer Personen zu diesem Einwurf, nach dem Kennzeichen vom Server
   * (#385). Ohne Kennzeichen lieber keinen als den eigenen Satz doppelt.
   */
  get fremdeSaetze(): Satz[] {
    return (this.einwurf?.drafts ?? []).filter((satz) => satz.ist_eigener_satz === false);
  }

  onBlur(): void {
    this.satzSpeichern();
  }

  weiter(): void {
    if (!this.kannWeiter) {
      return;
    }
    this.arbeitet = true;
    this.fehler = null;
    // Mit „Ausformulieren“ hat die Person den Vorschlag gesehen und nimmt ihn: Jetzt ist er ihr
    // Satz. Erst nach dem Speichern, sonst saehe ein Fehlschlag aus wie ein eigener Satz.
    this.speichernWennGeaendert(true).subscribe({
      next: () => {
        this.satzVorschlag = null;
        this.arbeitet = false;
        this.nachDemSatz();
      },
      error: (error) => this.speicherfehler(error),
    });
  }

  /** Der Satz steht: mit den Formular-Reitern gleich ins Formular, sonst in die Typwahl. */
  private nachDemSatz(): void {
    if (this.reiterAn()) {
      this.insFormular();
    } else {
      this.schrittSetzen('typwahl');
    }
  }

  /**
   * Das Formular mit den Reitern oeffnen; vorgewaehlt ist, was die Person zu diesem Fund schon
   * selbst gewaehlt hat, sonst der Typ-Vorschlag. ``ersetzen``: von einer Adresse der Typwahl
   * aus, damit „Zurueck“ nicht wieder in die Weiterleitung laeuft.
   */
  private insFormular(ersetzen = false): void {
    const einwurf = this.einwurf;
    if (!einwurf) {
      return;
    }
    this.typ = this.formularStand.eigeneWahl(einwurf.id) ?? typVorschlag(einwurf);
    this.formularOeffnen(ersetzen);
  }

  /**
   * Den Schritt wechseln und in der Adresse mitfuehren.
   *
   * Der Schritt steht in der Adresse, damit ein Neustart der PWA an derselben
   * Stelle weitermacht und die Kopfzeile den passenden Titel zeigen kann
   * (RouteConfigService). ``replaceUrl``, weil es kein eigener Halt in der
   * History ist - der Knopf "Zurueck" im Ablauf fuehrt zum Satz.
   */
  private schrittSetzen(schritt: 'satz' | 'typwahl'): void {
    this.schritt = schritt;
    const satzId = schritt === 'typwahl' ? (this.gewaehlterSatz?.id ?? null) : null;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [SCHRITT_PARAM]: schritt === 'typwahl' ? 'typwahl' : null, [SATZ_PARAM]: satzId },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  spaeter(): void {
    const einwurf = this.einwurf;
    if (!einwurf) {
      return;
    }
    this.arbeitet = true;
    this.fehler = null;
    this.speichernWennGeaendert().subscribe({
      next: () => {
        // Nicht gleich wieder anbieten - sonst springt "Spaeter" ohne Satz
        // zwischen zwei offenen Einwuerfen endlos hin und her.
        this.einwurfService.zurueckstellen(einwurf.id);
        // In der Serie beim Ausformulieren bleibt "Naechster Einwurf" dort.
        if (this.inAusformulierReihe) {
          this.uebergabe.zumNaechstenAusformulieren(einwurf.id);
          return;
        }
        // Mit Satz ist der Einwurf jetzt destilliert: Das sagt der naechste (V2).
        this.destillierMoment.merken(this.zuletztGespeichert);
        // Ist keiner mehr offen, geht es in den Tab, in dem der Einwurf jetzt liegt.
        this.uebergabe.zumNaechsten(einwurf.id, this.tabDesEinwurfs);
      },
      error: (error) => this.speicherfehler(error),
    });
  }

  verwerfen(): void {
    const einwurf = this.einwurf;
    if (!einwurf || !this.darfVerwerfen) {
      return;
    }
    this.arbeitet = true;
    this.fehler = null;
    this.einwurfService.updateStatus(einwurf.id, 'discarded').subscribe({
      next: () => {
        // Verworfenes bleibt in seinem Tab, aber hinter einem Chip, der normalerweise
        // aus ist - fuer diese Sitzung wird er eingeschaltet, sonst ist der
        // Einwurf nach dem Verwerfen scheinbar spurlos weg.
        verworfenEinblenden();
        // In der Serie beim Ausformulieren bleibt es dort, wie bei "Naechster Einwurf".
        if (this.inAusformulierReihe) {
          this.uebergabe.zumNaechstenAusformulieren(einwurf.id);
          return;
        }
        this.uebergabe.zumNaechsten(einwurf.id, this.tabDesEinwurfs);
      },
      error: (error) => {
        this.logger.error('Verwerfen fehlgeschlagen', error);
        this.arbeitet = false;
        this.fehler = verwerfenFehlertext(error?.status);
      },
    });
  }

  formularOeffnen(ersetzen = false): void {
    if (!this.einwurf) {
      return;
    }
    const satzId = this.gewaehlterSatz?.id;
    this.router.navigate([FORMULAR_PFAD[this.typ]], {
      queryParams: {
        [EINWURF_PARAM]: this.einwurf.id,
        ...(satzId ? { [SATZ_PARAM]: satzId } : {}),
        // An den Reitern steht dann „Nächstes Fundstück“, das sonst in der Typwahl steht
        ...(this.reiterAn() && this.inAusformulierReihe ? { [REIHE_PARAM]: 'ausformulieren' } : {}),
      },
      ...(ersetzen ? { replaceUrl: true } : {}),
    });
  }

  /**
   * "Mit diesem Satz ausformulieren" an einem fremden Satz: weiter zur Typwahl wie mit dem
   * eigenen, der fremde Satz wird Vorlage fuer den Titel (Entscheidung 28.11.2026). Ein
   * eigener Satz im Feld wird vorher gespeichert, er geht nicht verloren.
   */
  mitSatzAusformulieren(satz: Satz): void {
    if (this.arbeitet) {
      return;
    }
    this.arbeitet = true;
    this.fehler = null;
    // Ein zu langer eigener Satz scheitert hier mit der Meldung "zu lang" (speicherfehler).
    this.speichernWennGeaendert().subscribe({
      next: () => {
        this.arbeitet = false;
        this.gewaehlterSatz = satz;
        this.nachDemSatz();
      },
      error: (error) => this.speicherfehler(error),
    });
  }

  zurueckZumSatz(): void {
    this.gewaehlterSatz = null;
    this.schrittSetzen('satz');
  }

  /**
   * Was vor dem Pfeil im Kopf passieren muss: den Satz speichern.
   *
   * Wie bei "Spaeter" wird das Speichern abgewartet - der Fangkorb laedt seine
   * Liste sofort, und den gecachten Stand verwirft erst die Antwort darauf.
   * Scheitert es, bleibt die Ansicht stehen und zeigt den Fehler; der Dienst
   * navigiert dann nicht.
   */
  private readonly satzSichernVorZurueck = async (): Promise<void> => {
    // Ohne Einwilligung gaebe es nur ein 403, und Pfeil oder Haus warteten darauf: sofort
    // weiter, den Satz in den Entwurf im Arbeitsspeicher, damit er nach einer
    // Einwilligung wieder dasteht (Review zu #670).
    if (this.einwilligungZustand.wert === 'fehlt') {
      const satz = this.satz.value.trim();
      if (satz && !this.zeigtVorschlag) entwurfSichern(this.router.url, this.satz.value, this.einwilligungZustand.kennung);
      return;
    }
    this.arbeitet = true;
    this.fehler = null;
    try {
      await firstValueFrom(this.speichernWennGeaendert());
      this.arbeitet = false;
    } catch (error) {
      this.speicherfehler(error as Error);
      throw error;
    }
  };

  ngOnDestroy(): void {
    this.momentAusblenden();
    this.navigation.unregisterBeforeBack(this.satzSichernVorZurueck);
    // Wer innerhalb der App wegnavigiert, verliert den Satz nicht.
    this.satzSpeichern();
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** Ob der eigene, gespeicherte Satz für die Startseite freigegeben ist. */
  get startseiteFreigegeben(): boolean {
    return this.startseiteSatz !== null && this.startseiteSatz === this.zuletztGespeichert;
  }

  /** Was über „Von der Startseite nehmen“ steht: bei offener Meldung „Gemeldet, wird geprüft.“ */
  get startseiteFreigegebenText(): string {
    return this.startseiteGemeldet ? STARTSEITE_GEMELDET : STARTSEITE_FREIGEGEBEN;
  }

  /** Beschriftung des Sperrgrunds für die Autorin. */
  get startseiteGesperrtGrund(): string {
    return this.startseiteGesperrt ? sperrgrundLabel(this.startseiteGesperrt) : '';
  }

  /**
   * Übernimmt der Satz den Hinweis des Einwurfs (auch den gespeicherten, unveränderten
   * Vorschlag), gibt es keinen Knopf: Die Einwilligung der Autorin deckt den Hinweis nicht
   * (Jura 08.12.2026, MUSS). Der Server prüft dasselbe.
   */
  get satzAusDemHinweis(): boolean {
    return uebernimmtHinweis(this.satz.value, this.einwurf?.content);
  }

  /**
   * Ob die Freigabe-Stelle unter dem eigenen Satz steht: Schalter an, eigener Satz im Feld
   * (kein Vorschlag), mit Einwilligung. Fremde Sätze bekommen keinen Knopf.
   */
  get startseiteMoeglich(): boolean {
    return (
      this.satzFeedAn() &&
      !!this.satz.value.trim() &&
      !this.zeigtVorschlag &&
      this.einwilligungZustand.wert !== 'fehlt'
    );
  }

  /**
   * „Ja, ohne Namen auf die Startseite“: erst speichern, dann genau diesen Text freigeben.
   * Hat sich der gespeicherte Satz inzwischen geändert (zweiter Tab) oder hat die Moderation
   * ihn gesperrt, antwortet der Server mit 409 und einem Satz dazu.
   */
  startseiteFreigeben(): void {
    const einwurf = this.einwurf;
    if (!einwurf || this.startseiteArbeitet) {
      return;
    }
    this.startseiteArbeitet = true;
    this.startseiteFehler = '';
    this.speichernWennGeaendert()
      .pipe(
        switchMap(() => {
          const satz = this.zuletztGespeichert;
          return this.einwurfService.startseiteFreigeben(einwurf.id, satz).pipe(map(() => satz));
        }),
      )
      .subscribe({
        next: (satz) => {
          this.startseiteSatz = satz;
          this.startseiteArbeitet = false;
          this.fokusAuf('startseite-zuruecknehmen');
        },
        error: (error) => {
          this.logger.warn('Satz nicht freigegeben', error);
          const grund = error?.status === 409 ? error?.error?.detail : null;
          if (grund && typeof grund === 'object' && typeof grund.gesperrt === 'string') {
            // Inzwischen von der Moderation genommen: Grund und Rechtsbehelfe statt Knopf.
            // Die Statusregion entsteht dabei neu, daher Fokus darauf, damit sie angesagt wird.
            this.startseiteGesperrt = grund.gesperrt;
            this.fokusAuf('startseite-gesperrt');
          } else {
            this.startseiteFehler = typeof grund === 'string' && grund ? grund : STARTSEITE_FEHLER;
          }
          this.startseiteArbeitet = false;
        },
      });
  }

  /** „Von der Startseite nehmen“. */
  startseiteZuruecknehmen(): void {
    const einwurf = this.einwurf;
    if (!einwurf || this.startseiteArbeitet) {
      return;
    }
    this.startseiteArbeitet = true;
    this.startseiteFehler = '';
    this.einwurfService.startseiteZuruecknehmen(einwurf.id).subscribe({
      next: () => {
        this.startseiteSatz = null;
        this.startseiteArbeitet = false;
        this.fokusAuf('startseite-freigeben');
      },
      error: (error) => {
        this.logger.warn('Satz nicht heruntergenommen', error);
        this.startseiteFehler = STARTSEITE_FEHLER;
        this.startseiteArbeitet = false;
      },
    });
  }

  /** Nach dem Umschalten steht der andere Knopf an derselben Stelle: Fokus dorthin (WCAG 2.4.3). */
  private fokusAuf(testid: string): void {
    setTimeout(() =>
      this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="${testid}"]`)?.focus(),
    );
  }

  private laden(id: string | null): void {
    this.neuGeladen$.next();
    this.einwurf = null;
    this.startseiteSatz = null;
    this.startseiteFehler = '';
    this.startseiteGesperrt = null;
    this.startseiteGemeldet = false;
    this.schritt = 'satz';
    this.gewaehlterSatz = null;
    this.typ = 'commentary';
    this.themenOffen = false;
    this.arbeitet = false;
    this.leer = null;
    this.imAnderenAnzahl = null;
    this.fehler = null;
    this.laedt = true;
    this.satzVorschlag = null;
    this.momentAusblenden();

    if (!id) {
      this.naechstenOeffnen();
      return;
    }
    // Abholen sofort (Frist), zeigen erst mit dem geladenen Einwurf: Sonst liefen die
    // sechs Sekunden schon waehrend des Ladens ab.
    const moment = this.destillierMoment.abholen();

    const gewuenschterSchritt = this.route.snapshot?.queryParamMap?.get(SCHRITT_PARAM) ?? null;
    const gewaehlteSatzId = this.route.snapshot?.queryParamMap?.get(SATZ_PARAM) ?? null;

    this.einwurfService.einwurfLaden(id).subscribe({
      next: (einwurf) => {
        this.einwurf = einwurf;
        this.zuletztGespeichert = einwurf.own_draft ?? '';
        this.startseiteSatz = einwurf.own_startseite ? this.zuletztGespeichert : null;
        this.startseiteGesperrt = einwurf.own_startseite_gesperrt ?? null;
        this.startseiteGemeldet = !!einwurf.own_startseite_gemeldet;
        // Ohne eigenen Satz steht der Hinweis als Vorschlag im Feld (Vorbelegen).
        const vorschlag = this.zuletztGespeichert.trim() ? '' : satzVorschlagAusHinweis(einwurf.content, SATZ_LIMIT);
        this.satzVorschlag = vorschlag || null;
        this.satz.setValue(vorschlag || this.zuletztGespeichert, { emitEvent: false });
        // Aus dem Fangkorb kommt "Ausformulieren" direkt in die Typwahl - aber nur
        // mit eigenem Satz. Ohne ihn gibt es nichts auszuformulieren, dann steht
        // wie sonst das Satzfeld da.
        // Mit ?satz= ein fremder Satz (Neustart in der Typwahl); gibt es ihn nicht mehr,
        // gilt wie sonst der eigene.
        this.gewaehlterSatz =
          (gewaehlteSatzId && this.fremdeSaetze.find((satz) => satz.id === gewaehlteSatzId)) || null;
        // Aus Stapel und Liste kommt "Antwort schreiben" auch bei einem Fundstück, das nur einen
        // Satz von anderen hat, ohne ?satz=: Dann gilt der erste, wie ihn die Karte zeigt, statt
        // wieder nach einem Satz zu fragen. Mit ?satz=, den es nicht mehr gibt, bleibt es beim Satzfeld.
        if (gewuenschterSchritt === 'typwahl' && !gewaehlteSatzId && !this.zuletztGespeichert.trim()) {
          this.gewaehlterSatz = this.fremdeSaetze.find((satz) => satz.sentence.trim()) ?? null;
        }
        const zeigen = () => {
          this.laedt = false;
          this.momentEinblenden(moment);
        };
        if (gewuenschterSchritt !== 'typwahl' || !(this.gewaehlterSatz || this.zuletztGespeichert.trim())) {
          zeigen();
          return;
        }
        // Mit den Formular-Reitern gibt es die Typwahl nicht mehr: Fangkorb und alte Links landen
        // gleich im Formular. Ob der Schalter an ist, muss dafuer feststehen.
        this.funktionen
          .stand$(FORMULAR_REITER)
          .pipe(take(1), takeUntil(merge(this.destroy$, this.neuGeladen$)))
          .subscribe((an) => {
            if (an ?? this.reiterAn()) {
              this.insFormular(true);
              return;
            }
            this.schritt = 'typwahl';
            zeigen();
          });
      },
      error: (error) => {
        this.logger.error('Einwurf konnte nicht geladen werden', error);
        this.laedt = false;
        this.fehler =
          error?.status === 404
            ? 'Dieses Fundstück gibt es nicht.'
            : 'Das Fundstück konnte nicht geladen werden.';
      },
    });
  }

  /** Die Ansicht laeuft in der Serie beim Ausformulieren (``?reihe=ausformulieren``). */
  get inAusformulierReihe(): boolean {
    return this.route.snapshot?.queryParamMap?.get(REIHE_PARAM) === 'ausformulieren';
  }

  /**
   * Serie beim Ausformulieren (Entscheidung 13.11.2026): der naechste Einwurf aus dem Tab
   * "Ausformulieren", gleich in der Typwahl; ist keiner mehr da, "Hier wartet gerade nichts" mit dem
   * Verweis auf das Destillieren.
   */
  private naechstenZumAusformulierenOeffnen(nach: string | null): void {
    if (!nach) {
      this.einwurfService.rundeBeginnen();
    }
    this.einwurfService.naechsterZumAusformulieren(nach).subscribe({
      next: (naechster) => {
        if (naechster) {
          this.router.navigate(['/destillieren', naechster.id], {
            queryParams: { [SCHRITT_PARAM]: 'typwahl', [REIHE_PARAM]: 'ausformulieren' },
            replaceUrl: true,
          });
          return;
        }
        this.einwurfService.rundeBeginnen();
        this.leerGefischt('ausformulieren');
      },
      error: (error) => {
        this.logger.error('Fangkorb konnte nicht geladen werden', error);
        this.laedt = false;
        this.fehler = 'Die Fundstücke konnten nicht geladen werden.';
      },
    });
  }

  private naechstenOeffnen(): void {
    const nach = this.route.snapshot?.queryParamMap?.get('nach') ?? null;
    if (this.inAusformulierReihe) {
      this.naechstenZumAusformulierenOeffnen(nach);
      return;
    }
    const tab = tabAus(this.route.snapshot?.queryParamMap?.get(TAB_PARAM));
    // Ohne "nach" beginnt eine neue Runde: Zurueckgestelltes kommt wieder dran.
    if (!nach) {
      this.einwurfService.rundeBeginnen();
    }
    this.einwurfService.naechsterOffenerEinwurf(nach).subscribe({
      next: (naechster) => {
        if (naechster) {
          this.router.navigate(['/destillieren', naechster.id], { replaceUrl: true });
          return;
        }
        // Mit "nach" kommt man aus dem Ablauf und hat gerade etwas fertig
        // gemacht: zurueck in den Fangkorb, in den Tab mit dem Ergebnis - welcher
        // das ist, sagt die Handlung ueber "tab". Ohne "nach" hat jemand die
        // Ansicht direkt geoeffnet; dann bleibt es bei der Ansage, dass nichts
        // offen ist.
        //
        // replaceUrl wie im Zweig darueber: Sonst bliebe /destillieren?nach=... in
        // der History stehen, und das System-Zurueck liefe von hier aus wieder in
        // dieselbe Weiterleitung.
        if (nach) {
          // Kein naechster Einwurf: Der Destillier-Moment bleibt liegen, der Fangkorb
          // zeigt ihn (Zwei-Konten-Rundgang 28.11.2026, Fund 10).
          this.einwurfService.rundeBeginnen();
          tabMerken(tab ?? 'ausformulieren');
          this.router.navigate(['/fangkorb'], { replaceUrl: true });
          return;
        }
        this.leerGefischt('destillieren');
      },
      error: (error) => {
        this.destillierMoment.verwerfen();
        this.logger.error('Fangkorb konnte nicht geladen werden', error);
        this.laedt = false;
        this.fehler = 'Die Fundstücke konnten nicht geladen werden.';
      },
    });
  }

  private momentEinblenden(satz: string | null): void {
    if (!satz) {
      return;
    }
    this.momentSatz = satz;
    this.momentTimer = setTimeout(() => this.momentAusblenden(), DESTILLIER_MOMENT_MS);
  }

  private momentAusblenden(): void {
    if (this.momentTimer !== null) {
      clearTimeout(this.momentTimer);
      this.momentTimer = null;
    }
    this.momentSatz = null;
  }

  /** Der Tab, auf den der leere Zustand zeigt. */
  get anderer(): FangkorbTab {
    return andererTab(this.leer ?? 'destillieren');
  }

  /** Der Name des anderen Tabs fuer den Knopf ("Zum Ausformulieren", "Zum Destillieren"). */
  get andererName(): string {
    return tabName(this.anderer);
  }

  /** Der Satz zum anderen Tab im leeren Zustand; ohne Zahl (noch nicht geladen) keiner. */
  get wartetImAnderen(): string {
    const anzahl = this.imAnderenAnzahl;
    if (anzahl === null) {
      return '';
    }
    return anzahl > 0 ? wartenImTab(this.anderer, anzahl) : `Bei „${this.andererName}“ wartet auch nichts.`;
  }

  /** Aus dem leeren Zustand in den anderen Tab des Fangkorbs. */
  zumAnderen(): void {
    tabMerken(this.anderer);
    this.router.navigate(['/fangkorb']);
  }

  private leerGefischt(tab: FangkorbTab): void {
    this.laedt = false;
    this.leer = tab;
    // Kam ein Satz mit, steht der Destillier-Moment ueber "Hier wartet gerade nichts" (Fund 10)
    this.momentEinblenden(this.destillierMoment.abholen());
    this.anderenZaehlen();
  }

  /**
   * Zaehlt fuer den leeren Zustand, was im anderen Tab wartet: wie der Tab im Fangkorb
   * (eine Seite zu 100 wie naechsterOffenerEinwurf), ohne Chips, Verworfenes nicht.
   * Scheitert das, bleibt es beim Satz ohne Zahl.
   */
  private anderenZaehlen(): void {
    const anderer = this.anderer;
    this.einwurfService.fangkorbLaden(1, 100).subscribe({
      next: (daten) => {
        this.imAnderenAnzahl = daten.results.filter((einwurf) => passtZumTab(einwurf, anderer, false)).length;
      },
      error: (error) => this.logger.warn('Fangkorb konnte nicht gezaehlt werden', error),
    });
  }

  /**
   * Der Fangkorb-Tab, in dem dieser Einwurf liegt: mit einem gespeicherten Satz
   * (eigenem oder fremdem) unter "Ausformulieren", ohne unter "Destillieren".
   */
  private get tabDesEinwurfs(): FangkorbTab {
    const mitSatz = !!this.zuletztGespeichert.trim() || this.fremdeSaetze.length > 0;
    return mitSatz ? 'ausformulieren' : 'destillieren';
  }

  /** Speichert nur, wenn sich der Satz seit dem letzten Speichern geaendert hat. */
  private speichernWennGeaendert(auchVorschlag = false): Observable<void> {
    // Der unveraenderte Vorschlag ist noch kein Satz: nichts zu speichern, ausser die Person
    // nimmt ihn ausdruecklich („Ausformulieren“).
    if (this.zeigtVorschlag && !auchVorschlag) {
      return of(undefined);
    }
    const satz = this.satz.value.trim();
    // Zu lang heisst: nicht speicherbar. Frueher lief das still als "nichts zu
    // tun" durch - dann verliess der Pfeil die Ansicht und der Satz war weg.
    if (satz.length > SATZ_LIMIT) {
      return throwError(() => new Error(`Satz ueber ${SATZ_LIMIT} Zeichen`));
    }
    if (!this.einwurf || satz === this.zuletztGespeichert) {
      return of(undefined);
    }
    return this.einwurfService.satzSpeichern(this.einwurf.id, satz).pipe(
      tap(() => (this.zuletztGespeichert = satz)),
      map(() => undefined),
    );
  }

  /**
   * Speichern im Hintergrund (Tipppause, Verlassen des Felds, Wegnavigieren). Ohne
   * Einwilligung nicht: Es gaebe nur ein 403, und der Satz steht ja noch im Feld; der
   * Hinweiskasten sagt, was zu tun ist (Review zu #670).
   */
  private satzSpeichern(): void {
    if (this.einwilligungZustand.wert === 'fehlt') {
      return;
    }
    this.speichernWennGeaendert().subscribe({
      error: (error) => this.logger.warn('Satz konnte nicht gespeichert werden', error),
    });
  }

  private satzSichern(): void {
    const satz = this.satz.value.trim();
    if (this.zeigtVorschlag || this.einwilligungZustand.wert === 'fehlt' || !this.einwurf || satz === this.zuletztGespeichert || satz.length > SATZ_LIMIT) {
      return;
    }
    this.einwurfService.satzSpeichernKeepalive(this.einwurf.id, satz);
    this.zuletztGespeichert = satz;
  }

  private speicherfehler(error: Error): void {
    this.logger.error('Satz konnte nicht gespeichert werden', error);
    this.arbeitet = false;
    // Ohne Einwilligung sagt der Hinweiskasten oben, was zu tun ist (B4).
    if (einwilligungFehlt(error)) {
      this.fehler = null;
      this.einwilligungZustand.hinweisZeigen();
      return;
    }
    // Ein zu langer Satz ist kein Netzfehler - "versuche es erneut" waere hier
    // der falsche Rat, kuerzen hilft.
    this.fehler =
      this.satz.value.trim().length > SATZ_LIMIT
        ? `Der Satz ist zu lang: höchstens ${SATZ_LIMIT} Zeichen.`
        : 'Der Satz konnte nicht gespeichert werden. Bitte versuche es erneut.';
  }
}
