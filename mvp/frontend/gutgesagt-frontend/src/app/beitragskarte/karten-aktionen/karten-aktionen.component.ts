import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  Injector,
  SimpleChanges,
  computed,
  inject,
  afterNextRender,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Clipboard } from '@angular/cdk/clipboard';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { nutzerMeldung } from '../../shared/buehne/nutzer-meldung';
import { BuehneService } from '../../shared/buehne/buehne.service';
import { BlockierenService } from '../../services/blockieren.service';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { Observable, Subject, Subscription, firstValueFrom } from 'rxjs';
import { debounceTime, filter, map, take } from 'rxjs/operators';

import { AuthService, UserInfo } from '../../auth/auth.service';
import { MerkenKnopfComponent } from '../../shared/merkliste/merken-knopf.component';
import { MerklisteService } from '../../services/merkliste.service';
import { LoggingService } from '../../services/logging.service';
import { GEPOSTET_NICHT_ANGEBOTEN, UsageTrackingService } from '../../services/usage-tracking.service';
import { VotingService } from '../../services/voting.service';
import { hinweisDialogOeffnen } from '../../shared/hinweis/hinweis-dialog.component';
import { ROUTES } from '../../shared/constants/app.constants';
import type { Fassung } from '../../shared/fassung';
import { kannVorlageSein, vorlageAdresse } from '../../beitragsformular/vorlage';
import { einwilligungFehlt } from '../../services/art9-einwilligung.service';
import { Art9EinwilligungZustand } from '../../services/art9-einwilligung-zustand';
import { toSignal } from '@angular/core/rxjs-interop';
import { beitragsLink } from '../../shared/beitrags-link';
import { TeilenErgebnis, TeilenService, hatGeteilt } from '../../shared/teilen.service';
import { FunktionenService } from '../../services/funktionen.service';
import { sharepicDialogOeffnen } from '../../shared/sharepic/sharepic-dialog.component';
import { KOPIERT_MIT_LUECKE, hatLuecke } from '../../shared/vorlagen-luecke';
import { platzhalterDialogOeffnen } from './platzhalter-dialog.component';
import { inZwischenablageKopieren } from './zwischenablage';
import { GEPOSTET_NICHT_GEZAEHLT, GEPOSTET_OHNE_KONTO_DANK, gepostetDank, gepostetTeamSatz } from './gepostet-texte';
import { MeilensteinHinweisService } from '../../meine-beitraege/meilenstein-hinweis.service';
import { ZuletztGenutztService } from '../../shared/zuletzt-genutzt.service';
import { WegmarkenGeraetService } from '../../shared/wegmarken-geraet/wegmarken-geraet.service';
import { UmfrageService } from '../../shared/umfrage/umfrage.service';
import { STIMM_DANK_MS, stimmDank } from './stimm-dank-texte';
import { EigeneStimmenService } from './eigene-stimmen.service';
import { DankeKnopfComponent, DankeZustand } from './danke-knopf.component';
import { DANKE_KNOPF } from '../../shared/wirkung-texte';
import { GepostetStand, KopiertErfolgComponent } from './kopiert-erfolg.component';
import { KopiertErfolgStelle } from './kopiert-erfolg-stelle';
import { KOPIERT_KURZ } from './kopiert-erfolg';
import { HINWEIS_TEXTE, hinweisBeschriftung } from '../../shared/hinweis/hinweis-texte';

/**
 * Die Aktionsleiste der vollen Beitragskarte: abstimmen, kopieren, teilen, melden, im
 * Menue der Weg zur eigenen Adresse des Beitrags (/beitrag/:id, #300) und,
 * angemeldet, als Vorlage nehmen (#356).
 * Hat der Beitrag eine Herkunft, steht die zweite Kopier-Variante (mit oder ohne
 * Herkunft) im Menue; welche der Knopf kopiert, entscheidet die Karte (#641).
 *
 * Abstimmen ist optimistisch mit Entprellung und Ruecknahme, dazu 401/403/429-Behandlung
 * (urspruenglich aus BaseResultItemComponent). Die Leiste sitzt in einer eigenen
 * Komponente, damit Einwurf- und Kopf-Karten, die keine Aktionsleiste haben,
 * keine Knoepfe und keine Dienste mitschleppen.
 *
 * In der Formular-Vorschau ist die Leiste sichtbar wie in der Suche, reagiert aber
 * nicht: kein Zeiger, kein Fokus, aria-disabled. Ausgegraut wird sie bewusst nicht,
 * die Vorschau soll zeigen, wie der Beitrag aussehen wird.
 */
type Stimme = 'like' | 'dislike' | null;

/** Eine zweite Art zu kopieren, als Eintrag im ⋮-Menue (#641). */
export interface KopierVariante {
  text: string;
  wort: string;
}

