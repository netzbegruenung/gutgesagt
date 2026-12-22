import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  HostBinding,
  Injector,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  effect,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { animate, style, transition, trigger } from '@angular/animations';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltip, MatTooltipModule } from '@angular/material/tooltip';

import {
  KartenDaten,
  KartenVariante,
  EinwurfAktion,
  EinwurfAngaben,
  EinwurfSatz,
  KartenGuete,
  KartenKennzahlen,
  KartenQuelle,
  NICHT_SICHTBAR,
  STUFEN,
  gueteAus,
} from './karten-daten';
import { KartenAktionenComponent, KopierVariante } from './karten-aktionen/karten-aktionen.component';
import { herkunftDomain, mitQuelle, quelleZeile, tragtHerkunftsangaben } from './herkunft-text';
import { CONTENT_TYPE_REGISTRY, resolveContentType, typLabel } from '../shared/content-type-registry';
import { KETTEN_ICONS } from '../shared/fangkorb-texte';
import { AuthService } from '../auth/auth.service';
import { RelativeTimePipe } from '../shared/pipes/relative-time.pipe';
import { NUTZUNG_AB } from '../shared/nutzung';
import { KOPIERT_FASSUNG, KOPIERT_KURZ } from './karten-aktionen/kopiert-erfolg';
import { FASSUNGEN, FASSUNG_LABEL, Fassung } from '../shared/fassung';
import { STIL_ERKLAERUNG, STIL_LABEL, ZWECK_LABEL } from '../shared/zweck-stil';
import { PLATTFORM_GRENZE } from '../shared/beitrag-grenzen';
import { PLATTFORMEN } from '../shared/plattform';
import { vornameFuerDanke } from '../shared/vorname';
import { FremdesBildComponent } from '../shared/fremdes-bild/fremdes-bild.component';
import { SiegelComponent } from '../shared/components/siegel/siegel.component';
import { SiegelErklaerung, siegelErklaerung } from '../shared/components/siegel/siegel-erklaerung';
import { siegelText } from '../shared/components/siegel/siegel-zeichnung';
import { GLANZ_TEXT, hatGlanz } from '../shared/components/siegel/siegel-auszeichnung';
import { ContentService } from '../services/content.service';
import { ROUTES } from '../shared/constants/app.constants';
import { TextStueck, textStuecke } from '../shared/vorlagen-luecke';
import { FundstueckLinkzeileComponent } from '../shared/fundstueck-linkzeile/fundstueck-linkzeile.component';
import { istAenderbar } from './aenderbar';
import { TeamMotivComponent } from '../shared/teams/team-motiv.component';
import { KettenBandComponent, KettenStand } from '../shared/ketten-band/ketten-band.component';
import { FunktionenService } from '../services/funktionen.service';
import { BLOCKIEREN_SCHALTER, BlockiertAusblenden } from '../services/blockieren.service';
import { fokusDanach } from '../shared/fokus-danach';
import { DETAIL_NETZ_SCHALTER } from '../netz/netz';
import { Ausloeser, UebergangService } from '../netz/uebergang';
import { TEAMS_AM_NAMEN, TeamAmNamen, motivBild, motivEmoji } from '../shared/teams/teams';
import { FUND_ART_WORT, FundArt, Stufe, naechsteStufe, stufenZeile } from '../shared/stufen-bild/stufen-bild';
import { fundZeile } from '../fangkorb/fangkorb-stapel';
import { FundIconComponent } from '../shared/stufen-bild/fund-icon.component';
import { TYP_ICON_ARTEN, TypIconArt, TypIconComponent } from '../shared/typ-icon/typ-icon.component';
import { StufenFormComponent } from '../shared/stufen-bild/stufen-form.component';

/** Wie die Beitragskarte den Namen zeigt, siehe BeitragskarteComponent.namenStil. */
export type NamenStil = 'leise' | 'voll';

/** So viele Saetze stehen in der Einwurf-Karte; der Rest wird nur gezaehlt. */
const SAETZE_SICHTBAR = 3;

/** Laufende Nummer fuer die Koerper-IDs aufklappbarer Karten. */
let naechsteKarte = 0;

/** Ein Reiter der Fassungen (#641): sichtbar nur der Name, die Zeichenzahl nur vorgelesen (09.12.). */
interface FassungsReiter {
  fassung: Fassung;
  label: string;
  zeichen: number;
  vorgelesen: string;
}

/** Eine Zeile "Nutzung je Fassung" in Meine Beitraege; `vorgelesen` fuer Screenreader statt "3×". */
interface NutzungsZeile {
  label: string;
  nutzung: number;
  zuwachs: number;
  vorgelesen: string;
}

function nutzungsZeile(label: string, nutzung: number, zuwachs: number): NutzungsZeile {
  const davon = zuwachs ? `, ${zuwachs} davon in den letzten 7 Tagen` : '';
  return { label, nutzung, zuwachs, vorgelesen: `${label}: ${nutzung}-mal genutzt${davon}` };
}

/** So lange wartet ein Tipp auf den Satz, ob ein zweiter Klick (Markieren) folgt. */
export const SATZ_WARTEN_MS = 250;

/**
 * Die eine Karte fuer Beitraege, in drei Varianten (siehe KartenVariante).
 *
 * Die Karte kennt keine Datenquelle, nur KartenDaten; die Adapter in karten-daten.ts
 * bringen Suche, Meine Beitraege und Fangkorb darauf. Abstimmen, Kopieren und Melden
 * stecken in app-karten-aktionen und erscheinen nur in der vollen Variante.
 *
 * Die volle Karte hat Knoepfe und ist deshalb selbst kein Tipp-Ziel. Die Einwurf-Karte traegt
 * statt eines Flaechentipps genau einen Primaerknopf und ein ⋮-Menue und meldet
 * beides ueber `aktion`; wohin es geht, entscheidet die Seite.
 *
 * Der Kopf ist nur das Band - Symbol und Titel, ohne Badges, Inhalt und Aktionen.
 * Das Beitragsformular zeigt damit die Aussage, auf die geantwortet wird, und
 * mit Einwurf-Daten den Einwurf, aus dem der Beitrag entsteht (Sandband, Link,
 * der eine Satz - ohne Saetze-Liste, Aktionen, ⋮ und Meta).
 *
 * Die Hoehe ergibt sich aus dem Inhalt. Langer Text wird gekuerzt und laesst sich mit
 * "mehr" aufklappen; ob gekuerzt wurde, misst die Karte am Element selbst.
 */
