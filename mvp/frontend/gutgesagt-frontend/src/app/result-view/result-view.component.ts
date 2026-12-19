import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, ElementRef, Signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { ROUTES } from '../shared/constants/app.constants';
import { Subscription, Observable, Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { SearchService } from '../services/search.service';
import { FunktionenService } from '../services/funktionen.service';
import { PassendesThema, SearchResponse } from '../services/dtos/searchDtos';
import { KartenlisteComponent } from '../beitragskarte/kartenliste.component';
import { SearchComponent } from '../search/search.component';
import { AntwortenOderLiegenLassenComponent } from '../shared/components/antworten-oder-liegen-lassen/antworten-oder-liegen-lassen.component';
import { ANTWORTEN_ODER_LIEGEN_LASSEN } from '../shared/schreibregeln';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ZuDieserAntwortComponent } from './zu-dieser-antwort.component';
import { StateManagementService } from '../services/state-management.service';
import { LoadingSpinnerComponent } from '../shared/components/loading-spinner/loading-spinner.component';
import { ErrorMessageComponent } from '../shared/components/error-message/error-message.component';
import { BreakpointObserver } from '@angular/cdk/layout';
import { FORMULAR_PFAD, aussageParameterMitText, istAussageId } from '../shared/formular-adresse';
import { BaseSearchResult } from '../services/dtos/commonDtos';
import { Thema } from '../services/dtos/themenDtos';
import { ThemenFilterComponent } from '../shared/themen/themen-filter.component';
import { AussageThemenComponent } from '../shared/themen/aussage-themen.component';
import { AussageMitThemenFeld } from '../services/themen.service';
import { NichtDabeiComponent } from '../nicht-dabei/nicht-dabei.component';
import { OftGesuchtComponent } from '../oft-gesucht/oft-gesucht.component';
import { AllesZumThemaComponent } from './alles-zum-thema.component';
import { KartenDaten, KartenKennzahlen, ausSuchergebnis } from '../beitragskarte/karten-daten';
import { StatementSearchResult } from '../services/dtos/statementDtos';
import { TeilenService, sucheLink, suchtextKuerzen } from '../shared/teilen.service';
import {
  AnsichtGruppe,
  ErgebnisGruppe,
  TREFFER_TYPEN,
  TrefferTyp,
  alleTreffer,
  ansichtBauen,
  mitZweiterSpalte,
  anzahlJeTyp,
  anzahlSichtbar,
  besteHervorheben,
  istWeniger,
  nurNaechstbeste,
  OFFENE_WEITERE_DESKTOP,
  aufklappSchluessel,
  aussageSchluessel,
  gruppieren,
} from './ergebnis-gruppen';
import { LadeWiederholung } from '../shared/lade-wiederholung';
import { KampagnenwortService } from '../shared/kampagnenwort.service';
import { NOCHMAL_SUCHEN, suchFehlerText, suchFehlerTitel } from '../services/suchfehler';
import { TESTEINGABE_AUFRUF, TESTEINGABE_BEISPIEL, testeingabeArt, testeingabeText } from '../shared/testeingabe';
import { MatDialog } from '@angular/material/dialog';
import { AuthService } from '../auth/auth.service';
import {
  GezeigteKarte,
  SUCH_RUECKMELDUNG_SCHALTER,
  SuchRueckmeldungKontext,
  gezeigteTreffer,
} from '../such-rueckmeldung/such-rueckmeldung.service';
import { suchRueckmeldungOeffnen } from '../such-rueckmeldung/such-rueckmeldung-dialog.component';

/** Wie viele aehnliche Aussagen die Zeile "Erkannt als" unter "Nicht gemeint?" anbietet. */
const ALTERNATIVEN_ERKANNT = 3;

/** Ob ein Treffer zum Themenfilter passt; ohne Filter passt jeder. */
function passtZuThema(treffer: BaseSearchResult, thema: string | null): boolean {
  return thema === null || (treffer.themen ?? []).some((t) => t.schluessel === thema);
}

/**
 * Die Themen der Treffer, jedes einmal, in der Reihenfolge ihres ersten Auftretens.
 * Nur sie stehen im Filter: Ein Thema ohne Treffer liesse die Seite leer.
 */
export function themenDerTreffer(antwort: SearchResponse): Thema[] {
  const gesehen = new Map<string, Thema>();
  for (const treffer of alleTreffer(antwort)) {
    for (const thema of treffer.themen ?? []) {
      if (!gesehen.has(thema.schluessel)) {
        gesehen.set(thema.schluessel, thema);
      }
    }
  }
  return [...gesehen.values()];
}

/** Die Aussage, als die die Suche verstanden wurde: ID (falls bekannt) und Text. */
export interface ErkannteAussage {
  id: string | null;
  text: string;
}

/**
 * Die erkannte Aussage (#642, R40): die Aussage, ueber die die meisten Treffer
 * gefunden wurden; bei Gleichstand die des Treffers mit dem hoechsten Score. Sie
 * steht im Kopfband ueber den Treffern, ihre Gruppe kommt zuerst. null, wenn kein
 * Treffer ueber eine Aussage kam (nur direkte Treffer) oder die gewaehlte weder den
 * obersten Treffer noch die Mehrheit traegt.
 */