@Component({
  selector: 'app-karten-aktionen',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule, DankeKnopfComponent, KopiertErfolgComponent, MerkenKnopfComponent],
  templateUrl: './karten-aktionen.component.html',
  styleUrls: ['./karten-aktionen.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.ist-vorschau]': 'vorschau' },
})
export class KartenAktionenComponent implements OnInit, OnChanges, OnDestroy {
  @Input({ required: true }) inhaltId!: string;
  /** Registry-Schluessel, geht an den Melde-Dialog. */
  @Input() typ: string | null = null;
  @Input() kopierText = '';
  @Input() kopierBeschriftung = 'Kopieren';
  /** Am Handy statt kopierBeschriftung sichtbar (Bild: "Kopieren"); null = kein Kurzwort. */
  @Input() kopierKurz: string | null = null;
  /** Was der Knopf kopiert, als Tooltip (MatTooltip haengt ihn als Beschreibung an); leer = keiner. */
  @Input() kopierHinweis = '';
  /** Die andere Variante (mit oder ohne Herkunft) im Menue; null = es gibt nur eine. */
  @Input() zweiteKopie: KopierVariante | null = null;
  /**
   * Die eigene Stimme, wie die Liste sie mitgeliefert hat (user_vote); null = keine.
   * undefined = die Liste kennt sie nicht ("Frisch aus der Community", "Oft genutzt" …):
   * Dann fragt die Leiste angemeldet selbst nach (EigeneStimmenService, Befund 01.12.).
   */
  @Input() stimme?: 'like' | 'dislike' | null;
  @Input() vorschau = false;
  /** Aus beim eigenen Beitrag (Album-Sheet in Meine Beitraege); Kopieren und Melden bleiben. */
  @Input() abstimmenSichtbar = true;
  /** Die angezeigte Fassung eines Kommentars, gezaehlt wird je Fassung (#355); sonst null. */
  @Input() fassung: Fassung | null = null;
  /** Der Satz im Kasten nach dem Kopieren, etwa „Langer Text kopiert“. */
  @Input() kopiertSatz = KOPIERT_KURZ;
  /** „Melden“ im ⋮-Menü; für alle, auch ohne Konto (DSA Art. 16). */
  @Input() meldbar = false;
  readonly hinweisWort = HINWEIS_TEXTE.eintrag;
  readonly hinweisLabel = hinweisBeschriftung('beitrag');
  /** Der Satz zum letzten Kopieren: bleibt stehen, wenn danach die Fassung wechselt. */
  kopiertText = KOPIERT_KURZ;
  /** Der Menueeintrag "Beitrag öffnen"; aus auf der eigenen Adresse selbst. */
  @Input() ansichtVerlinkt = true;
  /** Ob die Karte geteilt werden kann (B7); sie gibt ansichtVerlinkt weiter, ausser auf der Beitragsseite. */
  @Input() teilbar = true;
  /** Teilen als Knopf in der Zeile statt im ⋮-Menue: nur auf der Beitragsseite, und dort nicht am Handy. */
  @Input() teilenAlsKnopf = false;
  /** Der Titel des Beitrags: im Namen des Teilen-Knopfs und als Titel im Teilen-Menue. */
  @Input() titel: string | null = null;
  /**
   * Zaehler an den Stimm-Knoepfen (#427), wie der Server sie zuletzt gemeldet hat;
   * null = unter der Mindestzahl (der Server schickt dann keine, DSFA M5) oder
   * unbekannt, dann ohne Zahl. Die eigene Stimme rechnet die Leiste sofort ein.
   */
  @Input() hilfreich: number | null = null;
  @Input() nichtHilfreich: number | null = null;
  /** Aus am eigenen Beitrag: Die Zaehler zeigen nur Stimmen anderer (#427). */
  @Input() eigeneStimmeImZaehler = true;
  /**
   * Ob Stimmen an diesem Beitrag schon in die Güte zählen (`guete_stimmen_zaehlen`), wie die
   * Karte es zuletzt geladen hat; null = unbekannt. Nur für den Sofort-Dank.
   */
  @Input() stimmenZaehlen: boolean | null = null;

  /**
   * Eigenes Album in Meine Beitraege (Variante A, 20.11.): Aendern, Teilen als Hauptknopf,
   * im Menue Kopieren, Oeffnen, Darauf aufbauen und Loeschen; kein Abstimmen, kein Melden.
   */
  @Input() album = false;
  /**
   * Merken als Lesezeichen rechts in der Leiste (Variante A, 09.12.); aus am eigenen
   * Beitrag. Ob der Knopf dasteht, entscheidet er selbst (Anmeldung, Schalter, Einwilligung).
   */
  @Input() merkbar = false;
  /** Im Album: der Knopf "Ändern" (nur Kommentar und Hintergrundinfo, istAenderbar). */
  @Input() aenderbar = false;

  /** Teilen als Bild (#756): der angezeigte Text der gewaehlten Fassung, ohne Herkunft. */
  @Input() bildText = '';
  /** Teilen als Bild: die Aussage, auf die der Beitrag antwortet; null ohne. */
  @Input() aussage: string | null = null;
  /** Teilen als Bild: das erste Thema der Aussage mit Motiv; null ohne. */
  @Input() thema: { name: string; motiv?: string } | null = null;

  /** „Danke an die Autorin“ nach dem Kopieren (#791, Paket Wirkungs-Echo); ohne Konto nur mit Einzelschalter. */
  readonly dankeKnopfAn = inject(FunktionenService).an('wirkungs_echo');
  /** Anregungen (#804, Jura-Ampel 09.12.2026): Danke dort nur mit erteilter Art.-9-Einwilligung. */
  private readonly art9 = toSignal(inject(Art9EinwilligungZustand).zustand$, { initialValue: 'unbekannt' as const });
  readonly dankeOhneKontoAn = inject(FunktionenService).an('danke_ohne_konto');
  /** „Ja, gepostet“ auch ohne Konto (#799), nur als Wochenzähler „Meldungen ohne Konto“. */
  readonly gepostetOhneKontoAn = inject(FunktionenService).an('gepostet_ohne_konto');
  /** Nach „Ja, gepostet“ „zählt auch für dein Team“ (Paket teams, bis 14.12.2026 Schalter team_stand, Jura 09.12.2026 frei). */
  readonly teamStandAn = inject(FunktionenService).an('teams');
  /**
   * Schon „Ja, gepostet“ getippt, mit oder ohne Konto (#643, #799): Danach fragt diese
   * Karte nicht mehr, bis die Seite neu geladen wird. Ohne Konto ist das die einzige
   * Entdoppelung; sie liegt nur in dieser Komponente, nicht im Browser-Speicher und nicht
   * am Server.
   */
  private gepostetGemeldet = false;
  /** Die Frage „Gepostet?“ im Erfolgskasten dieser Karte (Review Spielgefühl 25.11., Nr. 2). */
  gepostetStand: GepostetStand = 'aus';
  /** Der Dank nach „Ja, gepostet“, im Erfolgskasten. */
  gepostetDankText: string | null = null;
  /** Kennung beim Kopieren, für die Meldung; null ohne Konto. */
  private gepostetKennung: string | null = null;
  /** Zählt die Kopiervorgänge, damit eine späte Antwort nicht in ein neueres Kopieren fragt. */
  private kopierLauf = 0;
  /** Das Teilen-Menue des Geraets ist offen. */
  private teilenLaeuft = false;
  /** Der laufende Kopiervorgang für den Erfolgskasten (Rückkehr-Moment). */
  get erfolgLauf(): number {
    return this.kopierLauf;
  }
  /** Ob die Frage „Gepostet?“ ohne Konto steht (#799): dann ohne „zählt mit“. */
  get gepostetOhneKonto(): boolean {
    return this.gepostetKennung === null;
  }
  /** Seit dem ersten Kopieren auf dieser Karte; kein Zeitlimit. */
  dankeAngeboten = false;
  /**
   * Der Vorname der Autorin, wo die Karte ihren Namen zeigt (angemeldet, nicht anonym):
   * dann „Danke an Anna“ statt „Danke an die Autorin“ (Kopier-Moment 01.12.); null ohne.
   */
  @Input() autorVorname: string | null = null;
  /**
   * An einer Anregung (#804, „Mach ich auch“): derselbe Kopierweg, aber „Danke an …“ nur
   * für Angemeldete mit erteilter Art.-9-Einwilligung (hier im Client; der Suchdienst prüft sie beim Danke zusätzlich) und kein „Als Bild teilen“
   * (Jura-Ampel 09.12.2026, Bedingung 3).
   */
  @Input() alsAnregung = false;
  /** Der Stand des Danke-Knopfs; er übersteht, dass der Knopf während des Kastens verschwindet. */
  readonly danke = new DankeZustand(inject(UsageTrackingService), () => this.inhaltId);

