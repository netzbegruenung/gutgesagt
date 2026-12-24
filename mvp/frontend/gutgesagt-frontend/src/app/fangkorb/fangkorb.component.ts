import {
  Component,
  OnInit,
  DoCheck,
  OnDestroy,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  ElementRef,
  inject,
} from '@angular/core';
import { RichtungService } from '../wegweiser/richtung.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { nutzerMeldung } from '../shared/buehne/nutzer-meldung';
import { BuehneService } from '../shared/buehne/buehne.service';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Subject, Subscription, forkJoin } from 'rxjs';
import { map, takeUntil, timeout } from 'rxjs/operators';

import { EinwurfAktionenService } from './einwurf-aktionen.service';
import { FangkorbStapelComponent } from './fangkorb-stapel.component';
import { ThemenFilterComponent } from '../shared/themen/themen-filter.component';
import { Thema } from '../services/dtos/themenDtos';
import { themenDerFunde } from './themen-der-funde';
import { FANGKORB_STAPEL_SCHALTER, STAPEL_TEXTE } from './fangkorb-stapel';
import { FunktionenService } from '../services/funktionen.service';
import { DESTILLIER_MOMENT_MS, DestillierMomentService } from '../destillieren/destillier-moment.service';
import { DestillierMomentComponent } from '../destillieren/destillier-moment.component';

import { Einwurf, EinwurfService } from '../services/einwurf.service';
import { LoggingService } from '../services/logging.service';
import { FUND_ZUERST } from '../services/navigation.service';
import { Plattform, PLATTFORMEN } from '../shared/plattform';
import { FANGKORB_BESCHREIBUNG, KETTEN_ICONS } from '../shared/fangkorb-texte';
import { BeitragskarteComponent } from '../beitragskarte/beitragskarte.component';
import { KartenDaten, EinwurfAktion, ausEinwurf } from '../beitragskarte/karten-daten';
import { HilfeUmschalterComponent } from '../shared/components/hilfe-umschalter/hilfe-umschalter.component';
import { ImRundgangComponent } from '../rundgang/im-rundgang.component';
import { LADE_TIMEOUT_MS, LadeWiederholung } from '../shared/lade-wiederholung';
import {
  FangkorbFilter,
  FangkorbTab,
  TABS,
  LEER_ANSTOSS,
  LEER_ANSTOSS_KNOPF,
  LEER_GEFISCHT,
  andererTab,
  tabAus,
  FANGKORB_ANSICHT_ALLE, FANGKORB_ANSICHT_PARAM, FANGKORB_TAB_PARAM,
  filterLaden,
  filterSpeichern,
  passtZumFilter,
  passtZumTab,
  wartenImTab,
  standardFilter,
} from './fangkorb-filter';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/**
 * So viele Einwuerfe laedt der Fangkorb auf einmal - mehr gibt der Endpunkt je
 * Seite nicht her. Gefiltert, sortiert und gezaehlt wird im Browser; liegen mehr
 * im Fangkorb, sagt die Liste das dazu.
 */
export const LADE_GROESSE = 100;

/**
 * Ab dieser Breite steht der Fangkorb in zwei Spalten: links die Seitenleiste mit
 * Einwerfen, Arbeitslisten (senkrecht) und Filtern, rechts die Karten im
 * Raster. Darunter bleibt alles wie am Handy. Eine Quelle fuer Layout und
 * Tastatur: Das CSS haengt an der Klasse, die dieser Wert setzt.
 */
export const SEITENLEISTE_MEDIEN = '(min-width: 1024px)';

/**
 * Der Fangkorb: zwei Tabs, die Arbeitslisten, benannt nach der naechsten Arbeit,
 * in jedem die Einwuerfe, an denen dort etwas zu tun ist.
 *
 * Destillieren = offen (noch kein Satz), Ausformulieren = destilliert (Saetze ohne
 * Beitrag). Ausformuliertes (mit mindestens einem Beitrag verknuepft) hat keine
 * Arbeit mehr und steht nicht hier, sondern unter "Meine Einwuerfe". Verworfenes
 * liegt hinter einem Chip im Tab seiner naechsten Arbeit. Welcher Tab gilt,
 * entscheidet ``passtZumTab``; die Chips (Plattform, "nur meine", "verworfen")
 * wirken quer dazu und gelten auch fuer die Zaehler.
 *
 * Bewusst alle Einwuerfe und nicht nur die eigenen - der Vorrat ist gemeinsam.
 * Sortiert wird hier neueste zuerst, nicht in der Reihenfolge des Servers
 * (eigene zuerst): im Fangkorb zaehlt das Alter, nicht die Person.
 */