export function erkannteAussage(antwort: SearchResponse): ErkannteAussage | null {
  const je = new Map<string, { aussage: ErkannteAussage; anzahl: number; bester: number }>();
  for (const treffer of alleTreffer(antwort)) {
    const schluessel = aussageSchluessel(treffer);
    if (!schluessel) {
      continue;
    }
    const eintrag = je.get(schluessel);
    if (eintrag) {
      eintrag.anzahl += 1;
      eintrag.bester = Math.max(eintrag.bester, treffer.score ?? 0);
    } else {
      je.set(schluessel, {
        aussage: { id: treffer.statement_id || null, text: treffer.statement_text!.trim() },
        anzahl: 1,
        bester: treffer.score ?? 0,
      });
    }
  }
  let gewaehlt: { aussage: ErkannteAussage; anzahl: number; bester: number } | null = null;
  let mitAussage = 0;
  let hoechster = -Infinity;
  for (const eintrag of je.values()) {
    mitAussage += eintrag.anzahl;
    hoechster = Math.max(hoechster, eintrag.bester);
  }
  for (const eintrag of je.values()) {
    if (
      !gewaehlt ||
      eintrag.anzahl > gewaehlt.anzahl ||
      (eintrag.anzahl === gewaehlt.anzahl && eintrag.bester > gewaehlt.bester)
    ) {
      gewaehlt = eintrag;
    }
  }
  // Nur, wenn das Kopfband fuer die Treffer steht: Die Aussage traegt den obersten
  // Treffer oder die Mehrheit. Verteilt auf viele Aussagen sagte es zu wenig.
  if (!gewaehlt || (gewaehlt.bester < hoechster && gewaehlt.anzahl * 2 <= mitAussage)) {
    return null;
  }
  return gewaehlt.aussage;
}

/**
 * Die erkannte Aussage mit ihren Themen, fuer die Themen an der Zeile "Erkannt als": die
 * Themen traegt jeder ihrer Treffer. null ohne ID (nur Text) und ohne bekannte Themen
 * (null: Nachschlagen gescheitert); ein Zuordnen ersetzte sonst die vorhandenen.
 */
export function erkannteMitThemen(antwort: SearchResponse, erkannt: ErkannteAussage | null): AussageMitThemenFeld | null {
  if (!erkannt || !istAussageId(erkannt.id)) {
    return null;
  }
  const treffer = alleTreffer(antwort).find((t) => t.statement_id === erkannt.id);
  if (!treffer || !Array.isArray(treffer.themen)) {
    return null;
  }
  return { statement_id: erkannt.id, themen: [...treffer.themen] };
}

/** Der Gruppenschluessel der erkannten Aussage (wie aussageSchluessel); null ohne. */
export function erkannterSchluessel(erkannt: ErkannteAussage | null): string | null {
  return erkannt ? erkannt.id || `text:${erkannt.text}` : null;
}

/** Die Suchantwort mit nur den Treffern zum Thema, Zaehler passend dazu. */
export function nachThemaGefiltert(antwort: SearchResponse, thema: string | null): SearchResponse {
  if (thema === null) {
    return antwort;
  }
  const kommentare = (antwort.commentary_search_results ?? []).filter((t) => passtZuThema(t, thema));
  const hintergrund = (antwort.generictext_search_results ?? []).filter((t) => passtZuThema(t, thema));
  const posts = (antwort.post_search_results ?? []).filter((t) => passtZuThema(t, thema));
  const bilder = (antwort.image_search_results ?? []).filter((t) => passtZuThema(t, thema));
  return {
    ...antwort,
    commentary_search_results: kommentare,
    commentary_search_results_count: kommentare.length,
    generictext_search_results: hintergrund,
    generictext_search_results_count: hintergrund.length,
    post_search_results: posts,
    post_search_results_count: posts.length,
    image_search_results: bilder,
    image_search_results_count: bilder.length,
  };
}

/** Merker in `gemeldet` für „Nichts Passendes dabei?“ (keine Beitrags-ID). */
const NICHTS_PASSEND = 'nichts';
/** Ab dieser Breite passt die Datenschutz-Zeile der Suche neben „Beste Antwort“. */
export const HINWEIS_NEBEN_UEBERSCHRIFT = '(min-width: 390px)';

/** So viele Zeichen des Suchtexts nennt der Satz bei Naechstbeste, danach „…“. */
export const SUCHTEXT_NAECHSTBESTE_MAX = 60;

/** Schalter für „Danach wurde schon N-mal gesucht“ (#362), wie im Backend. */
export const NULL_TREFFER_ANZAHL_SCHALTER = 'null_treffer_anzahl';
/** Erst ab dieser Zahl (Jura vorläufig 26.11.; Backend: ANZEIGE_AB). */
export const SCHON_GESUCHT_AB = 3;

/** Längster Suchtext, den die Suche annimmt (Backend: AUSSAGE_MAX_ZEICHEN). */
export const SUCHTEXT_MAX_ZEICHEN = 1000;
export const SUCHTEXT_ZU_LANG = `Der Text ist zu lang für die Suche (höchstens ${SUCHTEXT_MAX_ZEICHEN} Zeichen). Bitte kürze ihn.`;

/**
 * Die Trefferliste, wie man sie verlassen hat (zum Beitrag): Scrollstand und aufgeklappte Bereiche.
 * Der Router rollt nach jedem Wechsel nach oben (app.config.ts); kommt man mit „Zurück“ zur selben
 * Suche, stellt die Ansicht das selbst wieder her, sobald die Treffer da sind.
 */
interface MerkAnsicht {
  url: string;
  y: number;
  aufgeklappt: string[];
  weitereOffen: boolean;
  alternativenOffen: boolean;
}
let merkAnsicht: MerkAnsicht | null = null;