  get dankeBeschriftung(): string {
    const vorname = this.autorVorname?.trim();
    return vorname ? `Danke an ${vorname}` : DANKE_KNOPF;
  }

  /**
   * Trefferseite: „Passt nicht zu meiner Suche“ als Wahl in „Hinweis geben“ (Suchrueckmeldung,
   * GLOSSARY.md; seit 16.12.2026 statt eines Eintrags im ⋮-Menue). Aus, sobald gemeldet.
   */
  @Input() unpassendMelden = false;
  /**
   * „Person blockieren“ im ⋮-Menü (Schalter blockieren, App-Stores: Apple 1.2, Play UGC):
   * nur an fremden Beiträgen angemeldeter Personen; die Karte sagt, ob es passt.
   */
  @Input() blockierbar = false;
  /** Wessen Beitrag es ist, für die Rückfrage („Anna B. blockieren?“); ohne Namen „diese Person“. */
  @Input() autorName: string | null = null;
  /** Welche Karte gerade ihren Erfolgstext zeigt; immer nur die zuletzt kopierte (#785). */
  private readonly erfolgStelle = inject(KopiertErfolgStelle);
  /** Kennung dieser Karte bei der Erfolgsstelle. */
  private readonly erfolgKennung = {};
  /** Ob der Erfolgstext gerade dasteht: bis die Person ihn schließt oder eine andere Karte kopiert. */
  readonly kopiertErfolg = computed(() => this.erfolgStelle.aktiv() === this.erfolgKennung);
  /** Der Kick im Kasten: erstes Kopieren des Besuchs (KopiertErfolgStelle). */
  readonly erfolgKick = computed(() => this.erfolgStelle.kick(this.erfolgKennung));

  @Output() likeToggled = new EventEmitter<string>();
  /** Im Album: "Ändern" angetippt; den Dialog oeffnet die Seite. */
  @Output() aendern = new EventEmitter<void>();
  /** Im Album: "Beitrag löschen" angetippt; Rueckfrage und Loeschen macht die Seite. */
  @Output() loeschen = new EventEmitter<void>();
  @Output() dislikeToggled = new EventEmitter<string>();
  /** Nach erfolgreichem Kopieren oder Teilen; die Karte zaehlt daraufhin ihre Nutzung hoch. */
  @Output() kopiert = new EventEmitter<void>();
  /** „Passt nicht zu meiner Suche“ in „Hinweis geben“ gewählt; den Dialog oeffnet die Ergebnisseite. */
  @Output() unpassend = new EventEmitter<void>();
  /** Nach dem Blockieren: Die Karte blendet sich aus. */
  @Output() blockiert = new EventEmitter<void>();

  isLiked = false;
  isDisliked = false;
  private injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** „Zuletzt von dir genutzt“: nur im Gerät, nur angemeldet und mit Not-Aus (Jura 28.11.). */
  private zuletztGenutzt = inject(ZuletztGenutztService);
  isVoting = false;
  copyAnimationActive = false;

  /**
   * Die Stimme, wie sie vor dem ersten Tippen seit dem letzten Abgleich stand;
   * undefined, solange nichts aussteht. Gegen sie wird nach der Entprellung
   * abgeglichen: gesendet wird, was noetig ist, um vom Ausgangs- zum Zielzustand
   * zu kommen.
   *
   * Frueher trugen zwei Subjects je Knopf "war vorher an" durch
   * distinctUntilChanged. Like -> Dislike -> Like schickte dort zweimal false auf
   * den Like-Strom, das zweite fiel weg - die Karte zeigte Like, gespeichert war
   * Dislike.
   */
  private ausgang: Stimme | undefined;
  /** Die eigene Stimme, die in den zuletzt gemeldeten Zaehlern schon steckt. */
  private stimmeImZaehler: Stimme = null;
  private abgleich = new Subject<void>();
  private abonniert = false;
  /** Eine Stimme wartet darauf, dass die Anmeldung bekannt ist. */
  private wartetAufAnmeldung = false;
  /** Die Karte ist weg, eine offene Stimme kann noch auf die Anmeldung warten. */
  private verlassen = false;
  /** Die eigenen Stimmen aller Karten: gemerkt nach jeder Stimme, nachgeladen, wo die Liste sie nicht kennt. */
  private eigeneStimmen = inject(EigeneStimmenService);
  /** Solange die eigene Stimme nachlaedt, bleiben die Knoepfe ohne Wirkung wie waehrend einer Anfrage. */
  stimmeLaedt = false;
  private nachladen?: Subscription;
  private folgen?: Subscription;

  private readonly buehne = inject(BuehneService);

  constructor(
    private clipboard: Clipboard,
    private snackBar: MatSnackBar,
    private cdr: ChangeDetectorRef,
    private usageTrackingService: UsageTrackingService,
    private votingService: VotingService,
    private authService: AuthService,
    private logger: LoggingService,
    private dialog: MatDialog,
    private router: Router,
    private teilenService: TeilenService,
  ) {}