@Component({
  selector: 'app-beitragskarte',
  standalone: true,
  imports: [
    CommonModule,
    StufenFormComponent,
    FundIconComponent,
    TypIconComponent,
    TeamMotivComponent,
    KettenBandComponent,
    FundstueckLinkzeileComponent,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    RelativeTimePipe,
    KartenAktionenComponent,
    FremdesBildComponent,
    SiegelComponent,
    RouterLink,
  ],
  templateUrl: './beitragskarte.component.html',
  styleUrls: ['./beitragskarte.component.scss', './beitragskarte-material.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  animations: [
    trigger('expandCollapse', [
      transition(':enter', [
        style({ height: '0', opacity: 0 }),
        animate('300ms cubic-bezier(0.4, 0, 0.2, 1)', style({ height: '*', opacity: 1 })),
      ]),
      transition(':leave', [
        animate('200ms cubic-bezier(0.4, 0, 0.2, 1)', style({ height: '0', opacity: 0 })),
      ]),
    ]),
  ],
})
export class BeitragskarteComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input() variante: KartenVariante = 'voll';
  @Input({ required: true }) daten!: KartenDaten;
  /** Formular-Vorschau: Aktionen sichtbar, aber ohne Wirkung. */
  @Input() vorschau = false;
  /** Durchgereicht an app-karten-aktionen; aus beim eigenen Beitrag im Album-Sheet. */
  @Input() abstimmenSichtbar = true;
  /** Durchgereicht an app-karten-aktionen: "Beitrag öffnen" im Menue; aus auf /beitrag/:id selbst. */
  @Input() ansichtVerlinkt = true;
  /**
   * Der Knopf "Teilen" (B7); ohne Angabe wie ansichtVerlinkt. Die Beitragsseite schaltet ihn
   * ausdruecklich ein: Dort teilt die Karte mit der angezeigten Fassung und zaehlt selbst.
   */
  @Input() teilbar: boolean | undefined = undefined;
  /**
   * Einwurf-Karte: im Kopf nur Stufe und Alter, ohne den Einwerfer. Fuer "Meine
   * Einwuerfe", wo alle Karten die eigenen sind und die Stufe die Rueckmeldung ist.
   */
  @Input() stufeZeigen = false;
  /**
   * Einwurf-Karte in der Liste „Alle ansehen“ neben dem Stapel: im Kopf die Form der Stufe
   * (Stufen-Bild V3, Sebastian 17.12.2026) statt des Zeichens, daneben gestrichelt die Form, die
   * noch fehlt. Das Band Fund · Satz · Beitrag entfällt dann, es sagte dasselbe zweimal.
   */
  @Input() stufenBild = false;
  /**
   * Ebene der Titel-Ueberschrift. Standard h3; die Ergebnisseite nimmt h4, weil dort
   * Gruppe (h2) und Typ (h3) darueberstehen.
   */
  @Input() titelEbene: 3 | 4 = 3;
  /**
   * Die Zeile "Antwort auf:" ueber dem Titel. Aus, wo die Seite die Aussage schon
   * nennt (Gruppen der Ergebnisseite); Admins behalten den Aufklapper mit den Werten.
   */
  @Input() antwortAufZeigen = true;
  /**
   * Streifen "Frisch aus der Community" auf der Startseite (16.11.): volle Karte ohne die
   * Marke "passt auf Mastodon/Bluesky/X" und ohne das Alter in der Meta-Zeile. Ueberall sonst bleiben beide.
   */
  @Input() schlank = false;
  /**
   * Schlichte Karte der Trefferseite (Designrunde 17.11., V3): Reiter ohne Kasten,
   * ohne "passt auf Mastodon/Bluesky/X", Quelle klein als "Quelle: <Domain>",
   * ohne Alter, Teilen im ⋮-Menue. Andere Seiten bleiben unveraendert.
   */
  @Input() schlicht = false;
  /**
   * Eingeklappt bis zum Antippen (Trefferseite, V3): nur Symbol, Titel und Pfeil; der
   * Titel ist dann der Knopf zum Auf- und Zuklappen (Akkordeon-Muster), die volle Karte
   * erscheint an Ort und Stelle.
   */
  @Input() aufklappbar = false;
  /** Auch eingeklappt die Aussage zeigen, klein ueber dem Titel (Themenseite: Antworten auf verschiedene Aussagen). */
  @Input() aussageEingeklappt = false;
  /**
   * Im eigenen Album (Meine Beitraege, Variante A 20.11.): Aendern, Teilen als Hauptknopf
   * und im ⋮-Menue Kopieren, Oeffnen, Darauf aufbauen und Loeschen statt Abstimmen und
   * Kopieren; ohne "Von: Du" (es sind alles die eigenen) und ohne die Werte der Suche.
   */
  @Input() eigenesAlbum = false;
  /** Trefferseite: „Passt nicht zu meiner Suche“ im ⋮-Menue der Leiste (Suchrueckmeldung). */
  @Input() unpassendMelden = false;
  /**
   * Die Ueberschrift ist per Skript fokussierbar (tabindex -1): Die Beitragsseite setzt den
   * Fokus nach dem Einstieg dorthin. Nur sie tut das; dort steht der Titel ungekuerzt
   * (Klasse karte--titel-ganz): Es gibt keinen weiteren Weg zum ganzen Satz.
   */
  @Input() titelFokussierbar = false;
  /**
   * Einstieg in die Beitragsseite ueber Titel und Satz, mit Uebergang (Schalter detail_netz):
   * nur fuer Trefferkarten der Suche.
   */
  @Input() einstieg = false;
  /**
   * „n× genutzt“ in der Meta-Zeile. Die Beitragsseite mit Merkmalen schaltet es ab: Dort steht
   * die Nutzung schon als Merkmal, jede Angabe einmal (Gefüllt = tun, 16.12.2026).
   */
  @Input() nutzungZeigen = true;
  /**
   * Beitragsseite mit „Auswertung dieser Antwort“ (Schalter detail_netz, 17.12.2026): Herkünfte und
   * Stil stehen rechts im Zettel, auf der Karte fallen Herkunftszeile und Stil-Chip weg (jede Angabe
   * einmal). Den Namen regelt allein namenStil.
   */
  @Input() angabenRechts = false;
  /**
   * Wie die Meta-Zeile den Namen zeigt („Karte leise, Seite voll“, Sebastian 17.12.2026):
   * 'leise' (Standard; Listen und Suche) nur den Namen klein, ohne „Von:“ (für Screenreader steht
   * es unsichtbar davor), ohne Abzeichen, Teams und Datum. 'voll' (Beitragsseite) den Namen fett,
   * „aus der Community“, Abzeichen, Teams und das Datum lang („14. Dez. 2026“). Den Namen sieht in beiden Fällen
   * nur, wer angemeldet ist (zeigtAutor).
   */
  @Input() namenStil: NamenStil = 'leise';
  private satzZeit?: ReturnType<typeof setTimeout>;

  /** Primaerknopf oder Menueeintrag auf einer Einwurf-Karte. */
  @Output() aktion = new EventEmitter<EinwurfAktion>();
  /** Guete oder Nutzung haben sich an dieser Karte geaendert (Stimme, Kopieren). */
  @Output() kennzahlen = new EventEmitter<KartenKennzahlen>();
  /** Im eigenen Album: "Ändern" angetippt; den Dialog oeffnet die Seite. */
  @Output() aendern = new EventEmitter<KartenDaten>();
  /** Im eigenen Album: "Beitrag löschen" angetippt; Rueckfrage und Loeschen macht die Seite. */
  @Output() loeschen = new EventEmitter<KartenDaten>();
  /** „Passt nicht zu meiner Suche“ im ⋮-Menue angetippt. */
  @Output() unpassend = new EventEmitter<KartenDaten>();

  nutzung: number | null = null;
  /** Aufgeklappt (nur mit aufklappbar). */
  offen = false;
  /** Ziel von aria-controls des Aufklapp-Knopfs; eindeutig, auch wenn ein Beitrag zweimal dasteht. */
  readonly koerperId = `karte-koerper-${naechsteKarte++}`;
  /** Schalter detail_netz: Satz-Tipp und Uebergang zur Beitragsseite. */
  readonly netzAn = inject(FunktionenService).an(DETAIL_NETZ_SCHALTER);
  /** Schalter blockieren: „Person blockieren“ im ⋮-Menü fremder Beiträge. */
  readonly blockierenAn = inject(FunktionenService).an(BLOCKIEREN_SCHALTER);
  /** Nach „Person blockieren“: Diese und die anderen gezeigten Karten der Person verschwinden gleich. */
  private readonly blockiertKarten = inject(BlockiertAusblenden);
  private selbstAusgeblendet = false;
  private angemeldeteId: string | null = null;
  private readonly wirt = inject(ElementRef<HTMLElement>);
  private readonly ausblendenBeobachten = effect(() => {
    this.blockiertKarten.ausgeblendet();
    this.cdr.markForCheck();
  });

  /**
   * Unter seiner eigenen Adresse (Beitragsseite, ansichtVerlinkt aus) bleibt der Beitrag
   * stehen: Wer sie aufruft, will ihn sehen (Glossar „Blockieren“).
   */
  @HostBinding('class.ausgeblendet') get ausgeblendet(): boolean {
    if (!this.ansichtVerlinkt) return false;
    return this.selbstAusgeblendet || (!!this.daten?.id && this.blockiertKarten.ausgeblendet().has(this.daten.id));
  }

  /** Nach dem Blockieren: Fokus weiter (WCAG 2.4.3), dann weg. */
  ausblenden(): void {
    fokusDanach(this.wirt.nativeElement);
    this.selbstAusgeblendet = true;
  }

  /**
   * Gezeigte Karten meldet die Karte an, damit „Person blockieren“ sie mitnehmen kann. Ohne
   * Blick auf Schalter und Anmeldung, die oft erst nach dem Zeichnen kommen: Eigene und
   * anonyme sortiert der Dienst aus.
   */
  private gezeigtMelden(): void {
    const id = !this.vorschau && this.ansichtVerlinkt ? (this.daten?.id ?? null) : null;
    if (id === this.angemeldeteId) return;
    if (this.angemeldeteId) this.blockiertKarten.abmelden(this.angemeldeteId);
    if (id) this.blockiertKarten.anmelden(id);
    this.angemeldeteId = id;
  }
  private readonly uebergang = inject(UebergangService);
  private readonly router = inject(Router);
  @ViewChild('karteElement') private karteElement?: ElementRef<HTMLElement>;
  /** Siegel und Stimm-Zaehler (#427); nach einer Stimme neu geladen. */
  guete: KartenGuete | undefined;
  nutzungAnimiert = false;
  statementOffen = false;
  /** Der gewaehlte Reiter; vorgewaehlt die kuerzeste Fassung, die auf X passt (#641). */
  gewaehlteFassung: Fassung = 'mittel';
  textAufgeklappt = false;
  textGekuerzt = false;

  private textElement?: HTMLElement;
  private stueckeFuer: string | null = null;
  private stuecke: TextStueck[] = [];
  private readonly destroyRef: DestroyRef;
  private beobachter?: ResizeObserver;

  constructor(
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
    private authService: AuthService,
    destroyRef: DestroyRef,
    private injector: Injector,
  ) {
    this.destroyRef = destroyRef;
    // Die Karte steht oft schon, bevor /api/user-info beantwortet ist. Ohne dieses
    // Abonnement blieben die Getter bei dem, was beim ersten Zeichnen galt: kein
    // "Von: Du" am eigenen Beitrag, kein Verwerfen am eigenen Einwurf - und die
    // eigene Kopie zaehlte optimistisch hoch, waehrend das Backend sie verwirft.
    // OnPush zeichnet von sich aus nicht neu, wenn sich nur der Dienst aendert.
    this.authService.userInfo$
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe(() => this.cdr.markForCheck());
  }

  private get istAdmin(): boolean {
    return !!this.authService.getUserInfo()?.isAdmin;
  }

  private get angemeldet(): boolean {
    return !!this.authService.getUserInfo()?.isAuthenticated;
  }

  /**
   * Der eigene Beitrag oder Einwurf. Ohne Anmeldung nie. Ob es der eigene ist, sagt
   * allein das Kennzeichen vom Server (#333, #385); fehlt es, ist es nicht der eigene.
   */
  get istEigen(): boolean {
    return this.angemeldet && this.daten.eigen === true;
  }

  /**
   * „Person blockieren“: angemeldet, fremder Beitrag mit Person dahinter (kein Einwurf, keine
   * Vorschau, kein eigenes Album, kein anonymer Post oder Bild). Ehemalige Personen lehnt der Dienst ab.
   * Nicht für Admins: Sie moderieren und sehen alles, ihre Blockierungen wirken nicht
   * (blockierte_kennungen); die Karte verschwände nur bis zum Neuladen.
   */
  get blockierbar(): boolean {
    return this.blockierenAn() && this.zeigtAutor && !this.istEigen && !this.istAdmin && !this.vorschau && !this.einwurfAngaben &&
      !!this.daten.id && !['post', 'image'].includes(this.daten.typ ?? '');
  }

  /**
   * "N Varianten" (#356): wie viele Beitraege jemand mit diesem als Vorlage
   * angelegt hat, als Link auf ihre Liste. Nicht in der Formular-Vorschau.
   */
  get variantenAnzeige(): string | null {
    const anzahl = this.daten.varianten ?? 0;
    if (this.vorschau || anzahl < 1) {
      return null;
    }
    return anzahl === 1 ? '1 Variante' : `${anzahl} Varianten`;
  }

  /**
   * Wer etwas eingestellt hat, sieht nur, wer angemeldet ist: Ohne Anmeldung steht in
   * der Meta-Zeile allein das Alter.
   */
  get zeigtAutor(): boolean {
    return !this.eigenesAlbum && this.angemeldet && (!!this.daten.autor || !!this.daten.autorName || this.daten.eigen != null);
  }

  /**
   * Das Datum in der Meta-Zeile, als <time> mit datetime: lang („14. Dez. 2026“ statt „vor 1 Tag“)
   * mit namenStil 'voll' (Beitragsseite), kurz („14. Dez.“) klein im Fuß des eigenen Albums
   * (Meine Antworten, Sebastian 17.12.2026). Andere Karten in Listen und Suche und die Karte
   * „gespeichert“ nach dem Absenden zeigen kein Datum („Karte leise, Seite voll“, 17.12.2026).
   */
  get zeigtAlter(): boolean {
    return (this.namenStil === 'voll' || this.eigenesAlbum) && !!this.daten.erstellt;
  }

  /** Die Aktionsleiste; nur die volle Karte hat eine. */
  @ViewChild(KartenAktionenComponent) private aktionen?: KartenAktionenComponent;

  /**
   * „Hinweis geben“ klein am Ende der Meta-Zeile (seit 16.12.2026 statt „Melden“ und „Passt
   * nicht zu meiner Suche“): darin der Meldeweg (Basisfunktion, DSA Art. 16), der einzige an
   * der Karte, ohne Eintrag im ⋮-Menü; für alle sichtbar,
   * auch ohne Anmeldung. In der Zeile, die es schon gibt, statt in einer eigenen
   * (Entscheidung 26.11.). Nur an der vollen Karte mit Leiste, nie in der Vorschau und nie
   * im eigenen Album.
   */
  get meldenSichtbar(): boolean {
    return this.istVoll && !this.vorschau && !this.eigenesAlbum && !!this.daten.id;
  }

  /**
   * Antippen des gelben Platzhalters (P19, Persona-Runde 2): wie "Kopieren", also der
   * Platzhalter-Dialog. Mit der Tastatur bleibt es beim Kopieren-Knopf, der dasselbe tut.
   */
  platzhalterAntippen(): void {
    this.aktionen?.kopieren();
  }

  @ViewChild('textElement')
  set textElementRef(ref: ElementRef<HTMLElement> | undefined) {
    const element = ref?.nativeElement;
    if (element === this.textElement) {
      return;
    }
    this.beobachter?.disconnect();
    this.textElement = element;
    if (element && typeof ResizeObserver !== 'undefined') {
      this.beobachter = new ResizeObserver(() => this.zone.run(() => this.pruefeKuerzung()));
      this.beobachter.observe(element);
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    // Ein anderer Beitrag in derselben Karte (Aussageseite nach dem Blockieren) ist wieder zu sehen
    if (changes['daten'] && changes['daten'].previousValue?.id !== this.daten?.id) {
      this.selbstAusgeblendet = false;
    }
    if (changes['daten'] && this.daten) {
      this.nutzung = this.daten.nutzung;
      this.guete = this.daten.guete;
      this.statementOffen = false;
      // Die Formular-Vorschau bekommt bei jedem Tastendruck neue Daten: dort bleibt die
      // gewaehlte Fassung stehen (anfangs Mittel), sonst spraenge sie beim Tippen auf Kurz.
      if (!this.vorschau || changes['daten'].firstChange) {
        this.gewaehlteFassung = this.vorschau ? 'mittel' : this.vorgewaehlteFassung;
      }
      this.textAufgeklappt = false;
      this.gezeigtMelden();
    }
  }

  ngOnDestroy(): void {
    if (this.angemeldeteId) this.blockiertKarten.abmelden(this.angemeldeteId);
    this.beobachter?.disconnect();
    clearTimeout(this.satzZeit);
  }

  /**
   * Zurueck von der Beitragsseite: Die Karte, von der aus sie geoeffnet wurde, bekommt den
   * Fokus wieder, auf den Titel (eingeklappt auf den Aufklapp-Knopf). Die Suche laedt
   * neu, darum fragt jede neue Karte einmal nach.
   */
  ngAfterViewInit(): void {
    if (!this.einstiegAn) {
      return;
    }
    const von = this.uebergang.rueckFokusNehmen(this.daten.id, this.karteElement?.nativeElement ?? null);
    if (von) {
      const zeit = setTimeout(() => this.fokusZurueck());
      this.destroyRef.onDestroy(() => clearTimeout(zeit));
    }
  }

  /** Einstieg in die Beitragsseite mit Merkmalen und Netz: nur mit Schalter detail_netz. */
  get einstiegAn(): boolean {
    return this.einstieg && this.istVoll && this.ansichtVerlinkt && !this.vorschau && !!this.daten?.id && this.netzAn();
  }

  /**
   * Titel oder Satz angetippt: Die Karte gleitet gleich auf die Beitragsseite.
   * Nicht mit Zusatztaste oder Mittelklick, die oeffnen einen neuen Tab.
   */
  einsteigen(von: Ausloeser, ereignis?: MouseEvent): void {
    if (ereignis && (ereignis.button !== 0 || ereignis.ctrlKey || ereignis.metaKey || ereignis.shiftKey || ereignis.altKey)) {
      return;
    }
    if (this.einstiegAn) {
      this.uebergang.starten(this.daten, von, this.karteElement?.nativeElement ?? null);
    }
  }

  /**
   * Ein Tipp auf den Satz oeffnet die Beitragsseite, wie der Titel; nicht beim Markieren von
   * Text, nicht auf dem Platzhalter (der oeffnet seinen Dialog) und nicht mit Zusatztasten.
   */
  satzAntippen(ereignis: MouseEvent): void {
    clearTimeout(this.satzZeit);
    if (!this.einstiegAn || ereignis.button !== 0 || ereignis.ctrlKey || ereignis.metaKey || ereignis.shiftKey || ereignis.altKey) {
      return;
    }
    // Doppel- und Dreifachklick markieren ein Wort bzw. den Absatz.
    if (ereignis.detail > 1 || (ereignis.target as HTMLElement | null)?.closest?.('.vorlagen-luecke') || this.markiert()) {
      return;
    }
    // Kurz warten: Kommt ein zweiter Klick (Doppelklick zum Markieren), bricht er hier ab.
    this.satzZeit = setTimeout(() => {
      if (this.markiert()) {
        return;
      }
      this.satzOeffnen();
    }, SATZ_WARTEN_MS);
  }

  /**
   * Aufgeklappte Akkordeon-Karte (Trefferseite): Der Titel ist dort der Aufklapp-Knopf, darum
   * nimmt der Satz den Einstieg auch fuer die Tastatur an (role link, Enter).
   */
  get satzAlsLink(): boolean {
    return this.einstiegAn && this.aufklappbar && this.offen;
  }

  satzTaste(ereignis: Event): void {
    if (!this.satzAlsLink || (ereignis.target as HTMLElement | null)?.closest?.('.vorlagen-luecke')) {
      return;
    }
    ereignis.preventDefault();
    this.satzOeffnen();
  }

  private satzOeffnen(): void {
    if (!this.einstiegAn) {
      return;
    }
    this.einsteigen('satz');
    this.router.navigate(this.beitragAdresse);
  }

  private markiert(): boolean {
    return typeof window !== 'undefined' && !!window.getSelection?.()?.toString();
  }

  private fokusZurueck(): void {
    const karte = this.karteElement?.nativeElement;
    const ziel = karte?.querySelector<HTMLElement>('a.titel-link') ?? karte?.querySelector<HTMLElement>('button.aufklapp-knopf');
    if (!ziel) {
      return;
    }
    ziel.focus({ preventScroll: true });
    const lage = ziel.getBoundingClientRect();
    if (lage.top < 0 || lage.bottom > (window.innerHeight || 0)) {
      ziel.scrollIntoView({ block: 'center' });
    }
  }

  get istVoll(): boolean {
    return this.variante === 'voll';
  }


  get istKopf(): boolean {
    return this.variante === 'kopf';
  }

  /** Die Einwurf-Daten: in der Variante einwurf und im Kopf, wenn er aus einem Einwurf kommt. */
  get einwurfAngaben(): EinwurfAngaben | null {
    return this.variante === 'einwurf' || this.variante === 'kopf' ? (this.daten.einwurfAngaben ?? null) : null;
  }

  get kartenKlassen(): string[] {
    const klassen = [`karte--${this.variante}`, `typ-${this.daten.typ ?? 'ohne'}`];
    if (this.einwurfAngaben) {
      klassen.push(`stufe-${this.einwurfAngaben.stufe}`);
    }
    // Fuer die eigenen Leute (#357, Variante D): Rand in Tanne an der ganzen Karte.
    if (this.eigeneLeuteAnzeige) {
      klassen.push('karte--eigene-leute');
    }
    // Im Formular fuellt die Vorschau ihre Spalte statt fester 450 px (#512).
    if (this.vorschau) {
      klassen.push('karte--vorschau');
    }
    if (this.schlicht) {
      klassen.push('karte--schlicht');
    }
    if (this.titelFokussierbar) {
      klassen.push('karte--titel-ganz');
    }
    if (this.zu) {
      klassen.push('karte--zu');
    }
    return klassen;
  }

  /** Eingeklappt: nur Symbol, Titel und Pfeil. */
  get zu(): boolean {
    return this.aufklappbar && !this.offen;
  }

  aufklappenUmschalten(event: Event): void {
    event.stopPropagation();
    this.offen = !this.offen;
  }

  get typName(): string {
    return typLabel(this.daten.typ);
  }

  /** Das gemalte Icon des Typs, wenn es eins gibt; sonst bleibt das Emoji. */
  get typIconArt(): TypIconArt | null {
    return this.daten.typ && TYP_ICON_ARTEN.includes(this.daten.typ) ? (this.daten.typ as TypIconArt) : null;
  }

  get emoji(): string {
    const typEmoji = this.daten.typ ? CONTENT_TYPE_REGISTRY[this.daten.typ]?.emoji : undefined;
    return typEmoji || '📝';
  }

  /**
   * Der eine Griff im Fuss, nach Stufe. Verworfenes bietet keinen an: Ansehen
   * gibt es ohne Beitrag nicht, und Weiterarbeiten steht im ⋮-Menue.
   *
   * Das Zeichen auf dem Knopf ist das der *naechsten* Stufe - es sagt, wohin der
   * Griff fuehrt, nicht wo der Einwurf steht (das zeigt das Band). Ist keiner
   * seiner Beitraege mehr sichtbar, gibt es nichts anzusehen (#507). Ansehen fuehrt
   * auf keine Stufe der Kette weiter und traegt deshalb ein Material-Icon.
   */
  get primaerAktion(): { aktion: EinwurfAktion; wort: string; emoji?: string; icon?: string } | null {
    const stufe = this.einwurfAngaben?.stufe;
    // Braunbrocken: kein Satz, keine Antwort daraus, sondern einer der fünf Wege (im Stapel)
    if (this.istBraun && (stufe === 'offen' || stufe === 'destilliert')) {
      return { aktion: 'wege', wort: 'Was tun?', emoji: '💩' };
    }
    switch (stufe) {
      // Mit Stufen-Bild ohne Zeichen: derselbe Knopf wie auf der Fund-Karte der Startseite; die Stufe
      // zeigt dort schon das Stufen-Bild
      case 'offen':
        return { aktion: 'destillieren', wort: 'In einem Satz sagen', emoji: this.stufenBild ? undefined : KETTEN_ICONS.destillieren };
      case 'destilliert':
        return { aktion: 'ausformulieren', wort: 'Antwort schreiben', emoji: this.stufenBild ? undefined : KETTEN_ICONS.verfassen };
      case 'ausformuliert':
        return this.einwurfAngaben?.beitraege.length
          ? { aktion: 'ansehen', wort: 'Ansehen', icon: 'visibility' }
          : null;
      default:
        return null;
    }
  }

  /**
   * Das Zeichen im Kopfband. Ausformuliertes traegt das Emoji des verknuepften
   * Beitrags - dieselbe Marke, unter der er in Suche und Album steht; die
   * unfertigen Stufen tragen das Icon der Kette.
   */
  get stufenEmoji(): string {
    if (!this.einwurfAngaben) {
      return '';
    }
    if (this.einwurfAngaben.stufe === 'ausformuliert' && this.daten.typ) {
      return CONTENT_TYPE_REGISTRY[this.daten.typ]?.emoji || STUFEN.ausformuliert.emoji;
    }
    return STUFEN[this.einwurfAngaben.stufe].emoji;
  }

  /**
   * Die Stufe im Stufen-Bild: offen = Fund, destilliert = Satz, ausformuliert mit sichtbarem
   * Beitrag = Antwort. Verworfenes und Beiträge, die niemand mehr findet, behalten ihr Zeichen.
   */
  get bildStufe(): Stufe | null {
    const angaben = this.stufenBild && !this.istKopf ? this.einwurfAngaben : null;
    switch (angaben?.stufe) {
      case 'offen':
        return 'fund';
      case 'destilliert':
        return 'satz';
      case 'ausformuliert':
        return angaben.beitragZustand ? null : 'antwort';
      default:
        return null;
    }
  }

  /** Die Art des Fundes für das Kopfband auf Stufe Fund (Fundstück-Feature); ohne Angabe Gold. */
  get fundArt(): FundArt {
    return this.einwurfAngaben?.art === 'braun' ? 'braun' : 'gold';
  }

  /** Ein Braunbrocken: Zitat verdeckt bis „Zeigen“, statt Satz und Antwort die fünf Wege. */
  get istBraun(): boolean {
    return this.fundArt === 'braun';
  }

  /** Ob die Person das Zitat eines Braunbrockens aufgedeckt hat; nur in dieser Karte, nirgends gemerkt. */
  zitatGezeigt = false;

  zitatZeigen(event: Event): void {
    event.stopPropagation();
    this.zitatGezeigt = true;
  }

  get fundWort(): string {
    return FUND_ART_WORT[this.fundArt];
  }

  /**
   * Auf Stufe Fund unter „Gold“: „Mira hat etwas Gutes gefunden“, unter „Mist“: „… hat Mist gefunden“,
   * wie im Kopfband des Stapels; ohne bekannten Einwerfer „Jemand …“ (#385).
   */
  get fundZeile(): string {
    const bekannt = !!this.daten.autor || this.daten.eigen != null;
    return fundZeile(bekannt ? this.autorAnzeige : null, this.fundArt);
  }

  get bildFehlt(): Stufe | null {
    const stufe = this.bildStufe;
    return stufe ? naechsteStufe(stufe) : null;
  }

  /** Für Screenreader nach der Stufe: „Fund, Satz fehlt noch“. */
  get bildZeile(): string {
    const stufe = this.bildStufe;
    return stufe ? stufenZeile(stufe) : '';
  }

  get stufenName(): string {
    if (!this.einwurfAngaben) {
      return '';
    }
    const zustand = this.einwurfAngaben.beitragZustand;
    if (this.einwurfAngaben.stufe === 'ausformuliert' && zustand) {
      return NICHT_SICHTBAR[zustand].name;
    }
    // „Beantwortet: Antwort“ sagte zweimal dasselbe; nur andere Typen nennen sich (Wörterbuch 14.12.2026)
    if (this.einwurfAngaben.stufe === 'ausformuliert' && this.daten.typ && resolveContentType(this.daten.typ) !== 'commentary') {
      return `${STUFEN.ausformuliert.name}: ${typLabel(this.daten.typ)}`;
    }
    return STUFEN[this.einwurfAngaben.stufe].name;
  }

  /**
   * Den Einwerfer nennt die Karte, beim eigenen als "Du" (autorAnzeige) - ausser sie
   * zeigt die Stufe. Nur bei bekanntem Einwerfer: Das Kennzeichen fehlt, wenn niemand
   * Bekanntes einwarf (#385).
   */
  get zeigtEinwerfer(): boolean {
    return (!!this.daten.autor || this.daten.eigen != null) && !this.stufeZeigen;
  }

  /**
   * Im Kopf ueber Typwahl und Formular: wer den Satz geschrieben hat, wenn es ein fremder
   * ist (Zusammen-Review C1, „Mit diesem Satz ausformulieren“ aus #880). Gefunden ueber den
   * Wortlaut unter den Saetzen des Einwurfs; der eigene bleibt ohne Namen, die Zeile zaehlt Hoehe.
   */
  get kopfSatzPerson(): string | null {
    const angaben = this.einwurfAngaben;
    const text = angaben?.kopfSatz?.trim();
    if (!this.istKopf || !text) {
      return null;
    }
    const person = angaben!.saetze.find((satz) => satz.text.trim() === text)?.person ?? null;
    return person && person !== 'du' ? person : null;
  }

  /**
   * Das Band Fund · Satz · Beitrag (Zusammen-Review C1): wie viele Stufen erreicht sind.
   * Verworfenes zeigt keins. Ist kein Beitrag mehr sichtbar, ist die dritte Stufe nicht
   * erreicht - der Kopf sagt dann "Beitrag geloescht" oder "gesperrt". Ein sichtbarer
   * Beitrag gilt als ganze Kette, auch bei Verknuepfungen ohne Satz aus der Zeit vor
   * Fangkorb v2: Der Beitrag ist da, ein offenes "Satz" davor waere irrefuehrend.
   */
  get kettenStand(): KettenStand | null {
    const angaben = this.einwurfAngaben;
    switch (angaben?.stufe) {
      case 'offen':
        return 1;
      case 'destilliert':
        return 2;
      case 'ausformuliert':
        if (!angaben.beitragZustand) {
          return 3;
        }
        return angaben.saetze.length ? 2 : 1;
      default:
        return null;
    }
  }

  get sichtbareSaetze(): EinwurfSatz[] {
    return (this.einwurfAngaben?.saetze ?? []).slice(0, SAETZE_SICHTBAR);
  }

  get weitereSaetze(): number {
    return Math.max((this.einwurfAngaben?.saetze.length ?? 0) - SAETZE_SICHTBAR, 0);
  }

  /** Rechts am Satz: ein Haken je verknuepftem Beitrag, sonst nichts. */
  satzStatus(satz: EinwurfSatz): string {
    if (!satz.beitraege) {
      return '';
    }
    return satz.beitraege === 1 ? '✓' : `✓ ${satz.beitraege}`;
  }

  satzBeschriftung(satz: EinwurfSatz): string {
    if (!satz.beitraege) {
      return 'noch kein Beitrag';
    }
    return satz.beitraege === 1 ? 'mit einem Beitrag verknüpft' : `mit ${satz.beitraege} Beiträgen verknüpft`;
  }

  /**
   * Verwerfen duerfen der Einwerfer und Admins - und nur, solange kein Beitrag
   * dranhaengt. Admins nehmen so Einwuerfe aus dem Fangkorb, um die sich kein
   * Einwerfer mehr kuemmert (toter Link, inaktive Person, kein Einwerfer).
   */
  get darfVerwerfen(): boolean {
    return !!this.einwurfAngaben?.verwerfbar && (this.istEigen || this.istAdmin);
  }

  /**
   * Das ⋮-Menue: alles, was nicht der eine Primaergriff ist.
   *
   * Ausformuliertes und Verworfenes laesst sich weiter destillieren - das Backend
   * erlaubt beides ausdruecklich, ein zweiter Beitrag aus demselben Einwurf ist
   * kein Fehler. „Themen ändern“ steht immer da: Die Themen aendern darf, wer
   * destillieren darf.
   */
  get menueEintraege(): { aktion: EinwurfAktion; wort: string; icon: string }[] {
    const angaben = this.einwurfAngaben;
    if (!angaben) {
      return [];
    }
    const eintraege: { aktion: EinwurfAktion; wort: string; icon: string }[] = [];
    if (angaben.link) {
      eintraege.push({ aktion: 'linkKopieren', wort: 'Link kopieren', icon: 'link' });
    }
    if (angaben.stufe === 'ausformuliert') {
      eintraege.push({ aktion: 'weiterDestillieren', wort: 'Noch einen Satz sagen', icon: 'science' });
    }
    if (angaben.stufe === 'verworfen') {
      eintraege.push({ aktion: 'weiterDestillieren', wort: 'Trotzdem in einem Satz sagen', icon: 'science' });
    }
    // Wie das Destillieren fuer alle Angemeldeten und in jeder Stufe (PUT /rawinput/{id}/themen)
    eintraege.push({ aktion: 'themenAendern', wort: 'Themen ändern', icon: 'sell' });
    // Die Art lässt sich später ändern (Sebastian 17.12.2026), wie Verwerfen nur Einwerfer und Admins
    if (this.darfVerwerfen) {
      eintraege.push({
        aktion: 'artAendern',
        wort: this.istBraun ? 'Doch etwas Gutes' : 'Doch Mist',
        icon: 'swap_horiz',
      });
      eintraege.push({ aktion: 'verwerfen', wort: 'Verwerfen', icon: 'delete_outline' });
    }
    return eintraege;
  }

  get titelAnzeige(): string | null {
    return this.daten.titel;
  }

  /**
   * Die Nutzung in der Meta-Zeile, nicht in der Vorschau: Dort gibt es noch keine (#599).
   * Erst ab NUTZUNG_AB (Maintainer 22.12.2026, vorher ab 1): "0× genutzt" las sich wie "will keiner".
   * Das Album in Meine Beitraege zeigt dem Autor weiter auch "0×".
   */
  get nutzungInMeta(): boolean {
    return this.nutzungZeigen && (this.nutzung ?? 0) >= NUTZUNG_AB && !this.vorschau;
  }

  /** Text des Nutzungs-Badges fuer alle Varianten, "3×"; unbekannt zaehlt als 0. */
  get nutzungAnzeige(): string {
    return `${this.nutzung ?? 0}×`;
  }

  /** Am Kommentar (#357): der Stil als Wort, sonst null. */
  get stilAnzeige(): string | null {
    const stil = this.daten.extra?.stil;
    return stil ? STIL_LABEL[stil] : null;
  }

  /** Der Stil-Chip auf der Karte; auf der Beitragsseite mit Auswertung steht der Stil rechts. */
  get stilAufKarte(): string | null {
    return this.angabenRechts ? null : this.stilAnzeige;
  }

  /** Das Datum lang („14. Dez. 2026“) mit namenStil 'voll' (Beitragsseite), im eigenen Album kurz („14. Dez.“). */
  get datumVoll(): string {
    return this.namenStil !== 'voll' && this.eigenesAlbum ? datumKurz(this.daten.erstellt) : datumLang(this.daten.erstellt);
  }

  /** Die Erklaerung am Stil-Chip (#641), etwa "brückenbauend: holt Unentschiedene ab". */
  get stilErklaerung(): string | null {
    const stil = this.daten.extra?.stil;
    return stil ? `${STIL_LABEL[stil]}: ${STIL_ERKLAERUNG[stil]}` : null;
  }

  /** Die Markierung fuer Beitraege fuer die eigenen Leute; Kommentarspalte ist der Standard und bleibt unmarkiert. */
  get eigeneLeuteAnzeige(): string | null {
    return this.daten.extra?.fuerEigeneLeute ? ZWECK_LABEL.eigene_leute : null;
  }

  get hatKurzOderLang(): boolean {
    return !!(this.daten.extra?.kurz || this.daten.extra?.lang);
  }

  /** Die Reiter der vorhandenen Fassungen; vorgelesen mit Zeichenzahl ("Kurz, 180 Zeichen", #641). */
  get fassungsReiter(): FassungsReiter[] {
    return FASSUNGEN.filter((fassung) => this.fassungsText(fassung)).map((fassung) => {
      const zeichen = this.fassungsText(fassung).length;
      const label = FASSUNG_LABEL[fassung];
      return { fassung, label, zeichen, vorgelesen: `${label}, ${zeichen} Zeichen` };
    });
  }

  /** Die Marke "passt auf Mastodon/Bluesky/X" unter den Reitern, wie im Formular; nur wenn es stimmt, nicht schlank. */
  get passtAufX(): boolean {
    return !this.schlank && !this.schlicht && this.angezeigterText.length > 0 && this.angezeigterText.length <= PLATTFORM_GRENZE;
  }

  /**
   * Vorgewaehlt ist die kuerzeste Fassung, die auf X passt (#641); passt keine, Mittel,
   * der Haupttext. Ohne Kurz und Lang ist das immer Mittel.
   */
  get vorgewaehlteFassung(): Fassung {
    const passend = FASSUNGEN.find((fassung) => {
      const text = this.fassungsText(fassung);
      return text && text.length <= PLATTFORM_GRENZE;
    });
    return passend ?? 'mittel';
  }

  private fassungsText(fassung: Fassung): string {
    if (fassung === 'kurz') {
      return this.daten.extra?.kurz ?? '';
    }
    if (fassung === 'lang') {
      return this.daten.extra?.lang ?? '';
    }
    return this.daten.text ?? '';
  }

  /** Die angezeigte Fassung: die gewaehlte, wenn sie Text hat, sonst Mittel. */
  get angezeigteFassung(): Fassung {
    if (this.gewaehlteFassung === 'kurz' && this.daten.extra?.kurz) {
      return 'kurz';
    }
    if (this.gewaehlteFassung === 'lang' && this.daten.extra?.lang) {
      return 'lang';
    }
    return 'mittel';
  }

  /** „Langer Text kopiert“: welche Fassung, nur wenn es mehrere gibt. */
  get kopiertSatz(): string {
    return this.hatKurzOderLang && this.fassung ? KOPIERT_FASSUNG[this.fassung] : KOPIERT_KURZ;
  }

  /** Die gezaehlte Fassung beim Kopieren; nur der Kommentar hat Fassungen. */
  get fassung(): Fassung | null {
    return this.daten.typ === 'commentary' ? this.angezeigteFassung : null;
  }

  /**
   * Nutzung je Fassung in Meine Beitraege (#355), in der Reihenfolge der Reiter. Was
   * vor der Zaehlung je Fassung genutzt wurde, steht als "ohne Fassung" dabei: Welche
   * Fassung damals kopiert wurde, weiss niemand. Ohne Kurz und Lang gibt es nur Mittel,
   * dann sagt die Zeile nichts, was das Nutzungs-Badge nicht schon sagt. Fassungen mit 0
   * fehlen, und ganz ohne Nutzung fehlt die Leiste: kein „Kurz 0× · Mittel 0× · Lang 0×“
   * (Leerzustände 26.11.).
   */
  get nutzungJeFassung(): NutzungsZeile[] | null {
    const je = this.daten.nutzungJeFassung;
    if (!je || !this.hatKurzOderLang) {
      return null;
    }
    const zeilen = FASSUNGEN.filter((fassung) => (je[fassung]?.nutzung ?? 0) > 0).map((fassung) =>
      nutzungsZeile(FASSUNG_LABEL[fassung], je[fassung]!.nutzung, je[fassung]!.letzte_7_tage),
    );
    const summe = (wert: (zeile: NutzungsZeile) => number) => zeilen.reduce((s, zeile) => s + wert(zeile), 0);
    // Der Rest je Spalte; auch Kopien vor der Zaehlung je Fassung koennen noch in die 7 Tage fallen.
    const ohneFassung = (this.nutzung ?? 0) - summe((zeile) => zeile.nutzung);
    const ohneFassungZuwachs = Math.max(0, (this.daten.nutzungLetzte7Tage ?? 0) - summe((zeile) => zeile.zuwachs));
    const alle = ohneFassung > 0 ? [...zeilen, nutzungsZeile('ohne Fassung', ohneFassung, ohneFassungZuwachs)] : zeilen;
    return alle.length ? alle : null;
  }

  get zeigtQuellen(): boolean {
    return tragtHerkunftsangaben(this.daten.typ);
  }

  get angezeigterText(): string {
    const fassung = this.angezeigteFassung;
    if (fassung === 'kurz') {
      return this.daten.extra!.kurz!;
    }
    if (fassung === 'lang') {
      return this.daten.extra!.lang!;
    }
    return this.daten.text ?? '';
  }

  /** Der angezeigte Text in Stuecken, Platzhalter "[Hier …]" als eigene (#640, R38). */
  get textStueckeAnzeige(): TextStueck[] {
    const text = this.angezeigterText;
    if (text !== this.stueckeFuer) {
      this.stueckeFuer = text;
      this.stuecke = textStuecke(text);
    }
    return this.stuecke;
  }

  /**
   * Suchuebereinstimmung und Antwortqualitaet nur fuer Admins (#640, R39): Fuer
   * Nutzer:innen widersprachen sie dem Siegel, und die Uebereinstimmung lag ueber 100 %.
   */
  get zeigtWerte(): boolean {
    return this.istAdmin && !this.eigenesAlbum;
  }

  /** Der Werte-Aufklapper zur Aussage: nur mit Werten aus der Suche (sonst stuende dort 0 %). */
  get werteZeigen(): boolean {
    return this.zeigtWerte && !this.daten.statement?.ohneWerte;
  }

  /** Im eigenen Album der Knopf "Ändern": nur Kommentar und Hintergrundinfo (#299). */
  get aenderbar(): boolean {
    return istAenderbar(this.daten.typ);
  }

  /** Der Titel fuehrt zur Beitragsseite (#640, R48); nicht auf ihr selbst und nicht in der Vorschau. */
  get titelVerlinkt(): boolean {
    return this.istVoll && this.ansichtVerlinkt && !this.vorschau && !!this.daten.id && !!this.titelAnzeige;
  }

  get beitragAdresse(): string[] {
    return [ROUTES.BEITRAG, this.daten.id];
  }

  /**
   * Was der Knopf "Kopieren" kopiert: den Text der angezeigten Fassung und, wenn die Antwort
   * einen Link als Herkunft hat, darunter „Quelle: <Link>“ (Maintainer 14.12.2026, Befund M4
   * der Persona-Runde). „Nur Text kopieren“ steht dann im ⋮-Menue.
   */
  get kopierText(): string {
    return mitQuelle(this.angezeigterText, this.daten);
  }

  /** Die zweite Variante fuers ⋮-Menue; null ohne Quelle, dann gibt es nur eine. */
  get zweiteKopie(): KopierVariante | null {
    return this.mitQuelleZeile ? { text: this.angezeigterText, wort: 'Nur Text kopieren' } : null;
  }

  /** Tooltip des Knopfs (vorgelesen als Beschreibung): was er kopiert. */
  get kopierHinweis(): string {
    if (this.daten.typ === 'image') {
      return 'Kopiert die Bildunterschrift';
    }
    return this.mitQuelleZeile ? 'Kopiert Text und Quelle' : 'Kopiert den Text';
  }

  private get mitQuelleZeile(): boolean {
    return !!this.angezeigterText && !!quelleZeile(this.daten);
  }

  get kopierBeschriftung(): string {
    if (this.daten.typ === 'image') {
      return 'Bildunterschrift kopieren';
    }
    // Auf der Beitragsseite sagt der Knopf, was er kopiert (Maintainer 22.12.2026)
    return this.daten.typ === 'commentary' && this.namenStil === 'voll' ? 'Antwort kopieren' : 'Kopieren';
  }

  /** Am Handy sichtbar statt des langen Worts (Entscheidung 14.11.); null, wo es kurz genug ist. */
  get kopierKurz(): string | null {
    return this.daten.typ === 'image' ? 'Kopieren' : null;
  }

  /**
   * "Du" am eigenen Beitrag, sonst der Anzeigename ("Anna B."). Ohne Namen steht
   * "Mitglied" da - nie die Kennung: die ist kein Name und gehoert nicht auf die Karte.
   */
  get autorAnzeige(): string {
    if (this.istEigen) {
      return 'Du';
    }
    return this.daten.autorName || 'Mitglied';
  }

  /**
   * Der Vorname für „Danke an Anna“ (Kopier-Moment 01.12.): das erste Wort des
   * Anzeigenamens, nur wo die Karte den Namen ohnehin zeigt und nicht am eigenen Beitrag.
   * Ein Kürzel („A.“) ist kein Vorname, und frei gewählte Namen wie „Grüne Jugend Köln“
   * oder „OV Pankow“ auch nicht (Review #908): nur bei höchstens zwei Wörtern und einem
   * ersten Wort, das nicht ganz in Großbuchstaben steht; sonst „Danke an die Autorin“.
   */
  get autorVorname(): string | null {
    if (!this.zeigtAutor || this.istEigen) {
      return null;
    }
    return vornameFuerDanke(this.daten.autorName);
  }

  /**
   * Das Meilenstein-Abzeichen am Anzeigenamen (#351): Der Server setzt es nur fuer
   * Angemeldete und nur mit Zustimmung der Person; ohne Autorzeile auch kein Abzeichen.
   */
  get autorAbzeichen(): number | null {
    return this.zeigtAutor && this.daten.autorAbzeichen ? this.daten.autorAbzeichen : null;
  }

  /**
   * Teams der aktuellen Saison am Anzeigenamen: Der Server liefert sie nur fuer
   * Angemeldete, nur mit Schalter teams_oeffentlich und Einwilligung der Person. Die
   * ersten TEAMS_AM_NAMEN als leises Motiv (Name im Tooltip und aria-label), der Rest als
   * „+N“; ohne Autorzeile nichts.
   */
  get autorTeams(): TeamAmNamen[] {
    return this.zeigtAutor && this.daten.autorTeams?.length ? this.daten.autorTeams.slice(0, TEAMS_AM_NAMEN) : [];
  }

  /** Ein Team ohne bekanntes Motiv bekommt das allgemeine Gruppen-Symbol. */
  hatMotiv(team: TeamAmNamen): boolean {
    return motivEmoji(team.motiv) !== null || motivBild(team.motiv) !== null;
  }

  /**
   * Antippen zeigt den Teamnamen: Auf Touch-Geräten gibt es kein Hovern, und das Antippen
   * soll nichts an der Karte auslösen. Mit Maus und Tastatur steht der Tooltip schon.
   */
  teamZeigen(tooltip: MatTooltip, ereignis: Event): void {
    ereignis.stopPropagation();
    tooltip.show();
  }

  /** Wie viele Teams nicht als Motiv am Namen stehen („+N“). */
  get weitereTeams(): number {
    return this.zeigtAutor ? Math.max(0, (this.daten.autorTeams?.length ?? 0) - TEAMS_AM_NAMEN) : 0;
  }

  /** Langtext fuer „+N“: wie viele weitere Teams, und welche. */
  weitereTeamsText(): string {
    const weitere = (this.daten.autorTeams ?? []).slice(TEAMS_AM_NAMEN);
    const anzahl = weitere.length === 1 ? 'und 1 weiteres Team' : `und ${weitere.length} weitere Teams`;
    return `${anzahl}: ${weitere.map((t) => t.name).join(', ')}`;
  }

  abzeichenText(anzahl: number): string {
    return anzahl === 1 ? '1 Meilenstein erreicht' : `${anzahl} Meilensteine erreicht`;
  }

  get postHerkunft(): string {
    // Bekannte Plattformen so, wie sie sich selbst schreiben („Instagram“), andere wie gespeichert
    const plattform = this.daten.extra?.plattform;
    const name = PLATTFORMEN.find((eintrag) => eintrag.wert === plattform)?.name ?? plattform;
    return [this.daten.extra?.postAutor, name].filter(Boolean).join(' · ');
  }

  /** Die Quellen ohne doppelte Adressen; Quellen ohne Adresse bleiben alle (Geschwaetzigkeit 09.12.). */
  get quellenAnzeige(): KartenQuelle[] {
    const gesehen = new Set<string>();
    return this.daten.quellen.filter((quelle) => {
      const url = quelle.url?.trim();
      if (!url) {
        return true;
      }
      if (gesehen.has(url)) {
        return false;
      }
      gesehen.add(url);
      return true;
    });
  }

  /** Die Herkunft als Domain ("lfu.bayern.de", #640, R47). */
  quellenDomain(url: string): string {
    return herkunftDomain(url);
  }

  /** Im Tooltip die volle Adresse, mit Beschreibung davor, wenn es eine gibt. */
  quellenTooltip(quelle: KartenQuelle): string {
    return quelle.beschreibung ? `${quelle.beschreibung} – ${quelle.url}` : (quelle.url ?? '');
  }

  /** Eine UUID ohne Adresse zeigt die Vorschau als "Herkunft n" statt als Kennung. */
  quellenName(id: string, index: number): string {
    return /^[0-9a-f-]{36}$/i.test(id) ? `Herkunft ${index + 1}` : id;
  }

  /** Knoepfe auf der Einwurf-Karte melden nur, was gewollt ist - wohin es fuehrt, weiss die Seite. */
  aktionAusloesen(aktion: EinwurfAktion, event?: Event): void {
    event?.stopPropagation();
    this.aktion.emit(aktion);
  }

  statementUmschalten(): void {
    this.statementOffen = !this.statementOffen;
    this.cdr.markForCheck();
  }

  /** Reiter bleiben beim Neuzeichnen erhalten, sonst verloere die Tastatur den Fokus. */
  reiterSchluessel(_: number, reiter: FassungsReiter): Fassung {
    return reiter.fassung;
  }

  fassungWaehlen(fassung: Fassung): void {
    this.gewaehlteFassung = fassung;
    this.textAufgeklappt = false;
    this.cdr.markForCheck();
    requestAnimationFrame(() => this.zone.run(() => this.pruefeKuerzung()));
  }

  textUmschalten(): void {
    this.textAufgeklappt = !this.textAufgeklappt;
    this.cdr.markForCheck();
  }

  /**
   * Nach dem Kopieren eine Nutzung mehr - ausser am eigenen Beitrag: Den zaehlt
   * auch das Backend nicht (api/v1/usage.py), und die Karte soll nicht kurz etwas
   * anderes behaupten als der naechste Seitenaufruf zeigt.
   */
  nutzungHochzaehlen(): void {
    if (this.nutzung === null || this.istEigen) {
      return;
    }
    this.nutzung++;
    this.kennzahlenMelden();
    this.nutzungAnimiert = true;
    setTimeout(() => {
      this.nutzungAnimiert = false;
      this.cdr.markForCheck();
    }, 300);
    this.cdr.markForCheck();
  }

  /** Misst, ob der gekuerzte Text abgeschnitten ist. Aufgeklappt bleibt der Knopf stehen. */
  pruefeKuerzung(): void {
    if (!this.textElement || this.textAufgeklappt) {
      return;
    }
    const gekuerzt = this.textElement.scrollHeight > this.textElement.clientHeight + 1;
    if (gekuerzt !== this.textGekuerzt) {
      this.textGekuerzt = gekuerzt;
      this.cdr.markForCheck();
    }
  }

  readonly GLANZ_TEXT = GLANZ_TEXT;

  /** Glanz am Siegel (#351): der Beitrag hat viel Wirkung; betrifft keine Person, auch fuer Besucher. */
  get glanz(): boolean {
    return hatGlanz(this.nutzung);
  }

  /** Was Screenreader am Siegel hoeren: die Guete, Glanz, und dass sich eine Erklaerung oeffnet. */
  get siegelBeschriftung(): string {
    return `${siegelText(this.guete?.wert ?? null, this.glanz)}. Erklärung öffnen`;
  }

  get erklaerung(): SiegelErklaerung | null {
    return this.guete ? siegelErklaerung(this.guete.wert, this.guete.erfuellt, this.guete.stimmenZaehlen) : null;
  }

  /**
   * Nach einer Stimme Guete und Zaehler frisch vom Server (#427): Steigt die Guete,
   * dreht das Siegel mit Funken hoch. Scheitert das Laden, bleibt die alte Anzeige.
   * Den Dienst holt die Karte erst hier, Karten ohne Abstimmen brauchen ihn nicht.
   */
  gueteNachladen(): void {
    if (this.guete === undefined || this.vorschau) {
      return;
    }
    const id = this.daten.id;
    this.injector
      .get(ContentService)
      .beitragLaden(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (beitrag) => {
          const neu = gueteAus(beitrag);
          if (neu && this.daten.id === id) {
            this.guete = neu;
            this.kennzahlenMelden();
            this.cdr.markForCheck();
          }
        },
        error: () => undefined,
      });
  }

  private kennzahlenMelden(): void {
    this.kennzahlen.emit({ id: this.daten.id, guete: this.guete, nutzung: this.nutzung });
  }
}

const DATUM_LANG = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });

/** „14. Dez. 2026“; ein unlesbares Datum bleibt leer. */
export function datumLang(zeitpunkt: string): string {
  const datum = new Date(zeitpunkt);
  return Number.isNaN(datum.getTime()) ? '' : DATUM_LANG.format(datum);
}

const DATUM_KURZ = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });

/** „14. Dez.“ (im eigenen Album); ein unlesbares Datum bleibt leer. */
export function datumKurz(zeitpunkt: string): string {
  const datum = new Date(zeitpunkt);
  return Number.isNaN(datum.getTime()) ? '' : DATUM_KURZ.format(datum);
}