@Component({
  selector: 'app-result-view',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    RouterLink,
    KartenlisteComponent,
    SearchComponent,
    MatButtonModule,
    MatIconModule,
    ZuDieserAntwortComponent,
    LoadingSpinnerComponent,
    ErrorMessageComponent,
    ThemenFilterComponent,
    AussageThemenComponent,
    NichtDabeiComponent,
    OftGesuchtComponent,
    AllesZumThemaComponent,
    AntwortenOderLiegenLassenComponent,
  ],
  templateUrl: './result-view.component.html',
  styleUrls: ['./result-view.component.css'],
})
export class ResultViewComponent implements OnInit, OnDestroy {
  searchQuery$: Observable<string>;
  searchResponse$: Observable<SearchResponse | null>;
  loading$: Observable<boolean>;
  error$: Observable<string | null>;

  searchQuery: string = '';
  private queryParamsSubscription?: Subscription;
  private destroy$ = new Subject<void>();
  /**
   * Neuer Versuch nach einer gescheiterten Suche (0, 408, 429, 5xx), mit wachsendem und
   * gestreutem Abstand: Im vollen Saal sollen nicht alle Geraete gleichzeitig wiederkommen.
   */
  private readonly wiederholung = new LadeWiederholung(this.destroy$, { streuung: 0.3 });
  /** Die laufende Suchanfrage; eine neue Suche beendet die vorige. */
  private suchAbo: Subscription | null = null;
  readonly sucheFehlerTitel = suchFehlerTitel;
  readonly nochmalSuchen = NOCHMAL_SUCHEN;
  /** Summary des Rats unter den Treffern (Review 09.12.2026, Fund 4), Quelle wie Hilfe */
  readonly antwortenOderLiegenLassen = ANTWORTEN_ODER_LIEGEN_LASSEN.frage;

  isMobile: boolean = false;
  private zeileBreitGenug = false;

  // Themenfilter: die Themen der Aussagen, ueber die die Treffer gefunden wurden.
  // `angezeigt` ist die Suchantwort mit nur den Treffern zum aktiven Thema.
  private antwort: SearchResponse | null = null;
  angezeigt: SearchResponse | null = null;
  /** Die Themen im Filter; leer, sobald eine Aussage erkannt ist (filterThemen). */
  themenDerTreffer: Thema[] = [];
  aktivesThema: string | null = null;
  /** "Alles zum Thema" (#754): Themen, zu denen die kurze Eingabe passt, mit ihren Aussagen. */
  passendeThemen: PassendesThema[] = [];
  /** Die Aussagen im Kasten; "Nicht dabei?" und "Oft gesucht" zeigen sie nicht noch einmal. */
  aussagenImKasten: string[] = [];
  bekannteAussagen: string[] = [];
  /** In der Zeile "Erkannt als" (#642, V3); aus allen Treffern, nicht nur denen zum Thema. */
  erkannt: ErkannteAussage | null = null;
  /** Die erkannte Aussage mit ihren Themen, zum Ansehen und Zuordnen (app-aussage-themen). */
  erkannteThemen: AussageMitThemenFeld | null = null;

  // Einmal je Suchantwort und Wahl umgerechnet, nicht im Template: neue Objekte bei
  // jeder Change Detection setzten die Karten zurueck (Kurz/Lang, Aufklapper).
  private gruppen: ErgebnisGruppe[] = [];
  /**
   * Karten je Treffer, einmal je Suchantwort gebaut: Der Themenfilter gruppiert neu,
   * die Karten bleiben dieselben Objekte, und die Beitragskarte setzt Fassung,
   * Aufklapper und Nutzung nicht zurueck (ngOnChanges bei neuen Daten).
   */
  private karten = new WeakMap<BaseSearchResult, KartenDaten>();
  private readonly karteZu = (treffer: BaseSearchResult): KartenDaten => {
    let karte = this.karten.get(treffer);
    if (!karte) {
      karte = ausSuchergebnis(treffer);
      this.karten.set(treffer, karte);
    }
    return karte;
  };
  ansicht: AnsichtGruppe[] = [];
  /** Treffer je Typ, die ohne Aufklappen dastehen. */
  anzahl: Record<TrefferTyp, number> = anzahlJeTyp(null);
  /** Alle Treffer je Typ, auch die weniger passenden: fuer den Leerzustand. */
  private anzahlAlle: Record<TrefferTyp, number> = anzahlJeTyp(null);
  /** Gruppen, die ohne Aufklappen dastehen, und die weniger passenden darunter. */
  hauptGruppen: AnsichtGruppe[] = [];
  /**
   * Genau ein Treffer auf der Seite: dann sind „Beste Antwort“ und die Zahl „1“ nur fuer
   * Screenreader da (Ueberschrift und Fokusziel bleiben; Geschwaetzigkeit 09.12.).
   */
  einzigerTreffer = false;
  weitereGruppen: AnsichtGruppe[] = [];
  weitereAnzahl = 0;
  /**
   * Naechstbeste (GLOSSARY): keine Aussage passte, nur schwache direkte Treffer. Dann
   * keine "Beste Antwort", oben "nichts genau Passendes" mit "Nicht dabei?", die Karten
   * offen im Bereich der weniger passenden.
   */
  naechstbeste = false;
  /**
   * Am Desktop zwei Spalten (Maintainer 18.11.): oben die beste Antwort und "Zu dieser Antwort",
   * darunter die weiteren Karten zu zweit. Immer, wenn es eine beste Antwort gibt; die Spalten
   * macht das CSS ab 1024 px.
   */
  zweispaltig = false;
  /**
   * Desktop ab 1024 px: Dort stehen unter der besten Antwort die naechsten vier offen da
   * (Maintainer 18.11.); am Handy bleibt nur die beste offen.
   */
  desktop = false;
  /** Was die beste Karte nach Stimme oder Kopieren meldet; "Zu dieser Antwort" zieht es nach. */
  besteKennzahlen: KartenKennzahlen | null = null;
  /** "Weitere, weniger passende Treffer" aufgeklappt; jede neue Suche beginnt zu. */
  weitereOffen = false;
  /** Gruppe und Typ, die alle Karten zeigen ("Alle N … zeigen"). */
  private aufgeklappt = new Set<string>();