  ngOnInit(): void {
    this.initializeVoteState();

    if (this.abonniert) {
      return;
    }
    this.abonniert = true;
    this.abgleich.pipe(debounceTime(50)).subscribe(() => this.abgleichen());
    // Eine Stimme an einer anderen Karte desselben Beitrags (Startseite und Beitragsseite,
    // zwei Listen auf einer Seite): Diese Karte zeigt sie auch. Die Zaehler bleiben beim
    // Stand ihrer Liste, die eigene Stimme rechnet zahl() ein.
    this.folgen = this.eigeneStimmen.aenderungen$.subscribe(({ inhaltId, stimme }) => {
      if (inhaltId === this.inhaltId && this.ausgang === undefined && !this.isVoting) {
        this.anzeigen(stimme);
        this.cdr.markForCheck();
      }
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['stimme'] || changes['inhaltId']) {
      this.initializeVoteState();
    } else if (changes['hilfreich'] || changes['nichtHilfreich']) {
      // Frisch geladen nach einer abgeglichenen Stimme: Die angezeigte steckt jetzt drin.
      this.stimmeImZaehler = this.angezeigt;
    }
  }

  get zahlHilfreich(): number | null {
    return this.zahl(this.hilfreich, 'like');
  }

  get zahlNichtHilfreich(): number | null {
    return this.zahl(this.nichtHilfreich, 'dislike');
  }

  /** Der unsichtbare Name eines Stimm-Knopfs, mit Zaehler, sofern bekannt. */
  beschriftung(name: string, zahl: number | null): string {
    if (zahl === null) {
      return name;
    }
    return `${name}, ${zahl} ${zahl === 1 ? 'Stimme' : 'Stimmen'}`;
  }

  private zahl(gemeldet: number | null, richtung: 'like' | 'dislike'): number | null {
    if (gemeldet === null || !this.eigeneStimmeImZaehler) {
      return gemeldet;
    }
    const jetzt = this.angezeigt === richtung ? 1 : 0;
    const drin = this.stimmeImZaehler === richtung ? 1 : 0;
    return Math.max(0, gemeldet + jetzt - drin);
  }

  ngOnDestroy(): void {
    this.verlassen = true;
    this.abgleich.complete();
    this.nachladen?.unsubscribe();
    this.folgen?.unsubscribe();
    this.erfolgStelle.schliessen(this.erfolgKennung);
  }

  toggleLike(): void {
    this.erfolgStelle.naechsteHandlung();
    this.umschalten(this.isLiked ? null : 'like');
  }

  toggleDislike(): void {
    this.erfolgStelle.naechsteHandlung();
    this.umschalten(this.isDisliked ? null : 'dislike');
  }

  /** Was die Karte als Standard vorgibt. */
  kopieren(): void {
    this.inZwischenablage(this.kopierText);
  }

  /** Die zweite Variante aus dem Menue; zaehlt wie Kopieren als Nutzung. */
  zweiteKopieren(): void {
    this.inZwischenablage(this.zweiteKopie?.text ?? '');
  }

  /**
   * Mit Platzhalter „[Hier …]“ fragt erst der Dialog nach dem eigenen Satz und kopiert
   * selbst (Persona-Test Dennis, 13.11.); abgebrochen wird nichts kopiert und nichts gezählt.
   */
  private inZwischenablage(text: string): void {
    if (this.vorschau || !text) {
      return;
    }
    if (hatLuecke(text)) {
      platzhalterDialogOeffnen(this.dialog, text)
        .afterClosed()
        .subscribe((ergebnis) => {
          if (ergebnis) {
            this.nachKopieren(ergebnis.text);
          }
        });
      return;
    }
    inZwischenablageKopieren(
      this.clipboard,
      this.snackBar,
      text,
      () => this.nachKopieren(text),
      // Ein „Kopiert.“ von vorhin stünde sonst neben der Absage
      () => this.kopiertErfolgSchliessen(),
      this.buehne,
    );
  }

  /**
   * Solange „Gepostet?“ offen ist, hat „Kopieren“ nur einen Rand: ein Ziel, nicht zwei gleich
   * kräftige Knöpfe. Erst nach der Erfolgsanimation, damit der Tipp sichtbar ankommt (15.12.2026).
   */
  get kopierenLeise(): boolean {
    return (
      this.kopiertErfolg() &&
      !this.copyAnimationActive &&
      (this.gepostetStand === 'frage' || this.gepostetStand === 'sendet')
    );
  }

  /** Rückmeldung, Animation und Nutzung nach dem Kopieren, gleich ob mit oder ohne Dialog. */
  private nachKopieren(text: string): void {
    this.kopiertMelden(text);

    this.copyAnimationActive = true;
    setTimeout(() => {
      this.copyAnimationActive = false;
      this.cdr.markForCheck();
    }, 600);

    if (this.inhaltId) {
      this.usageTrackingService.trackContentUsage(this.inhaltId, this.fassung ?? undefined);
      this.kopiert.emit();
      this.zuletztGenutztMerken(this.inhaltId);
      this.dankeAngeboten = true;
    }
    this.cdr.markForCheck();
  }

  /**
   * Der Knopf „Danke an die Autorin“ (#791): nach dem Kopieren, nicht am eigenen Beitrag,
   * nicht in Vorschau und Album; angemeldet mit dem Paket `wirkungs_echo`, ohne Konto nur
   * mit `danke_ohne_konto`.
   */
  get dankeSichtbar(): boolean {
    if (!this.dankeAngeboten || this.vorschau || this.album || !this.eigeneStimmeImZaehler) {
      return false;
    }
    const person = this.authService.getUserInfo();
    if (!person) {
      // Noch unbekannt: Der Knopf kommt mit der Antwort (kopiertMelden zeichnet neu)
      return false;
    }
    const angemeldet = person.isAuthenticated;
    if (this.alsAnregung) {
      return angemeldet && this.dankeKnopfAn() && this.art9() === 'eingewilligt';
    }
    return angemeldet ? this.dankeKnopfAn() : this.dankeOhneKontoAn();
  }

  /**
   * Der Danke-Knopf steht unter der Aktionsleiste, aber erst, wenn der Kasten nach dem
   * Kopieren zu ist: solange er steht, ein Ziel („Gepostet?“). Maintainer 14.12.2026
   * („Erst nach dem Kasten“, Befund M5).
   */
  get dankeUnterLeiste(): boolean {
    return this.dankeSichtbar && !this.kopiertErfolg();
  }

  /**
   * Nach dem Kopieren steht der Erfolgstext unter der Leiste (#785, Basisfunktion seit dem
   * Schalter-Umbau 27.11.). Wird „Ja, gepostet“ angeboten (angemeldet mit Einwilligung,
   * #643, oder ohne Konto mit `gepostet_ohne_konto`, #799), steht die Frage mit Knopf im
   * selben Kasten, ohne Frist: Posten dauert länger als eine Snackbar (Review Spielgefühl
   * 25.11.). Ein Klick zählt die Person einmal je Woche als öffentlich gekontert.
   *
   * Hat der Text noch einen Platzhalter „[Hier …]“ (#640), bleibt es beim Hinweis aufs
   * Ausfüllen: Gepostet sein kann der Text dann noch nicht.
   */
  private kopiertMelden(text: string): void {
    // Sicherheitsnetz: Seit dem Platzhalter-Dialog kommt hier normalerweise kein Text mit
    // Luecke an (der Dialog fuellt oder entfernt sie). Bleibt er stehen, falls ein
    // eingegebener Satz selbst "[Hier …]" enthaelt oder ein Weg am Dialog vorbei kopiert.
    if (hatLuecke(text)) {
      // Mit Platzhalter "[Hier …]" erinnert der Hinweis ans Ausfuellen (#640, R38) und bleibt laenger stehen.
      nutzerMeldung(this.buehne, this.snackBar, KOPIERT_MIT_LUECKE, 'OK', { duration: 6000 });
      return;
    }
    const lauf = ++this.kopierLauf;
    this.gepostetKennung = null;
    this.gepostetDankText = null;
    this.gepostetStand = 'aus';
    this.kopiertText = this.kopiertSatz;
    this.kopiertErfolgZeigen();
    // „Kopiert.“ steht sofort; mit welcher Kennung gefragt wird, klärt erst die Anmeldung
    this.sobaldAnmeldungBekannt((person) => {
      if (lauf === this.kopierLauf && this.kopiertErfolg()) {
        this.gepostetAnbieten(person, lauf);
      }
      this.cdr.markForCheck();
    });
  }

  /** Die Frage „Gepostet?“ für diese Person: sofort, wenn bekannt, sonst mit der Antwort des Servers. */
  private gepostetAnbieten(person: UserInfo, lauf: number): void {
    const kennung = person.isAuthenticated ? person.userId : null;
    this.gepostetKennung = kennung;
    const angeboten = this.gepostetSofortAngeboten(kennung);
    if (angeboten === true) {
      this.gepostetStand = 'frage';
    }
    if (angeboten !== null || !kennung) {
      return;
    }
    // Noch unbekannt: Die Bestätigung steht schon; bietet der Server die Frage an, kommt
    // sie in den Kasten dazu.
    this.usageTrackingService
      .gepostetAngeboten(kennung)
      .pipe(take(1))
      .subscribe((ja) => {
        if (!ja || lauf !== this.kopierLauf || this.gepostetGemeldet) {
          return;
        }
        // Geschlossen oder eine andere Karte kopiert: nicht wieder aufdrängen.
        if (this.kopiertErfolg()) {
          this.gepostetStand = 'frage';
          this.cdr.markForCheck();
        }
      });
  }

  /**
   * Ob die Frage „Gepostet?“ ohne Warten kommt: true ja, false nein, null erst den Server
   * fragen (nur angemeldet, solange `gepostetBekannt` es nicht weiß).
   */
  private gepostetSofortAngeboten(kennung: string | null): boolean | null {
    if (this.gepostetGemeldet) {
      return false;
    }
    if (!kennung) {
      return this.gepostetOhneKontoAn();
    }
    return this.usageTrackingService.gepostetBekannt(kennung);
  }

  /**
   * Den Erfolgstext (neu) einblenden: erst weg, dann wieder da, damit Screenreader ihn
   * auch beim zweiten Kopieren erneut ansagen.
   */
  private kopiertErfolgZeigen(): void {
    if (this.kopiertErfolg()) {
      this.erfolgStelle.schliessen(this.erfolgKennung);
      this.cdr.detectChanges();
    }
    this.erfolgStelle.zeigen(this.erfolgKennung);
    this.cdr.markForCheck();
  }

  kopiertErfolgSchliessen(): void {
    // Lag der Fokus im Kasten (Tastatur), fiele er mit ihm auf <body> (WCAG 2.4.3): Er geht
    // auf den Danke-Knopf, der jetzt unter der Leiste erscheint, sonst auf „Kopieren“ (Review #908).
    const kasten = this.host.nativeElement.querySelector('app-kopiert-erfolg');
    const fokusImKasten = !!kasten && kasten.contains(document.activeElement);
    this.erfolgStelle.schliessen(this.erfolgKennung);
    if (fokusImKasten) {
      this.cdr.detectChanges();
      // Ist das Danke schon gesagt, führt der gesperrte Knopf nirgends hin: dann „Kopieren“
      const danke = this.danke.fertig()
        ? null
        : this.host.nativeElement.querySelector<HTMLElement>('app-danke-knopf .danke-knopf');
      const ziel = danke ?? this.host.nativeElement.querySelector<HTMLElement>('.kopieren-knopf');
      ziel?.focus();
    }
    this.cdr.markForCheck();
  }

  /**
   * „Ja, gepostet“ im Erfolgskasten: angemeldet an /users/me/gepostet (mit dem Beitrag,
   * falls der Dienst ihn fürs Wirkungs-Echo mitschickt), ohne Konto an den neutralen
   * Sammelpfad (#799). Der Knopf sperrt sich sofort, ein Doppeltipp zählt einmal, und
   * diese Karte fragt bis zum Neuladen nicht mehr. Scheitert das Melden (Netz, 5xx), steht
   * der Knopf wieder bereit: Sonst ginge die Meldung stillschweigend verloren. Doppelt
   * zählt der Server mit Konto nicht (einmal je Woche).
   */
  jaGepostet(): void {
    if (this.gepostetStand !== 'frage' || this.gepostetGemeldet) {
      return;
    }
    this.gepostetGemeldet = true;
    this.gepostetStand = 'sendet';
    this.cdr.markForCheck();
    const kennung = this.gepostetKennung;
    // null = nicht (mehr) angeboten, 'fehler' = nicht angekommen, sonst der Dank.
    const dank$: Observable<string | null | 'fehler'> = kennung
      ? this.usageTrackingService
          .gepostetMelden(kennung, this.inhaltId)
          .pipe(
            map((personen) =>
              personen === GEPOSTET_NICHT_ANGEBOTEN ? null : personen === null ? 'fehler' : gepostetDank(personen),
            ),
          )
      : this.usageTrackingService
          .gepostetOhneKontoMelden()
          .pipe(
            map((ergebnis) =>
              ergebnis === 'nicht_angeboten' ? null : ergebnis === 'gezaehlt' ? GEPOSTET_OHNE_KONTO_DANK : 'fehler',
            ),
          );
    dank$.pipe(take(1), map((dank) => (kennung ? this.mitTeamSatz(dank, kennung) : dank))).subscribe((dank) => {
      if (dank === 'fehler') {
        // Nicht angekommen: Knopf wieder bereit, der Hinweis lädt zum zweiten Tippen ein.
        this.gepostetGemeldet = false;
        this.gepostetStand = 'frage';
        this.gepostetDankText = GEPOSTET_NICHT_GEZAEHLT;
      } else {
        // Nicht (mehr) angeboten: Die Frage verschwindet ohne Dank.
        this.gepostetStand = dank === null ? 'aus' : 'gemeldet';
        this.gepostetDankText = dank;
        // Wegmarke „Erste Antwort gepostet“ nur auf dem Gerät und nur nach Erfolg mit Konto,
        // nie auf dem Weg ohne Konto (Jura 28.11.); ob sie gilt, prüft der Dienst.
        if (kennung && dank !== null) {
          this.injector.get(WegmarkenGeraetService).antwortGepostet();
        }
        if (dank !== null) {
          this.umfrageEinladen();
        }
      }
      this.cdr.markForCheck();
    });
  }

  /**
   * „Ja, gepostet“ ist eine erledigte Aufgabe: Ist eine Umfragerunde dran, kommt die schmale
   * Zeile dazu. Nicht für eine Karte im Blatt über einer Seite (Einwerfen, Fangkorb,
   * Formular: mitten im Ablauf) und nicht, wenn die Karte schon weg ist (Seite verlassen,
   * bevor der Server geantwortet hat).
   */
  private umfrageEinladen(): void {
    const karte = this.host.nativeElement as HTMLElement;
    if (!karte.isConnected || karte.closest('.cdk-overlay-container')) {
      return;
    }
    if (this.injector.get(UmfrageService).aufgabeErledigt()) {
      // Erst wenn die Zeile steht, gilt ihr scroll-padding-bottom: dann den Kasten darüber holen
      afterNextRender(() => karte.querySelector('.kopiert-erfolg-rahmen')?.scrollIntoView?.({ block: 'nearest' }), {
        injector: this.injector,
      });
    }
  }

  /**
   * Mit Schalter team_stand hängt an einen echten Dank „zählt auch für dein Team“, wenn der
   * Server diese Meldung gerade für ein eigenes Team gezählt hat (`teams_gezaehlt` der
   * Antwort; Entscheidung Meister Gut gesagt mit Jura 08.12.2026). Kein eigener Abruf.
   */
  private mitTeamSatz(dank: string | null | 'fehler', kennung: string): string | null | 'fehler' {
    if (dank === null || dank === 'fehler' || dank === GEPOSTET_NICHT_GEZAEHLT || !this.teamStandAn()) {
      return dank;
    }
    const satz = gepostetTeamSatz(this.usageTrackingService.gepostetTeamsGezaehlt(kennung) ?? 0);
    return satz ? `${dank} ${satz}` : dank;
  }

  private readonly merkliste = inject(MerklisteService);
  private readonly handy = toSignal(
    inject(BreakpointObserver).observe('(max-width: 599px)').pipe(map((stand) => stand.matches)),
    { initialValue: false },
  );

  /** Wie der Merken-Knopf selbst: angemeldet, Schalter `merkliste` und Einwilligung. */
  private get merkenDa(): boolean {
    return this.merkliste.bereit() && !!this.authService.getUserInfo()?.isAuthenticated;
  }

  /** Merken steht als Lesezeichen in der Leiste. */
  get merkenInLeiste(): boolean {
    return this.merkbar && !this.vorschau && this.merkenDa;
  }

  /** „Antwort kopieren“: am Handy ohne Symbol, neben dem Lesezeichen nur „Kopieren“ (22.12.2026). */
  get langesWort(): boolean {
    return !this.kopierKurz && this.kopierBeschriftung !== 'Kopieren';
  }

  get teilenSichtbar(): boolean {
    return this.teilbar && !!this.inhaltId;
  }

  get teilenInZeile(): boolean {
    return this.teilenSichtbar && this.teilenAlsKnopf && !this.handy();
  }

  /** Der unsichtbare Name des Teilen-Knopfs, mit dem Titel des Beitrags, sofern er einen hat. */
  get teilenBeschriftung(): string {
    const titel = this.titel?.trim();
    return titel ? `Beitrag teilen: „${titel}“` : 'Beitrag teilen';
  }

  /** Der unsichtbare Name des Knopfs "Ändern", mit dem Titel wie beim Teilen. */
  get aendernBeschriftung(): string {
    const titel = this.titel?.trim();
    return titel ? `Beitrag ändern: „${titel}“` : 'Beitrag ändern';
  }

  /**
   * Teilen (B7): der Text, den auch "Kopieren" nimmt, und der Link auf die Beitragsseite,
   * ueber das Teilen-Menue, wo das Geraet eines hat, sonst nur der Link in die Zwischenablage. Eine Karte
   * teilen zaehlt als Nutzung (docs/VISION.md, Teilen; GLOSSARY.md, Nutzung), ueber
   * denselben Endpunkt wie Kopieren; ein Abbruch zaehlt nicht. Die eigene Nutzung
   * verwirft der Server (api/v1/usage.py).
   */
  async teilen(): Promise<void> {
    // Solange das Teilen-Menue offen ist, bewirkt ein zweiter Tipp nichts: Das Geraet lehnt ein
    // zweites Menue ab, und der Weg ueber die Zwischenablage zaehlte die Nutzung doppelt.
    if (this.vorschau || !this.inhaltId || this.teilenLaeuft) {
      return;
    }
    this.teilenLaeuft = true;
    let ergebnis: TeilenErgebnis;
    try {
      let text = this.kopierText;
      if (hatLuecke(text)) {
        // Wie beim Kopieren: Erst der eigene Satz, sonst ginge „[Hier …]“ an andere (abgebrochen: nichts)
        const gefuellt = await firstValueFrom(platzhalterDialogOeffnen(this.dialog, text).afterClosed(), { defaultValue: undefined });
        if (!gefuellt) {
          return;
        }
        text = gefuellt.text;
      }
      ergebnis = await this.teilenService.teilen({
        url: beitragsLink(this.inhaltId),
        text: text || undefined,
        titel: this.titel?.trim() || undefined,
      });
    } finally {
      this.teilenLaeuft = false;
    }
    if (hatGeteilt(ergebnis)) {
      this.usageTrackingService.trackContentUsage(this.inhaltId, this.fassung ?? undefined);
      this.kopiert.emit();
      this.zuletztGenutztMerken(this.inhaltId);
    }
    this.cdr.markForCheck();
  }

  /** Nur mit Konto; ist die Anmeldung noch unbekannt, entscheidet ihre Antwort. */
  private zuletztGenutztMerken(id: string): void {
    this.sobaldAnmeldungBekannt(() => this.zuletztGenutzt.merken(id));
  }

  /**
   * Beim Kaltstart auf /result steht die Karte, bevor /api/user-info antwortet. Bis dahin ist
   * offen, ob jemand angemeldet ist; als Besucher gilt die Person erst, wenn der Server es
   * sagt. Ist die Anmeldung bekannt, läuft `dann` sofort. Nie davor warten, wo der Browser die
   * Geste verlangt (Kopieren in Safari).
   */
  private sobaldAnmeldungBekannt(dann: (person: UserInfo) => void): void {
    const bekannt = this.authService.getUserInfo();
    if (bekannt) {
      dann(bekannt);
      return;
    }
    this.authService.userInfo$
      .pipe(
        filter((info): info is UserInfo => !!info),
        take(1),
      )
      .subscribe(dann);
  }

  /** Ob „Als Bild teilen“ angeboten wird: ein Text, der ins Bild kann (#756, Basisfunktion). */
  get sharepicSichtbar(): boolean {
    const text = (this.bildText || this.kopierText).trim();
    // Vorlagen mit Platzhalter „[Hier …]“ nicht: Im Bild bliebe die Klammer stehen.
    return !this.vorschau && !this.alsAnregung && !!this.inhaltId && !!text && !hatLuecke(text);
  }

  /**
   * Teilen als Bild (#756): Vorschau und Teilen im Dialog. Gezaehlt wird nichts: Das
   * Bild verlaesst das Geraet nur ueber das Teilen-Menue, der Server erfaehrt davon nichts.
   */
  alsBildTeilen(): void {
    if (!this.sharepicSichtbar) {
      return;
    }
    sharepicDialogOeffnen(this.dialog, {
      titel: this.titel?.trim() || null,
      text: (this.bildText || this.kopierText).trim(),
      aussage: this.aussage?.trim() || null,
      thema: this.thema,
      link: beitragsLink(this.inhaltId),
    });
  }

  beitragOeffnen(): void {
    if (this.vorschau || !this.inhaltId) {
      return;
    }
    this.router.navigate([ROUTES.BEITRAG, this.inhaltId]);
  }

  /**
   * "Darauf aufbauen" (#356, frueher "Als Vorlage nehmen"): nur angemeldet und nur, wo sich das Formular
   * vorbelegen laesst (Kommentar, Hintergrundinfo). Besucher sehen den Eintrag
   * nicht: Das Formular verlangt ohnehin eine Anmeldung.
   */
  get kannAlsVorlage(): boolean {
    return !this.vorschau && kannVorlageSein(this.typ) && !!this.authService.getUserInfo()?.isAuthenticated;
  }

  alsVorlageNehmen(): void {
    if (!this.kannAlsVorlage || !kannVorlageSein(this.typ)) {
      return;
    }
    const { pfad, queryParams } = vorlageAdresse(this.typ, this.inhaltId);
    this.router.navigate([pfad], { queryParams });
  }

  /** Rückfrage, dann blockieren; die Karte verschwindet, die Liste steht in „Meine Beiträge“. */
  personBlockieren(): void {
    if (!this.blockierbar || this.vorschau) {
      return;
    }
    const daten: BestaetigungsDialogDaten = {
      titel: this.autorName ? `${this.autorName} blockieren?` : 'Person blockieren?',
      text: 'Ihre Antworten, Hintergrundinfos, Fundstücke und Sätze verschwinden für dich aus Suche, Startseite und Fundstücken; Posts und Bilder bleiben. Sie erfährt davon nichts. Aufheben unter „Meine Antworten“.',
      ja: 'Blockieren',
      nein: 'Abbrechen',
      warnung: true,
    };
    this.dialog
      .open(BestaetigungsDialogComponent, { data: daten, autoFocus: 'dialog' })
      .afterClosed()
      .subscribe((ja) => {
        if (ja !== true) return;
        // Erst hier geholt: Jede Karte hat die Leiste, die wenigsten blockieren
        this.injector.get(BlockierenService).blockieren(this.inhaltId).subscribe({
          next: () => {
            nutzerMeldung(this.buehne, this.snackBar, 'Blockiert. Aufheben unter „Meine Antworten“.', 'OK', { duration: 5000 });
            this.blockiert.emit();
          },
          error: (fehler) => {
            // 422 (sich selbst, ehemalige Person) und 404 sagen, warum; sonst nochmal versuchen
            const text =
              fehler?.status === 422 && typeof fehler.error?.detail === 'string'
                ? fehler.error.detail
                : fehler?.status === 404
                  ? 'Diese Person lässt sich hier nicht blockieren.'
                  : 'Das hat nicht geklappt. Bitte versuch es gleich noch einmal.';
            nutzerMeldung(this.buehne, this.snackBar, text, 'OK', { duration: 6000 });
          },
        });
      });
  }

  /**
   * „Hinweis geben“ (16.12.2026): Fehler oder Idee, auf der Trefferseite „Passt nicht zu
   * meiner Suche“, und der Meldeweg (DSA Art. 16) dahinter.
   */
  hinweisGeben(): void {
    if (this.vorschau) {
      return;
    }
    hinweisDialogOeffnen(
      this.dialog,
      { inhaltId: this.inhaltId, inhaltTyp: this.typ ?? '', unpassendAngeboten: this.unpassendMelden },
      (this.host.nativeElement as HTMLElement).querySelector<HTMLElement>('.menue-knopf'),
    )
      .afterClosed()
      .subscribe((ergebnis) => {
        if (ergebnis === 'unpassend') {
          this.unpassend.emit();
        }
      });
  }

  /**
   * Die eigene Stimme beim Laden und bei neuen Eingaben: zuerst, was an einer Karte in
   * dieser Sitzung abgestimmt wurde (neuer als jede vorher geladene Liste), dann die
   * mitgelieferte, sonst nachladen. Die Zaehler der Liste enthalten die Stimme, die der
   * Server beim Laden kannte.
   */
  private initializeVoteState(): void {
    this.ausgang = undefined;
    this.nachladen?.unsubscribe();
    this.stimmeLaedt = false;
    const gemerkt = this.inhaltId ? this.eigeneStimmen.bekannt(this.inhaltId) : undefined;
    const geliefert = this.stimme;
    this.anzeigen(gemerkt !== undefined ? gemerkt : (geliefert ?? null));
    this.stimmeImZaehler = geliefert !== undefined ? geliefert : (gemerkt ?? null);
    if (gemerkt !== undefined || geliefert !== undefined || !this.stimmeNachladen) {
      return;
    }
    this.stimmeLaedt = true;
    this.nachladen = this.eigeneStimmen.laden(this.inhaltId).subscribe((stimme) => {
      this.stimmeLaedt = false;
      if (stimme !== undefined) {
        this.anzeigen(stimme);
        this.stimmeImZaehler = stimme;
      }
      this.cdr.markForCheck();
    });
  }

  /** Nur wo abgestimmt werden kann: nicht in Vorschau und Album, nicht ohne Knoepfe. */
  private get stimmeNachladen(): boolean {
    return !!this.inhaltId && !this.vorschau && !this.album && this.abstimmenSichtbar;
  }

  private get angezeigt(): Stimme {
    return this.isLiked ? 'like' : this.isDisliked ? 'dislike' : null;
  }

  private anzeigen(stimme: Stimme): void {
    this.isLiked = stimme === 'like';
    this.isDisliked = stimme === 'dislike';
  }

  private umschalten(ziel: Stimme): void {
    // Waehrend eine Anfrage laeuft, bleibt der Knopf ohne Wirkung - die Anzeige
    // aendert sich dann auch nicht, es geht also keine Stimme stumm verloren.
    if (this.vorschau || this.isVoting || this.stimmeLaedt) {
      return;
    }
    if (this.ausgang === undefined) {
      this.ausgang = this.angezeigt;
    }
    this.anzeigen(ziel);
    this.cdr.markForCheck();
    this.abgleich.next();
  }

  private abgleichen(): void {
    const ausgang = this.ausgang;
    const ziel = this.angezeigt;
    if (ausgang === undefined) {
      return;
    }
    if (ziel === ausgang) {
      this.ausgang = undefined;
      return;
    }

    const userInfo = this.authService.getUserInfo();
    if (!userInfo) {
      // Die Stimme bleibt stehen und geht mit der Antwort; wer inzwischen umentscheidet, ändert nur das Ziel
      if (!this.wartetAufAnmeldung) {
        this.wartetAufAnmeldung = true;
        this.sobaldAnmeldungBekannt(() => {
          this.wartetAufAnmeldung = false;
          this.abgleichen();
        });
      }
      return;
    }
    if (!userInfo.isAuthenticated) {
      this.zuruecknehmen(ausgang);
      // Kommt die Antwort erst auf der nächsten Seite, gehört die Bitte nicht mehr dorthin
      if (!this.verlassen) {
        this.promptLogin();
      }
      return;
    }

    const contentId = this.inhaltId;
    this.isVoting = true;
    // Stand vor der Stimme: Er entscheidet, ob die Person unter den Ersten ist.
    const dank = ziel === null ? null : stimmDank(this.stimmenZaehlen, !this.eigeneStimmeImZaehler);

    const anfrage =
      ziel === 'like'
        ? this.votingService.setLike(contentId)
        : ziel === 'dislike'
          ? this.votingService.setDislike(contentId)
          : ausgang === 'like'
            ? this.votingService.removeLike(contentId)
            : this.votingService.removeDislike(contentId);
    const gemeldet = ziel === 'like' || (ziel === null && ausgang === 'like') ? this.likeToggled : this.dislikeToggled;

    anfrage.subscribe({
      next: () => {
        this.ausgang = undefined;
        this.isVoting = false;
        this.eigeneStimmen.merken(contentId, ziel);
        // Die Frage „Gepostet?“ steht im Erfolgskasten, nicht als Snackbar: Der Dank
        // verdrängt sie nicht mehr.
        if (dank) {
          // Sofort-Dank als Snackbar wie beim Kopieren (Entscheidung 20.11.2026): unten
          // eingeblendet, per aria-live angesagt, ohne die Karte zu verschieben. Ist dabei
          // ein Meilenstein wie „Erste 10 Bewertungen“ neu, steht er in derselben Snackbar.
          // Ein Lob, also eine Rückmeldung der Bühne: Fliegt schon der Setzling, entfällt er.
          // Den Dienst erst hier holen: Karten ohne Abstimmen brauchen ihn nicht.
          this.injector.get(MeilensteinHinweisService).bestaetigen(dank.text, 'Schließen', STIMM_DANK_MS, dank.icon, true);
        }
        gemeldet.emit(contentId);
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.logger.error('Failed to submit vote:', error);
        this.isVoting = false;
        this.zuruecknehmen(ausgang);
        this.handleVoteError(error);
      },
    });
  }

  private zuruecknehmen(ausgang: Stimme): void {
    this.anzeigen(ausgang);
    this.ausgang = undefined;
    this.cdr.markForCheck();
  }

  private promptLogin(): void {
    this.snackBar
      .open('Bitte melde dich an, um abzustimmen', 'Anmelden', { duration: 5000 })
      .onAction()
      .subscribe(() => {
        // Zurueck auf diese Seite samt Suche, dort sagt ein Satz, dass Abstimmen jetzt geht
        this.authService.login('abstimmen');
      });
  }

  private handleVoteError(error: any): void {
    if (einwilligungFehlt(error)) {
      // Den Hinweis mit Knopf zur Einwilligung zeigt der Auth-Interceptor (#489).
      return;
    }
    if (error.status === 401 || error.status === 403) {
      this.promptLogin();
    } else if (error.status === 429) {
      const retryAfter = error.headers?.get('Retry-After') || '60';
      nutzerMeldung(this.buehne, this.snackBar, `Zu viele Anfragen. Bitte warte ${retryAfter} Sekunden.`, 'OK', { duration: 5000 }, true);
    } else {
      nutzerMeldung(this.buehne, this.snackBar, 'Fehler beim Abstimmen', 'Schließen', { duration: 3000 }, true);
    }
  }
}