/** Merkt im Verlaufseintrag, dass die Liste per „Alle ansehen“ aufging (dann ist „‹ Eins nach dem anderen“ wie Zurück). */
const AUS_ALLE_ANSEHEN = 'ausAlleAnsehen';

@Component({
  selector: 'app-fangkorb',
  standalone: true,
  imports: [ZeichenComponent, CommonModule, MatProgressSpinnerModule, MatButtonModule, MatIconModule, BeitragskarteComponent, HilfeUmschalterComponent, ImRundgangComponent, DestillierMomentComponent, FangkorbStapelComponent, ThemenFilterComponent],
  templateUrl: './fangkorb.component.html',
  styleUrls: ['./fangkorb.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FangkorbComponent implements OnInit, DoCheck, OnDestroy {
  readonly plattformen = PLATTFORMEN;
  readonly tabs = TABS;
  /** Dieselben Symbole wie auf den Karten-Knoepfen und Stufen (KETTEN_ICONS). */
  readonly tabEmoji: Record<FangkorbTab, string> = {
    destillieren: KETTEN_ICONS.destillieren,
    ausformulieren: KETTEN_ICONS.verfassen,
  };
  readonly einwerfenEmoji = KETTEN_ICONS.einwerfen;
  readonly fangkorbBeschreibung = FANGKORB_BESCHREIBUNG;
  readonly stapelTexte = STAPEL_TEXTE;

  /**
   * Schalter `fangkorb_stapel` (Startseiten-Check 13.12.2026): Der Fangkorb zeigt einen Stapel,
   * eine Karte nach der anderen, statt der Liste. „Alle ansehen“ öffnet die Liste mit
   * Arbeitslisten und Filtern; dort stehen Tabs und Chips hinter „Filter“.
   */
  private readonly funktionen = inject(FunktionenService);
  private readonly location = inject(Location);
  private readonly snackBar = inject(MatSnackBar);
  private readonly buehne = inject(BuehneService);
  readonly stapelAn = this.funktionen.an(FANGKORB_STAPEL_SCHALTER);
  /**
   * Ob der Stand des Schalters bekannt ist. Bis dahin zeigt die Seite nur den Ladekreis,
   * sonst stuende kurz die ganze Liste da und spraenge dann zum Stapel (Review).
   */
  schalterBekannt = false;
  /** Mit Stapel: Die Liste ist offen („Alle ansehen“); gesetzt nur aus der Adresse (``?ansicht=alle``). */
  listeOffen = false;
  /** Mit Stapel, in der Liste: Tabs und Chips sind aufgeklappt. */
  filterOffen = false;

  /** Die Langfassung hinter dem Hilfe-Icon; zu, bis jemand danach fragt. */
  erklaerungOffen = false;
  einwuerfe: Einwurf[] = [];
  /** Was die Chips uebrig lassen, neueste zuerst - die Grundlage der Zaehler. */
  gefiltert: Einwurf[] = [];
  sichtbar: Einwurf[] = [];
  /** Die sichtbaren Einwuerfe als Karten, einmal je Filterlauf berechnet. */
  karten: KartenDaten[] = [];
  zaehler: Record<FangkorbTab, number> = { destillieren: 0, ausformulieren: 0 };
  gesamt = 0;
  filter: FangkorbFilter = filterLaden();
  isLoading = true;
  ladefehler = false;
  /** So viele Seiten à LADE_GROESSE sind geladen („Mehr laden“ holt die nächste). */
  private seiten = 1;
  mehrLaedt = false;
  mehrFehler = false;
  /** Nach einem Ladefehler: ein neuer Versuch laeuft gerade. */
  erneutLaedt = false;
  /** Nach einem Ladefehler: Die Seite versucht es von selbst weiter (lohntWiederholung). */
  versuchtWeiter = false;
  /**
   * Was die Live-Region ansagt: nur der erste Fehler und die Rueckkehr, nicht jeder
   * Versuch dazwischen. Die Region steht immer im DOM, damit Screenreader sie kennen.
   */
  ansage = '';
  /** Breit genug fuer die Seitenleiste (SEITENLEISTE_MEDIEN). */
  seitenleiste = false;
  /**
   * Der Destillier-Moment nach dem letzten Satz (Zwei-Konten-Rundgang 28.11.2026, Fund 10):
   * Gab es keinen naechsten Einwurf, steht die Statuszeile hier ueber der Liste, wie sonst
   * ueber dem naechsten Einwurf. null ohne Moment.
   */
  momentSatz: string | null = null;
  /** Abgeholt beim Oeffnen, gezeigt erst mit der geladenen Liste. */
  private momentWartet: string | null = null;
  private momentTimer: ReturnType<typeof setTimeout> | null = null;

  private destroy$ = new Subject<void>();
  /** Nach einem Ladefehler: der naechste Versuch, selbst geplant. */
  private wiederholung = new LadeWiederholung(this.destroy$);
  /** Die laufende Ladeanfrage; ein neues laden() beendet sie. */
  private ladeAbo: Subscription | null = null;

  constructor(
    private einwurfService: EinwurfService,
    private router: Router,
    private logger: LoggingService,
    private cdr: ChangeDetectorRef,
    private einwurfAktionen: EinwurfAktionenService,
    private breakpoints: BreakpointObserver,
    private host: ElementRef<HTMLElement>,
    private route: ActivatedRoute,
    private destillierMoment: DestillierMomentService,
  ) {}

  ngOnInit(): void {
    // Sofort abholen (Frist), zeigen erst mit der Liste: sonst liefen die Sekunden beim Laden ab
    this.momentWartet = this.destillierMoment.abholen();
    // Ohne Tabs gilt die Liste „braucht einen Satz“, auch wenn die Sitzung früher die andere hielt
    this.filter = { ...this.filter, tab: 'destillieren' };
    this.fundVomAblegen();
    this.tabAusDerAdresse();
    this.ansichtAusDerAdresse();
    this.funktionen
      .stand$(FANGKORB_STAPEL_SCHALTER)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.schalterBekannt = true;
        this.cdr.markForCheck();
      });
    this.breakpoints
      .observe(SEITENLEISTE_MEDIEN)
      .pipe(takeUntil(this.destroy$))
      .subscribe((stand) => {
        this.seitenleiste = stand.matches;
        this.cdr.markForCheck();
      });
    this.laden();
  }

  /**
   * Laedt den Fangkorb. Nach einem Fehler bleibt die Meldung stehen, waehrend der
   * naechste Versuch laeuft; der Spinner kommt nur, solange noch nichts gescheitert ist.
   */
  laden(still = false): void {
    // Nur die neueste Anfrage zaehlt: Eine aeltere (z. B. vor dem Blaettern) darf
    // weder die Liste ueberschreiben noch einen Versuch planen.
    this.ladeAbo?.unsubscribe();
    this.wiederholung.abbrechen();
    if (this.ladefehler) {
      this.erneutLaedt = true;
    } else if (!still) {
      this.isLoading = true;
    }
    this.cdr.markForCheck();
    // Wer „Mehr laden“ gedrückt hat, behält die Seiten auch nach einem Neuladen
    const quelle$ =
      this.seiten === 1
        ? this.einwurfService.fangkorbLaden(1, LADE_GROESSE)
        : forkJoin(Array.from({ length: this.seiten }, (_, i) => this.einwurfService.fangkorbLaden(i + 1, LADE_GROESSE))).pipe(
            map((antworten) => ({
              ...antworten[0],
              // Zwischen den Abrufen kann ein neuer Einwurf die Seiten verschieben: Doppelte fallen weg
              results: antworten
                .flatMap((antwort) => antwort.results)
                .filter((einwurf, i, alle) => alle.findIndex((anderer) => anderer.id === einwurf.id) === i),
            })),
          );
    this.ladeAbo = quelle$
      .pipe(timeout({ first: LADE_TIMEOUT_MS }), takeUntil(this.destroy$))
      .subscribe({
        next: (daten) => {
          const nachFehler = this.ladefehler;
          const fokusAmKnopf = this.fokusAmErneutKnopf();
          this.einwuerfe = daten.results;
          this.gesamt = daten.total_records_count;
          this.isLoading = false;
          this.ladefehler = false;
          this.erneutLaedt = false;
          this.wiederholung.erfolg();
          if (nachFehler) {
            this.ansage = 'Fundstücke wieder geladen.';
          }
          this.filtern();
          this.momentEinblenden();
          if (fokusAmKnopf) {
            this.fokusInDieListe();
          }
        },
        error: (error) => {
          if (still && !this.ladefehler) {
            // Stilles Neuladen nach einer Handlung im Stapel: Die Handlung hat geklappt, die
            // Liste bleibt, wie sie war; sonst verschwaende der Stapel samt seiner Runde (Review)
            this.logger.warn('Fangkorb konnte nach einer Handlung nicht neu geladen werden', error);
            return;
          }
          this.logger.error('Fangkorb konnte nicht geladen werden', error);
          // Kein Destillier-Moment, der Minuten spaeter mit einem Wiederholversuch auftaucht
          this.momentWartet = null;
          if (!this.ladefehler) {
            this.ansage = 'Die Fundstücke konnten gerade nicht geladen werden.';
          }
          this.isLoading = false;
          this.ladefehler = true;
          this.erneutLaedt = false;
          this.versuchtWeiter = this.wiederholung.fehlgeschlagen(error, () => this.laden());
          this.cdr.markForCheck();
        },
      });
  }

  /** „Mehr laden“: die nächste Seite älterer Fundstücke dazu; bei einem Fehler bleibt die Liste, wie sie ist. */
  mehrLaden(): void {
    if (this.mehrLaedt) {
      return;
    }
    this.mehrLaedt = true;
    this.mehrFehler = false;
    this.einwurfService
      .fangkorbLaden(this.seiten + 1, LADE_GROESSE)
      .pipe(timeout({ first: LADE_TIMEOUT_MS }), takeUntil(this.destroy$))
      .subscribe({
        next: (daten) => {
          const bekannt = new Set(this.einwuerfe.map((einwurf) => einwurf.id));
          this.einwuerfe = [...this.einwuerfe, ...daten.results.filter((einwurf) => !bekannt.has(einwurf.id))];
          this.gesamt = daten.total_records_count;
          this.seiten += 1;
          this.mehrLaedt = false;
          this.filtern();
        },
        error: (error) => {
          this.logger.warn('Weitere Fundstücke konnten nicht geladen werden', error);
          this.mehrLaedt = false;
          this.mehrFehler = true;
          this.cdr.markForCheck();
        },
      });
  }

  /**
   * "Erneut versuchen": sofort, statt auf den geplanten Versuch zu warten. Waehrend
   * ein Versuch laeuft, ist der Knopf nur aria-disabled (er behaelt den Fokus) und
   * tut nichts.
   */
  erneutVersuchen(): void {
    if (this.erneutLaedt) {
      return;
    }
    this.laden();
  }

  /**
   * Gerade abgelegt und weiter zu Mitschreiben (Maintainer 22.12.2026): genau dieser Fund liegt oben.
   * Ein Filter aus der Sitzung darf ihn nicht verstecken, deshalb gehen Themen und Plattformen auf „alle“.
   */
  private fundVomAblegen(): void {
    const fund = (this.location.getState() as Record<string, unknown> | null)?.[FUND_ZUERST];
    if (typeof fund !== 'string') {
      return;
    }
    this.stapelZuerst = fund;
    this.filterSetzen({ ...this.filter, themen: [], plattformen: standardFilter().plattformen });
  }

  /** Aus der Liste „Was tun?“ an einem Braunbrocken oder frisch abgelegt: diese Karte zuerst im Stapel. */
  stapelZuerst: string | null = null;

  /** Zur Wahl im Themenfilter: die Themen der geladenen Funde. */
  get filterThemen(): Thema[] {
    return themenDerFunde(this.einwuerfe, this.filter.themen ?? []);
  }

  /** Themenfilter (Fundstück-Feature): nur Funde mit einem dieser Themen. */
  themenSetzen(themen: string[]): void {
    this.filterSetzen({ ...this.filter, themen });
  }

  /** Der Stapel steht (Schalter an, Liste zu). */
  get stapelZeigen(): boolean {
    return this.stapelAn() && !this.listeOffen;
  }

  /**
   * „Alle ansehen“: ein neuer Eintrag im Verlauf (``?ansicht=alle``), damit „Zurück“ zur
   * Karte führt. Die Ansicht folgt der Adresse (ansichtAusDerAdresse), auch beim Zurück.
   */
  listeOeffnen(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [FANGKORB_ANSICHT_PARAM]: FANGKORB_ANSICHT_ALLE },
      queryParamsHandling: 'merge',
      // Im Verlaufseintrag, nicht im Feld: übersteht einen Abstecher in einen Einwurf und zurück
      state: { [AUS_ALLE_ANSEHEN]: true },
    });
  }

  /**
   * „‹ Eins nach dem anderen“: Kam die Person über „Alle ansehen“ hierher, ist das wie
   * „Zurück“ (kein zweiter Eintrag im Verlauf); sonst, etwa nach einem Link mit
   * ``?ansicht=alle``, ersetzt der Stapel die Liste in der Adresse.
   */
  zumStapel(): void {
    if ((this.location.getState() as Record<string, unknown> | null)?.[AUS_ALLE_ANSEHEN]) {
      this.location.back();
      return;
    }
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [FANGKORB_ANSICHT_PARAM]: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /**
   * Liste oder Stapel aus der Adresse, beim Öffnen und bei jedem Wechsel (auch „Zurück“ im
   * Browser). Wechselt die Ansicht, verschwindet der geklickte Knopf: Der Fokus geht an den
   * Anfang der Liste bzw. auf die Karte (WCAG 2.4.3); beim ersten Laden nicht.
   */
  private ansichtAusDerAdresse(): void {
    let erstes = true;
    this.route.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe((parameter) => {
      // Beim Öffnen mit ``?tab=`` hat tabAusDerAdresse die Liste schon geöffnet (die Adresse folgt gleich)
      const offen = parameter.get(FANGKORB_ANSICHT_PARAM) === FANGKORB_ANSICHT_ALLE || (erstes && this.listeOffen);
      const gewechselt = offen !== this.listeOffen;
      this.listeOffen = offen;
      if (!offen) {
        this.filterOffen = false;
      }
      if (!erstes && gewechselt) {
        this.fokusAuf(offen ? '.zum-stapel' : '.stapel-fokus, .fund-fokus');
      } else {
        this.cdr.markForCheck();
      }
      erstes = false;
    });
  }

  private fokusAuf(auswahl: string): void {
    this.cdr.detectChanges();
    this.host.nativeElement.querySelector<HTMLElement>(auswahl)?.focus();
  }

  filterUmschalten(): void {
    this.filterOffen = !this.filterOffen;
  }

  /**
   * Der Stapel hat einen Einwurf geaendert: still neu laden, ohne Spinner. Sonst verschwaende
   * der Stapel beim Laden und vergaesse, was in dieser Runde schon erledigt ist.
   */
  stapelGeaendert(): void {
    this.laden(true);
  }

  // Tabs

  /**
   * Ein Tab in der Adresse (``?tab=``, von den Schritten der Beitragen-Seite) gilt und wird
   * gemerkt. Danach kommt er wieder heraus: Bliebe er stehen, oeffnete ein Neuladen nach
   * einem Tabwechsel wieder den aus der Adresse (wie ``MEINE_TAB_PARAM``, #508).
   */
  private tabAusDerAdresse(): void {
    const tab = tabAus(this.route.snapshot.queryParamMap.get(FANGKORB_TAB_PARAM));
    if (!tab) {
      return;
    }
    this.filterSetzen({ ...this.filter, tab });
    // Mit Stapel: Wer gezielt eine Arbeitsliste ansteuert (Kacheln der Beitragen-Seite), bekommt die Liste.
    // ansicht=alle steht auch ohne Stapel in der Adresse (der Schalter ist hier noch nicht bekannt); dort wirkt es nicht.
    this.listeOffen = true;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [FANGKORB_TAB_PARAM]: null, [FANGKORB_ANSICHT_PARAM]: FANGKORB_ANSICHT_ALLE },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  tabWaehlen(tab: FangkorbTab): void {
    this.momentAusblenden();
    this.filterSetzen({ ...this.filter, tab });
  }

  private momentEinblenden(): void {
    const satz = this.momentWartet;
    this.momentWartet = null;
    if (!satz) {
      return;
    }
    this.momentSatz = satz;
    this.momentTimer = setTimeout(() => {
      this.momentAusblenden();
      this.cdr.markForCheck();
    }, DESTILLIER_MOMENT_MS);
  }

  private momentAusblenden(): void {
    if (this.momentTimer !== null) {
      clearTimeout(this.momentTimer);
      this.momentTimer = null;
    }
    this.momentSatz = null;
  }

  /** Die Zeile im leeren Tab: erst gar nichts da, dann die Chips, dann der Tab. */
  get leerText(): string {
    if (this.gesamt === 0) {
      return 'Noch nichts da. Leg das erste Fundstück ab.';
    }
    if (!this.gefiltert.length) {
      return 'Keine Fundstücke für diese Filter.';
    }
    if (this.leerVerweis) {
      return LEER_GEFISCHT;
    }
    return this.leerAnstoss ? LEER_ANSTOSS : TABS.find((eintrag) => eintrag.wert === this.filter.tab)!.leer;
  }

  readonly leerAnstossKnopf = LEER_ANSTOSS_KNOPF;

  /**
   * Im leeren Tab ein Knopf zum Einwerfen: wenn der Fangkorb ganz leer ist oder auch im
   * anderen Tab nichts wartet; nicht, wenn nur die Chips alles ausblenden.
   */
  get leerAnstoss(): boolean {
    if (this.sichtbar.length) {
      return false;
    }
    if (this.gesamt === 0) {
      return true;
    }
    return this.gefiltert.length > 0 && !this.leerVerweis;
  }

  /**
   * Leer ist nur dieser Tab, im anderen wartet etwas (unter denselben Chips): Dann zeigt
   * ein Satz dorthin, etwa „Beim Ausformulieren warten 2 Einwürfe.“
   */
  get leerVerweis(): { tab: FangkorbTab; text: string } | null {
    if (this.sichtbar.length || !this.gefiltert.length) {
      return null;
    }
    const anderer = andererTab(this.filter.tab);
    const anzahl = this.zaehler[anderer];
    // Der Link sagt, wohin er fuehrt: „Bei „Antwort“ warten 2 Fundstücke – ansehen“.
    const text = `${wartenImTab(anderer, anzahl).replace(/\.$/, '')} – ansehen`;
    return anzahl > 0 ? { tab: anderer, text } : null;
  }

  // Filter

  plattformAktiv(plattform: Plattform): boolean {
    return this.filter.plattformen.includes(plattform);
  }

  /** Alle Plattformen eingeblendet heisst: kein Plattform-Filter. */
  get allePlattformenAktiv(): boolean {
    return PLATTFORMEN.every((eintrag) => this.plattformAktiv(eintrag.wert));
  }

  /**
   * Gefuellt ist ein Chip nur, wenn er wirklich filtert. Ohne Filter sehen alle
   * Chips aus wie "nur meine" im Ruhezustand.
   */
  plattformGewaehlt(plattform: Plattform): boolean {
    return !this.allePlattformenAktiv && this.plattformAktiv(plattform);
  }

  /**
   * Ohne Filter waehlt ein Tipp genau diese Plattform. Mit Filter schaltet er sie
   * dazu oder weg; wird die letzte abgewaehlt, gilt wieder kein Filter.
   */
  plattformUmschalten(plattform: Plattform): void {
    const alle = PLATTFORMEN.map((eintrag) => eintrag.wert);
    let plattformen: Plattform[];
    if (this.allePlattformenAktiv) {
      plattformen = [plattform];
    } else {
      const gewaehlt = this.plattformAktiv(plattform);
      plattformen = alle.filter((wert) => (wert === plattform ? !gewaehlt : this.plattformAktiv(wert)));
      if (!plattformen.length) {
        plattformen = alle;
      }
    }
    this.filterSetzen({ ...this.filter, plattformen });
  }

  nurMeineUmschalten(): void {
    this.filterSetzen({ ...this.filter, nurMeine: !this.filter.nurMeine });
  }

  verworfenUmschalten(): void {
    this.filterSetzen({ ...this.filter, verworfenSichtbar: !this.filter.verworfenSichtbar });
  }

  // Karten

  /**
   * Was der Griff auf einer Karte ausloest (``EinwurfAktionenService``). Nach dem
   * Verwerfen laedt die Liste neu: Der Einwurf verschwindet hinter dem Chip, und der
   * Zaehler oben muss das mitbekommen.
   */
  aktionAusfuehren(karte: KartenDaten, aktion: EinwurfAktion): void {
    if (aktion === 'wege') {
      // Braunbrocken: die fünf Wege stehen im Stapel; diese Karte zuerst
      this.stapelZuerst = karte.id;
      this.zumStapel();
      return;
    }
    if (aktion === 'artAendern') {
      const einwurf = this.einwuerfe.find((e) => e.id === karte.id);
      const art = einwurf?.art === 'braun' ? 'gold' : 'braun';
      this.einwurfService
        .artSetzen(karte.id, art)
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: () => this.laden(),
          error: (error) => {
            this.logger.warn('Art des Fundes nicht geändert', error);
            nutzerMeldung(this.buehne, this.snackBar, 'Das ging gerade nicht. Versuch es gleich noch einmal.', undefined, { duration: 5000 }, true);
          },
        });
      return;
    }
    this.einwurfAktionen
      .ausfuehren(karte, aktion)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.laden());
  }

  nachKarte(_index: number, karte: KartenDaten): string {
    return karte.id;
  }

  /** Mit ?von=fangkorb: Der Pfeil auf /einwerfen fuehrt dann hierher zurueck (app.routes.ts). */
  zumEinwerfen(): void {
    this.router.navigate(['/einwerfen'], { queryParams: { von: 'fangkorb' } });
  }

  /** Ob der Fokus auf dem eigenen Knopf "Erneut versuchen" steht, nicht auf einem fremden. */
  private fokusAmErneutKnopf(): boolean {
    const aktiv = document.activeElement;
    return !!aktiv && this.host.nativeElement.contains(aktiv) && aktiv.classList.contains('erneut-versuchen');
  }

  /** Der Knopf verschwindet mit dem Erfolg; der Fokus geht in den Bereich des Tabs. */
  private fokusInDieListe(): void {
    this.cdr.detectChanges();
    this.host.nativeElement.querySelector<HTMLElement>(`#fangkorb-bereich-${this.filter.tab}`)?.focus();
  }

  private readonly richtungKopf = inject(RichtungService);

  /** Zeigt die Seite ihren eigenen Ablegen-Knopf (Listenmodus), entfällt die Pille in der Schrittreihe. */
  ngDoCheck(): void {
    const da = this.schalterBekannt && !this.stapelZeigen;
    if (da !== this.richtungKopf.ablegenKnopfDa()) {
      queueMicrotask(() => this.richtungKopf.ablegenKnopfDa.set(da));
    }
  }

  ngOnDestroy(): void {
    this.richtungKopf.ablegenKnopfDa.set(false);
    this.momentAusblenden();
    this.ladeAbo?.unsubscribe();
    this.wiederholung.abbrechen();
    this.destroy$.next();
    this.destroy$.complete();
  }

  private filterSetzen(filter: FangkorbFilter): void {
    this.filter = filter;
    filterSpeichern(filter);
    this.filtern();
  }

  private filtern(): void {
    this.gefiltert = this.einwuerfe
      .filter((einwurf) => passtZumFilter(einwurf, this.filter))
      .sort((links, rechts) => this.alter(rechts) - this.alter(links));

    for (const tab of TABS) {
      this.zaehler[tab.wert] = this.gefiltert.filter((einwurf) =>
        passtZumTab(einwurf, tab.wert, this.filter.verworfenSichtbar),
      ).length;
    }

    this.sichtbar = this.gefiltert.filter((einwurf) =>
      passtZumTab(einwurf, this.filter.tab, this.filter.verworfenSichtbar),
    );
    this.karten = this.sichtbar.map(ausEinwurf);
    this.cdr.markForCheck();
  }

  /** Ein unlesbarer Zeitstempel sortiert nach hinten, statt die Liste zu wuerfeln. */
  private alter(einwurf: Einwurf): number {
    const millis = new Date(einwurf.created_at).getTime();
    return Number.isNaN(millis) ? 0 : millis;
  }
}