  /** Aehnliche Aussagen aus "Nicht dabei?", ohne die der Treffer; fuer "Nicht gemeint?". */
  alternativen: StatementSearchResult[] = [];
  /** Was die Ansage waehrend eines Neuversuchs von selbst weiter sagt; sonst leer. */
  private ansageBeimNeuversuch = '';
  /** "Nicht gemeint?" klappt die Alternativen erst auf. */
  alternativenOffen = false;

  /**
   * Der Text der Karte bei einer Testeingabe ("test", "hallo", "hilfe"; GLOSSARY), sonst null.
   * Dann wird nicht gesucht: Die Suche legte den Text sonst als Aussage an.
   */
  testeingabe: string | null = null;
  /**
   * Die aktuelle Suchanfrage ist eine Testeingabe: Treffer, Ladeanzeige und Fehler bleiben weg,
   * auch wenn die Antwort einer vorigen Suche noch spaet eintrifft. Sofort gesetzt, die Karte
   * kommt erst nach dem Zeichnen.
   */
  ohneSuche = false;
  readonly testeingabeAufruf = TESTEINGABE_AUFRUF;
  private readonly funktionen = inject(FunktionenService);
  private readonly kampagnenwort = inject(KampagnenwortService);
  /**
   * Schalter null_treffer_anzahl (Gruppe Spielgefühl), erst gefragt, wenn das Backend eine
   * Zahl schickt: So fragt nicht jede Ergebnisseite GET /api/v1/funktionen. Lädt ohne
   * Neuladen nach (FunktionenService.an).
   */
  private nullTrefferAnzahlAn: Signal<boolean> | null = null;
  readonly testeingabeBeispiel = TESTEINGABE_BEISPIEL;
  private readonly dialog = inject(MatDialog);
  private readonly host = inject(ElementRef);
  /** Not-Aus suche_rueckmeldung, erst gefragt, wenn Treffer dastehen (FunktionenService.an). */
  private suchRueckmeldungSchalter: Signal<boolean> | null = null;
  /**
   * Karten, zu denen diese Suche schon eine Suchrueckmeldung geschickt hat; nur im
   * Arbeitsspeicher der Seite, nicht im Browser gespeichert (Jura 30.11.). Eine neue
   * Suche beginnt leer. "nichts" steht fuer "Nichts Passendes dabei".
   */
  gemeldet: ReadonlySet<string> = new Set();
  /**
   * Sicher ohne Konto: Dann sagt der Bereich ohne Treffer, dass Schreiben ein Konto braucht
   * (P23). Solange der Anmeldestand unbekannt ist (null), false: sonst sähen Angemeldete den
   * Hinweis kurz aufblitzen (Review #943).
   */
  ohneKonto = false;
  /** Sicher angemeldet: erst dann stehen die Wege da, die ein Konto brauchen; unbekannt zählt als ohne. */
  mitKonto = false;
  private readonly authService = inject(AuthService);

  constructor(
    private searchService: SearchService,
    private stateService: StateManagementService,
    private router: Router,
    private route: ActivatedRoute,
    private breakpointObserver: BreakpointObserver,
    private cdr: ChangeDetectorRef,
    private teilenService: TeilenService,
  ) {
    this.searchQuery$ = this.stateService.searchQuery$;
    this.searchResponse$ = this.stateService.searchResults$;
    this.loading$ = this.stateService.loading$;
    this.error$ = this.stateService.error$;
  }

  /** Zuletzt gesehene Scrollhöhe: Beim Abbau der Ansicht hat der Router sie vielleicht schon zurückgesetzt. */
  private letzteY = 0;
  private readonly merkeScroll = (): void => {
    this.letzteY = window.scrollY;
  };
  /** Nur nach „Zurück“ zur selben Suche wird die Ansicht wiederhergestellt. */
  private wiederherstellen: MerkAnsicht | null = null;
  private merkUrl = '';

  ngOnInit(): void {
    window.addEventListener('scroll', this.merkeScroll, { passive: true });
    this.wiederherstellen =
      this.router.getCurrentNavigation?.()?.trigger === 'popstate' && merkAnsicht?.url === this.zielUrl() ? merkAnsicht : null;
    merkAnsicht = null;
    this.authService.userInfo$
      .pipe(takeUntil(this.destroy$))
      .subscribe((info) => {
        this.ohneKonto = !!info && !info.isAuthenticated;
        this.mitKonto = !!info?.isAuthenticated;
        this.cdr.markForCheck();
      });
    this.breakpointObserver.observe(['(max-width: 599px)'])
      .pipe(takeUntil(this.destroy$))
      .subscribe(result => {
        this.isMobile = result.matches;
        this.cdr.markForCheck();
      });

    this.breakpointObserver.observe([HINWEIS_NEBEN_UEBERSCHRIFT])
      .pipe(takeUntil(this.destroy$))
      .subscribe(result => {
        this.zeileBreitGenug = result.matches;
        this.cdr.markForCheck();
      });

    // Wechselt die Breite, baut die Ansicht neu; Aufgeklapptes und Filter bleiben.
    this.breakpointObserver.observe(['(min-width: 1024px)'])
      .pipe(takeUntil(this.destroy$))
      .subscribe(result => {
        if (result.matches !== this.desktop) {
          this.desktop = result.matches;
          this.ansichtAktualisieren();
        }
      });

    this.searchResponse$
      .pipe(takeUntil(this.destroy$))
      .subscribe(response => {
        this.antwort = response;
        this.karten = new WeakMap();
        // Eine neue Suche beginnt zugeklappt.
        this.aufgeklappt.clear();
        this.alternativenOffen = false;
        this.weitereOffen = false;
        const alt = response ? this.wiederherstellen : null;
        if (alt) {
          this.wiederherstellen = null;
          alt.aufgeklappt.forEach((k) => this.aufgeklappt.add(k));
          this.weitereOffen = alt.weitereOffen;
          this.alternativenOffen = alt.alternativenOffen;
          this.nachDemZeichnen(() => this.zurueckRollen(alt.y));
        }
        // Die Alternativen gehoeren zur vorigen Suche; "Nicht dabei?" meldet neu.
        this.alternativen = [];
        this.gemeldet = new Set();
        this.erkannt = response ? erkannteAussage(response) : null;
        this.erkannteThemen = response ? erkannteMitThemen(response, this.erkannt) : null;
        this.themenDerTreffer = this.filterThemen(response);
        this.passendeThemen = response?.passende_themen ?? [];
        this.aussagenImKasten = this.passendeThemen.flatMap((t) => t.aussagen.map((a) => a.statement_id));
        // Nie vorgewaehlt, auch nicht bei "Alles zum Thema": Das versteckte Treffer (15.12.2026)
        this.aktivesThema = null;
        this.anzeigen();
      });

    // Ohne Suchtext kommt man nicht hierher: ohneSuchtextZumStart (#642, R50).
    this.queryParamsSubscription = this.route.queryParams.subscribe(params => {
      this.searchQuery = params['searchQuery'] || '';
      this.merkUrl = this.zielUrl();
      if (this.searchQuery) {
        this.performSearch();
      }
    });
  }

  /**
   * Was der Themenfilter anbietet: nichts, sobald eine Aussage erkannt ist. Alle ihre Antworten
   * tragen ihre Themen, der Filter koennte nur die weniger passenden Treffer verstecken (15.12.2026).
   */
  private filterThemen(antwort: SearchResponse | null): Thema[] {
    return antwort && !this.erkannt ? themenDerTreffer(antwort) : [];
  }

  /** Nach einem Thema filtern; null = alle. */
  nachThemaFiltern(thema: string | null): void {
    this.aktivesThema = thema;
    this.anzeigen();
  }

  /** Gruppen und Zaehler aus der Suchantwort, gefiltert nach dem aktiven Thema. */
  private anzeigen(): void {
    const response = this.antwort ? nachThemaGefiltert(this.antwort, this.aktivesThema) : null;
    this.angezeigt = response;
    this.anzahlAlle = anzahlJeTyp(response);
    this.gruppen = response ? gruppieren(response, erkannterSchluessel(this.erkannt), this.karteZu) : [];
    this.anzahl = anzahlSichtbar(this.gruppen);
    this.naechstbeste = nurNaechstbeste(this.gruppen);
    this.bekannteAktualisieren();
    this.ansichtAktualisieren();
  }

  /**
   * Alle Typen, ohne Typwahl: Die Abschnittstitel tragen die Typen (V3, Designrunde
   * 17.11.). Die beste Antwort steht ganz da, alle anderen Karten eingeklappt.
   */
  private ansichtAktualisieren(): void {
    const offen = this.desktop ? OFFENE_WEITERE_DESKTOP : 0;
    this.ansicht = besteHervorheben(ansichtBauen(this.gruppen, this.aufgeklappt, offen), offen);
    this.hauptGruppen = this.ansicht.filter((g) => !g.weniger);
    this.weitereGruppen = this.ansicht.filter((g) => g.weniger);
    this.weitereAnzahl = this.weitereGruppen.reduce((summe, g) => summe + g.anzahl, 0);
    this.einzigerTreffer = this.ansicht.reduce((summe, g) => summe + g.anzahl, 0) === 1;
    this.zweispaltig = mitZweiterSpalte(this.hauptGruppen[0]);
    this.cdr.markForCheck();
  }

  /** Gruppen und Typen behalten ihre Karten, wenn sich Filter oder Aufklappen aendern. */
  nachGruppe(_index: number, gruppe: AnsichtGruppe): string {
    return gruppe.schluessel;
  }

  nachTyp(_index: number, block: { typ: TrefferTyp }): string {
    return block.typ;
  }

  /**
   * Aussagen, die "Nicht dabei?" nicht noch einmal vorschlaegt: die Aussage der Suche und
   * die der offenen Gruppen. Eingeklappte Aussagen bleiben als Alternative unter
   * "Nicht gemeint?" waehlbar.
   */
  private bekannteAktualisieren(): void {
    const ids = this.gruppen
      .filter((g) => !istWeniger(g, this.gruppen) && g.art !== 'ohne' && !g.schluessel.startsWith('text:'))
      .map((g) => g.schluessel);
    const neu = [
      ...new Set([this.antwort?.statement_id, ...ids, ...this.aussagenImKasten].filter((id): id is string => !!id)),
    ];
    if (neu.join('|') !== this.bekannteAussagen.join('|')) {
      this.bekannteAussagen = neu;
    }
  }

  /**
   * Ohne Treffer: wie oft schon danach gesucht wurde (#362), nur mit dem Schalter und erst
   * ab SCHON_GESUCHT_AB; das Backend prüft beides ebenfalls (Jura vorläufig 26.11.).
   */
  get schonGesuchtAnzahl(): number | null {
    const anzahl = this.antwort?.schon_gesucht_anzahl ?? null;
    if (anzahl === null || anzahl < SCHON_GESUCHT_AB) {
      return null;
    }
    this.nullTrefferAnzahlAn ??= this.funktionen.an(NULL_TREFFER_ANZAHL_SCHALTER);
    return this.nullTrefferAnzahlAn() ? anzahl : null;
  }

  /** Ob "Passt nicht zu meiner Suche" und "Nichts Passendes dabei?" dastehen (Not-Aus). */
  get suchRueckmeldungAn(): boolean {
    this.suchRueckmeldungSchalter ??= this.funktionen.an(SUCH_RUECKMELDUNG_SCHALTER);
    return this.suchRueckmeldungSchalter();
  }

  /**
   * Was die Seite gerade zeigt, fuer die Suchrueckmeldung: Suchtext, erkannte Aussage,
   * Themenfilter und die Karten in ihrer Reihenfolge, je mit Gruppe und Rohscore.
   */
  suchRueckmeldungKontext(markiert: string | null): SuchRueckmeldungKontext {
    const karten: GezeigteKarte[] = [];
    for (const gruppe of [...this.hauptGruppen, ...this.weitereGruppen]) {
      for (const block of gruppe.bloecke) {
        for (const karte of block.karten) {
          karten.push({ id: karte.id, gruppe: gruppe.weniger ? 'weniger' : 'beste' });
        }
      }
    }
    const scores = new Map<string, number>();
    for (const treffer of this.angezeigt ? alleTreffer(this.angezeigt) : []) {
      const id = this.karteZu(treffer).id;
      if (id && !scores.has(id) && typeof treffer.score === 'number') {
        scores.set(id, treffer.score);
      }
    }
    return {
      suchtext: this.searchQuery,
      aussage_id: this.erkannt?.id ?? null,
      aussage_text: this.erkannt?.text ?? null,
      themenfilter: this.aktivesThema,
      gezeigte_treffer: gezeigteTreffer(karten, (id) => scores.get(id)),
      markierter_treffer: markiert,
    };
  }

  /** "Passt nicht zu meiner Suche" an einer Karte, oder ohne Karte "Nichts Passendes dabei?". */
  unpassendMelden(karte: KartenDaten | null): void {
    const suchtext = this.searchQuery;
    suchRueckmeldungOeffnen(this.dialog, this.suchRueckmeldungKontext(karte?.id ?? null))
      .afterClosed()
      .subscribe((gesendet) => {
        const seite = this.host.nativeElement as HTMLElement;
        // Nur fuer dieselbe Suche; eine neue Suche beginnt leer
        if (gesendet && this.searchQuery === suchtext) {
          this.gemeldet = new Set([...this.gemeldet, karte?.id ?? NICHTS_PASSEND]);
          // Der Knopf ist jetzt der Dank (Karte: der Menuepunkt ist weg): Fokus auf den Dank
          this.cdr.detectChanges();
          const dank = karte
            ? Array.from(seite.querySelectorAll<HTMLElement>('[data-gemeldet]')).find((e) => e.dataset['gemeldet'] === karte.id)
            : seite.querySelector<HTMLElement>('.nichts-passend-danke');
          dank?.focus();
        } else if (karte) {
          // Abgebrochen: Der Dialog davor („Hinweis geben“) ist zu; der Fokus geht zurueck auf
          // „Hinweis geben“ der Karte statt auf die Seite
          Array.from(seite.querySelectorAll<HTMLElement>('[data-karte]'))
            .find((e) => e.dataset['karte'] === karte.id)
            ?.querySelector<HTMLElement>('[data-testid="hinweis-geben"]')
            ?.focus();
        }
      });
  }

  get nichtsPassendGemeldet(): boolean {
    return this.gemeldet.has(NICHTS_PASSEND);
  }

  /** Der Suchtext fuer den Satz bei Naechstbeste, gekuerzt am Wortende. */
  get suchtextKurz(): string {
    const kurz = suchtextKuerzen(this.searchQuery, SUCHTEXT_NAECHSTBESTE_MAX);
    const gekuerzt = kurz.length < this.searchQuery.trim().replace(/\s+/g, ' ').length;
    return gekuerzt ? `${kurz.replace(/[\s,;:–-]+$/, '')} …` : kurz;
  }

  /**
   * Was der Screenreader nach der Suche hoert: Zahl der Antworten, "Noch nichts dazu" oder der
   * Fehler. Leer waehrend der Suche, damit auch dieselbe Zahl danach wieder angesagt wird; nur
   * beim Neuversuch von selbst bleibt der Fehler stehen, sonst hoerte man ihn jede Minute neu.
   */
  ansage(laedt: boolean, fehler: string | null): string {
    if (this.ohneSuche) {
      return '';
    }
    if (laedt) {
      return this.ansageBeimNeuversuch;
    }
    if (fehler) {
      return [suchFehlerTitel(fehler), fehler].filter(Boolean).join(': ');
    }
    if (!this.angezeigt) {
      return '';
    }
    if (!this.hatTreffer) {
      return 'Noch nichts dazu';
    }
    if (this.naechstbeste) {
      return 'Nichts genau Passendes gefunden';
    }
    const alle = TREFFER_TYPEN.reduce((summe, typ) => summe + this.anzahl[typ], 0);
    if (this.anzahl.commentary === alle) {
      return alle === 1 ? '1 Antwort gefunden' : `${alle} Antworten gefunden`;
    }
    return `${alle} Treffer gefunden`;
  }

  /** Irgendein Treffer, gleich welchen Typs. */
  get hatTreffer(): boolean {
    return TREFFER_TYPEN.some((typ) => this.anzahlAlle[typ] > 0);
  }

  /**
   * "Alle N … zeigen": den Rest des Typs in dieser Gruppe zeigen und den Fokus auf
   * die erste neue Karte setzen, damit Tastatur und Screenreader dort weiterlesen.
   */
  alleZeigen(gruppe: AnsichtGruppe, typ: TrefferTyp, blockId: string, bisher: number): void {
    this.aufgeklappt.add(aufklappSchluessel(gruppe.schluessel, typ));
    this.ansichtAktualisieren();
    this.cdr.detectChanges();
    const block = document.getElementById(blockId);
    const neue = block?.querySelectorAll('app-beitragskarte')[bisher];
    const ziel =
      neue?.querySelector<HTMLElement>('a.titel-link, button, [tabindex="0"]') ??
      block?.querySelector<HTMLElement>('.typ-ueberschrift');
    ziel?.focus();
  }

  /** Am Handy steht "Nicht gemeint?" unter der besten Antwort statt in der Zeile "Erkannt als" darueber. */
  get nichtGemeintUnten(): boolean {
    return this.isMobile && !!this.erkannt && !!this.hauptGruppen[0]?.bloecke[0]?.beste;
  }

  /** Am Handy steht die Datenschutz-Zeile der Suche neben „Beste Antwort“, wo sie passt und die Ueberschrift zu sehen ist. */
  get hinweisBeiTreffern(): boolean {
    return this.isMobile && this.zeileBreitGenug && !this.einzigerTreffer && !!this.hauptGruppen[0]?.bloecke[0]?.beste;
  }

  /** "Nicht dabei?" hat aehnliche Aussagen geladen; "Nicht gemeint?" bietet die ersten an. */
  alternativenGeladen(aussagen: StatementSearchResult[]): void {
    // Nach der laufenden Pruefung: Die Zeile "Erkannt als" steht im Template vor "Nicht dabei?".
    Promise.resolve().then(() => {
      this.alternativen = aussagen.slice(0, ALTERNATIVEN_ERKANNT);
      this.cdr.markForCheck();
    });
  }

  /**
   * Was geteilt wird, in Link und Text: die erkannte Aussage, nicht der rohe Suchtext.
   * Der kann ein eingefuegter fremder Post samt Namen sein; ohne erkannte Aussage geht
   * er deshalb nur gekuerzt mit (B7, Review zu #675).
   */
  private get geteilteAussage(): string {
    const erkannt = this.erkannt?.text?.trim();
    return erkannt || suchtextKuerzen(this.searchQuery);
  }

  get ergebnisTeilenBeschriftung(): string {
    return `Ergebnis teilen: Antworten auf „${this.geteilteAussage}“`;
  }

  /**
   * "Ergebnis teilen" (B7, docs/VISION.md): der Link auf die Suche nach der
   * erkannten Aussage, ueber das Teilen-Menue, wo das Geraet eines hat, sonst in die Zwischenablage. Zaehlt nicht als Nutzung, es ist keine
   * Karte (VISION: "eine Ergebnisseite teilen ... zaehlt nicht").
   */
  async ergebnisTeilen(): Promise<void> {
    if (!this.searchQuery.trim()) {
      return;
    }
    await this.teilenService.teilen({
      url: sucheLink(this.geteilteAussage),
      text: `Antworten auf: „${this.geteilteAussage}“`,
    });
  }

  /** Wohin die laufende Navigation geht, sonst die aktuelle Adresse. */
  private zielUrl(): string {
    const ziel = this.router.getCurrentNavigation?.()?.finalUrl;
    return ziel ? this.router.serializeUrl(ziel) : this.router.url;
  }

  /** Erst wenn die Treffer im Dokument stehen, sonst ist die Seite noch zu kurz zum Rollen. */
  private nachDemZeichnen(tun: () => void): void {
    setTimeout(() => {
      this.cdr.detectChanges();
      requestAnimationFrame(tun);
    });
  }

  /** Nur wenn niemand inzwischen selbst gescrollt hat. */
  private zurueckRollen(y: number): void {
    if (y > 0 && window.scrollY === 0) {
      window.scrollTo({ top: y, behavior: 'instant' });
    }
  }

  ngOnDestroy(): void {
    window.removeEventListener('scroll', this.merkeScroll);
    if (this.merkUrl && this.hatTreffer && this.zielUrl().startsWith('/beitrag/')) {
      merkAnsicht = {
        url: this.merkUrl,
        y: this.letzteY,
        aufgeklappt: [...this.aufgeklappt],
        weitereOffen: this.weitereOffen,
        alternativenOffen: this.alternativenOffen,
      };
    }
    this.destroy$.next();
    this.destroy$.complete();
    this.queryParamsSubscription?.unsubscribe();
    this.suchAbo?.unsubscribe();
  }

  /**
   * Neue Suche. Die Aussage zur Suchanfrage legt das Backend im Suchaufruf selbst
   * an und liefert ihre ID in der Antwort (statement_id) - die Ansicht ruft dafuer
   * nichts Eigenes mehr auf. Frueher tat sie das ueber /statement/*, und fuer
   * Anonyme endete das mit 401 und einem Sprung auf /login.
   */
  private performSearch(): void {
    // Ein geplanter Neuversuch und eine laufende Anfrage gelten der vorigen Suche; die neue
    // beginnt wieder beim kurzen Abstand (erfolg() setzt den Zaehler zurueck)
    this.wiederholung.erfolg();
    this.suchAbo?.unsubscribe();
    // Ergebnisse und Aussage der vorigen Suche gelten nicht mehr - und zwar ab
    // sofort, nicht erst mit loading=true. Wer in diesem Fenster auf "hinzufuegen"
    // tippt, darf nicht an die alte Aussage antworten.
    this.stateService.neueSucheBeginnen();
    this.testeingabe = null;
    const art = testeingabeArt(this.searchQuery);
    this.ohneSuche = art !== null;
    if (art) {
      // Kein Suchaufruf, also keine Aussage, keine Suche ohne Treffer, keine Luecke.
      this.stateService.setSearchQuery(this.searchQuery);
      this.stateService.setLoading(false);
      const suchtext = this.searchQuery;
      const text = testeingabeText(art);
      // Erst nach dem Zeichnen: Die aria-live-Region steht dann schon und kuendigt die Karte an.
      Promise.resolve().then(() => {
        if (this.searchQuery !== suchtext) {
          return;
        }
        this.testeingabe = text;
        this.cdr.markForCheck();
      });
      return;
    }
    this.fetchSearchResults();
  }

  /** Mehr nimmt der Suchaufruf nicht an (Backend: AUSSAGE_MAX_ZEICHEN); sonst endete es in einem 422 ohne Hinweis. */
  get zuLang(): boolean {
    return [...this.searchQuery].length > SUCHTEXT_MAX_ZEICHEN;
  }

  private fetchSearchResults(ansageBleibt = ''): void {
    // Auch "Erneut versuchen" sucht keine Testeingabe: Der Suchaufruf legte sie als Aussage an.
    if (testeingabeArt(this.searchQuery)) {
      return;
    }
    this.wiederholung.abbrechen();
    this.suchAbo?.unsubscribe();
    if (this.zuLang) {
      this.stateService.setSearchQuery(this.searchQuery);
      this.stateService.setError(SUCHTEXT_ZU_LANG);
      return;
    }
    this.ansageBeimNeuversuch = ansageBleibt;
    // Erster Weg (`k_erster_weg`): die Suche als erster Schritt nach einer Ankunft
    this.kampagnenwort.ersterSchritt('gesucht');
    // Mit Fehler-Rueckruf: Den Fehler zeigt der Kasten (StateManagementService.error$), sonst
    // meldete ihn der globale Fehlerhandler zusaetzlich als Snackbar.
    this.suchAbo = this.searchService.search(this.searchQuery, 10).subscribe({
      next: (antwort) => {
        this.wiederholung.erfolg();
      },
      error: (fehler: unknown) =>
        this.wiederholung.fehlgeschlagen(fehler, () => this.fetchSearchResults(this.ansage(false, suchFehlerText(fehler)))),
    });
  }

  /** „Noch einmal suchen“: sofort, ein geplanter Versuch entfaellt. */
  retrySearch = (): void => {
    this.fetchSearchResults();
  }

  /**
   * Ins Formular des Typs, als Antwort auf die erkannte Aussage, wo es eine mit ID gibt,
   * sonst auf die Aussage der Suche per ID, sonst mit dem Suchtext. Die erkannte zuerst:
   * Legt die Suche eine eigene Aussage an (dieselbe Behauptung in anderen Worten),
   * liefert getById sie Nicht-Admins nicht aus (#436), und die Antwort landete an einer
   * Fast-Dublette statt an der Aussage, die das Kopfband nennt (#680).
   */
  /**
   * Nur einen Link dazu (UX-Review B13): in den Fangkorb einwerfen statt gleich
   * antworten. Besucher fuehrt der Guard zur Anmeldung und danach dorthin.
   */
  zumEinwerfen(): void {
    this.router.navigate([ROUTES.RAW_INPUT]);
  }

  navigateToContribute(typ: 'commentary' | 'generictext'): void {
    const { searchResults, loading } = this.stateService.currentState;
    // Waehrend eine Suche laeuft, stehen noch die Ergebnisse der vorigen im Zustand.
    const erkannt = this.erkannt?.id;
    const ausAntwort = loading
      ? null
      : istAussageId(erkannt)
        ? erkannt
        : istAussageId(searchResults?.statement_id)
          ? searchResults!.statement_id
          : null;
    this.router.navigate([FORMULAR_PFAD[typ]], {
      queryParams: aussageParameterMitText(ausAntwort, this.searchQuery),
    });
  }
}
