import { Component, DestroyRef, ElementRef, Injector, OnInit, ViewChild, afterNextRender, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { Observable, throwError } from 'rxjs';
import { filter, switchMap, take } from 'rxjs/operators';

import { SHARED_IMPORTS } from '../../shared/shared-imports';
import { BeitragskarteComponent } from '../../beitragskarte/beitragskarte.component';
import { KartenDaten, ausAussage } from '../../beitragskarte/karten-daten';
import { BeitragAnsehenService } from '../beitrag-ansehen.service';
import { LoggingService } from '../../services/logging.service';
import { NavigationService } from '../../services/navigation.service';
import { EinwurfService } from '../../services/einwurf.service';
import { VERKNUEPFUNG_FEHLGESCHLAGEN } from '../../services/statement.service';
import { DestillierUebergabeService } from '../../destillieren/destillier-uebergabe.service';
import { NACH_DEM_AUSFORMULIEREN, tabMerken } from '../../fangkorb/fangkorb-filter';
import { FORMULAR_PFAD, FormularTyp } from '../../shared/formular-adresse';
import {
  GespeichertZustand,
  Herkunft,
  SUCHE_PARAM,
  gesuchtAus,
  herkunftAus,
  lueckeZuMomentSatz,
  lueckeZuSatz,
  mitFundMomentGezeigt,
  mitLueckeZuGezeigt,
  vonHierFehltEineAntwort,
} from './gespeichert-adresse';
import { FORTSCHRITT_TAB_PARAM, ROUTES } from '../../shared/constants/app.constants';
import { LUECKE_ZU, LUECKE_ZU_AUSRUF, NAECHSTE_LUECKE } from '../../shared/luecke-texte';
import { EINWURF_PARAM } from '../../destillieren/einwurf-adresse';
import { TeilenService } from '../../shared/teilen.service';
import { AussageMitThemenFeld, ThemenService } from '../../services/themen.service';
import { AussageThemenComponent } from '../../shared/themen/aussage-themen.component';
import { FeierKeimComponent } from '../../shared/feier/feier-keim.component';
import { FeierTonSchalterComponent } from '../../shared/feier/feier-ton-schalter.component';
import { FeierTonService } from '../../shared/feier/feier-ton.service';
import { MeilensteinHinweisService, meilensteinText } from '../../meine-beitraege/meilenstein-hinweis.service';
import { FUND_MOMENT_TITEL, FundZeile, fundKette, fundMomentAnsage } from './fund-moment';
import { AussageBlaseComponent } from '../../shared/aussage-blase/aussage-blase.component';
import { ZeichenComponent } from '../../shared/zeichen/zeichen.component';

/** Beitragstypen, fuer die es die Ergebnisseite gibt. */
export type GespeichertTyp = FormularTyp;

/**
 * Die Saetze der Seite je Typ - der Kommentar, die Hintergrundinfo, der Post, das Bild.
 * „loeschen“ nimmt die Angst, sich mit dem ersten Beitrag zu blamieren (ux-offen P2 P36):
 * Unter „Meine Antworten“ lässt sich jeder eigene Beitrag löschen (#250), Kommentar und
 * Hintergrundinfo auch ändern (AENDERBARE_TYPEN).
 */
const TEXTE: Record<GespeichertTyp, { gespeichert: string; nochEiner: string; nichtLadbar: string; loeschen: string }> = {
  commentary: {
    gespeichert: 'Deine Antwort ist gespeichert.',
    nochEiner: 'Noch eine Antwort',
    nichtLadbar: 'Sie lässt sich gerade nicht anzeigen – unter „Meine Antworten“ findest du sie.',
    loeschen: 'Passt was nicht? Ändern oder löschen kannst du sie jederzeit unter „Meine Antworten“.',
  },
  generictext: {
    gespeichert: 'Deine Hintergrundinfo ist gespeichert.',
    nochEiner: 'Noch eine Hintergrundinfo',
    nichtLadbar: 'Sie lässt sich gerade nicht anzeigen – unter „Meine Antworten“ findest du sie.',
    loeschen: 'Passt was nicht? Ändern oder löschen kannst du sie jederzeit unter „Meine Antworten“.',
  },
  post: {
    gespeichert: 'Dein Post ist gespeichert.',
    nochEiner: 'Noch einen Post',
    nichtLadbar: 'Er lässt sich gerade nicht anzeigen – unter „Meine Antworten“ findest du ihn.',
    loeschen: 'Passt was nicht? Löschen kannst du ihn jederzeit unter „Meine Antworten“.',
  },
  image: {
    gespeichert: 'Dein Bild ist gespeichert.',
    nochEiner: 'Noch ein Bild',
    nichtLadbar: 'Es lässt sich gerade nicht anzeigen – unter „Meine Antworten“ findest du es.',
    loeschen: 'Passt was nicht? Löschen kannst du es jederzeit unter „Meine Antworten“.',
  },
};

/** Die oeffentliche Adresse eines Beitrags (#300). */
export function beitragLink(id: string, origin: string = window.location.origin): string {
  return `${origin}/beitrag/${encodeURIComponent(id)}`;
}

export const EINWURF_NICHT_MIT_NEUEM_VERKNUEPFT =
  'Das Fundstück ließ sich nicht mit dem Beitrag verknüpfen – es steht bei den Fundstücken weiter unter „Antwort schreiben“.';

/**
 * Die Seite nach dem Speichern eines Beitrags (<Formularpfad>/gespeichert/<id>),
 * fuer alle Wege ins Formular.
 *
 * Zeigt den gespeicherten Beitrag, worauf er antwortet, und den naechsten Schritt
 * passend zur Herkunft: aus dem Fangkorb der naechste Einwurf, aus der Suche
 * zurueck zur Anfrage, sonst noch einer. Typ aus den Routendaten, ID und Herkunft
 * aus der Adresse, der Rest aus dem Router-State (nach dem Neuladen weg - dann
 * eben ohne "Antwort auf").
 */
@Component({
  standalone: true,
  selector: 'app-beitrag-gespeichert',
  imports: [
    ZeichenComponent,
    AussageBlaseComponent,
    ...SHARED_IMPORTS,
    CommonModule,
    RouterLink,
    BeitragskarteComponent,
    AussageThemenComponent,
    FeierKeimComponent,
    FeierTonSchalterComponent,
  ],
  templateUrl: './beitrag-gespeichert.component.html',
  styleUrls: ['./beitrag-gespeichert.component.css'],
})
export class BeitragGespeichertComponent implements OnInit {
  private destroyRef = inject(DestroyRef);

  readonly einwurfNichtVerknuepft = EINWURF_NICHT_MIT_NEUEM_VERKNUEPFT;
  readonly lueckeZuTitel = LUECKE_ZU;
  readonly lueckeZuAusruf = LUECKE_ZU_AUSRUF;
  /** „Ton bei Erfolgen“: spielt im großen Moment nur, wenn die Person ihn eingeschaltet hat. */
  private feierTon = inject(FeierTonService);
  private injector = inject(Injector);
  /**
   * Der Beitrag ist eben gespeichert (Router-State aus dem Formular) und der große Moment
   * stand zu ihm noch nicht. Angular gibt den Router-State auch nach dem Neuladen und nach
   * „Zurück“ wieder (aus history.state); dann traegt er den Vermerk lueckeZuGezeigt.
   */
  private readonly lueckeZuFrisch: boolean;
  /**
   * Die Ansage des Satzes im großen Moment, in einer Live-Region, die schon vorher steht;
   * ein Signal, damit das Setzen nach dem Rendern neu zeichnet.
   */
  readonly momentAnsage = signal('');
  /** Der Fokus geht einmal auf die Überschrift des großen Moments. */
  private momentFokussieren = true;
  readonly naechsteLueckeText = NAECHSTE_LUECKE;
  readonly fundMomentTitel = FUND_MOMENT_TITEL;
  /**
   * Fund-Moment (V4, Entscheidung 28.11.2026): Der Beitrag kommt eben aus dem Fangkorb, der
   * Einwurf ist verknuepft, und der Moment stand zu diesem Beitrag noch nicht.
   */
  private readonly fundFrisch: boolean;
  /** Solange der Einwurf fuer den Fund-Moment laedt: weder Quittung noch Moment, kein Springen. */
  fundPruefung = false;
  /** Die Kette des Fund-Moments; null ohne Moment (siehe fundKette). */
  fundZeilen: FundZeile[] | null = null;

  /** „Meilenstein erreicht: …“ als letzte Zeile der Seite, damit keine Snackbar die Seite verdeckt. */
  readonly meilensteinZeile = signal<string | null>(null);
  readonly fortschritt = ROUTES.FORTSCHRITT;
  readonly meilensteinTab = { [FORTSCHRITT_TAB_PARAM]: 'meilensteine' };
  private readonly meilensteinHinweis = inject(MeilensteinHinweisService);

  typ: GespeichertTyp = 'commentary';
  herkunft: Herkunft = 'frei';
  karte: KartenDaten | null = null;
  laedt = true;
  nichtLadbar = false;
  /**
   * Ob der eben ausformulierte Einwurf der eigene ist; null, solange das nicht
   * feststeht. Nur dann fuehrt der zweite Knopf nach "Meine Einwuerfe" (F1 in #511).
   */
  einwurfEigen: boolean | null = null;
  readonly zustand: GespeichertZustand;
  readonly aussageKopf: KartenDaten | null;
  /**
   * Die Themen der Aussage unter ihrem Kopf, aenderbar wie auf der Ergebnisseite: So laesst
   * sich gleich nachtragen, was beim Speichern nicht galt (themenHinweis). Null, solange sie
   * laden oder wenn das Nachsehen scheiterte.
   */
  aussageThemen: AussageMitThemenFeld | null = null;
  private themenService = inject(ThemenService);
  /** Die ID aus der Adresse, fuer "Teilen". */
  private beitragId = '';
  /** Die gespeicherte Karte selbst: "Teilen" nimmt ihre gewaehlte Fassung (P03, Persona-Runde 2). */
  @ViewChild('gespeichertKarte', { read: BeitragskarteComponent }) private karteAnsicht?: BeitragskarteComponent;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private beitragAnsehen: BeitragAnsehenService,
    private navigationService: NavigationService,
    private uebergabe: DestillierUebergabeService,
    private einwurfService: EinwurfService,
    private logger: LoggingService,
    private teilenService: TeilenService,
  ) {
    // Der State haengt an der laufenden Navigation; nach dem Neuladen gibt es keinen.
    this.zustand = (this.router.getCurrentNavigation()?.extras.state as GespeichertZustand | undefined) ?? {};
    // Schon hier, nicht erst in ngOnInit: lueckeZu haengt am Typ.
    this.typ = this.route.snapshot.data?.['typ'] ?? 'commentary';
    this.lueckeZuFrisch = this.zustand.verknuepft === true && this.zustand.lueckeZuGezeigt !== true;
    if (this.lueckeZuFrisch && this.lueckeZu) {
      this.momentVermerken(mitLueckeZuGezeigt);
    }
    this.fundFrisch =
      herkunftAus(this.route.snapshot.queryParamMap) === 'fangkorb' &&
      this.zustand.einwurfVerknuepft === true &&
      this.zustand.fundMomentGezeigt !== true;
    if (this.fundFrisch) {
      this.fundPruefung = true;
      this.momentVermerken(mitFundMomentGezeigt);
    }
    const aussage = this.zustand.aussage;
    // Nicht verknuepft: keine "Antwort auf"-Karte - der Hinweis nennt die Aussage.
    this.aussageKopf =
      aussage?.text && this.zustand.verknuepft !== false ? ausAussage(aussage.id, aussage.text) : null;
    const aussageId = this.aussageKopf ? aussage?.id : undefined;
    if (aussageId) {
      this.themenService
        .vonAussage(aussageId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (themen) => (this.aussageThemen = { statement_id: aussageId, themen }),
          error: () => (this.aussageThemen = null),
        });
    }
  }

  /** Hinweis, wenn nicht verknuepft werden konnte - mit der Aussage im Text, sofern bekannt. */
  get verknuepfungFehlgeschlagen(): string {
    const text = this.zustand.aussage?.text;
    return text
      ? `Dein Beitrag ist gespeichert, konnte aber nicht mit „${text}“ verknüpft werden.`
      : VERKNUEPFUNG_FEHLGESCHLAGEN;
  }

  get texte() {
    return TEXTE[this.typ];
  }

  private get einwurfId(): string | null {
    return this.route.snapshot.queryParamMap.get(EINWURF_PARAM);
  }

  ngOnInit(): void {
    this.typ = this.route.snapshot.data['typ'] ?? 'commentary';
    this.herkunft = herkunftAus(this.route.snapshot.queryParamMap);
    this.route.paramMap
      .pipe(
        switchMap((params) => {
          this.laedt = true;
          this.nichtLadbar = false;
          this.beitragId = params.get('id') ?? '';
          return this.laden(this.beitragId);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (karte) => {
          this.karte = karte;
          this.laedt = false;
        },
        error: (error) => {
          this.logger.warn('Gespeicherter Beitrag nicht ladbar', error);
          this.laedt = false;
          this.nichtLadbar = true;
        },
      });
    // Nach der ID: Der Fund-Moment sucht die Verknuepfung mit genau diesem Beitrag.
    this.eigenenEinwurfPruefen();
    this.meilensteineNennen();
  }

  /**
   * Speichern und Verknüpfen sind hier fertig: neue Meilensteine nennen und erst dann merken. Geht
   * die Person vor der Antwort weiter, nennt sie der Hinweis auf der nächsten Seite.
   */
  private meilensteineNennen(): void {
    let beantwortet = false;
    this.destroyRef.onDestroy(() => {
      if (!beantwortet) {
        this.meilensteinHinweis.pruefen();
      }
    });
    this.meilensteinHinweis
      .neueErreichte()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((neu) => {
        beantwortet = true;
        if (neu.length) {
          this.meilensteinZeile.set(meilensteinText(neu));
          this.meilensteinHinweis.merken(neu);
        }
      });
  }

  /** Fangkorb: der naechste Einwurf zum Ausformulieren; ist keiner mehr da, "Hier wartet gerade nichts". */
  naechsterEinwurf(): void {
    this.uebergabe.zumNaechstenAusformulieren(this.einwurfId ?? '');
  }

  /**
   * Ausformuliertes liegt in keiner Arbeitsliste des Fangkorbs; ein eigener Einwurf
   * steht danach unter "Meine Einwuerfe" (#508). Dorthin fuehrt der Knopf aber nur,
   * wenn der Einwurf sicher der eigene ist: Fremde stehen dort nie (F1 in #511).
   */
  get zuMeinenEinwuerfen(): boolean {
    return this.einwurfEigen === true;
  }

  zuMeinenEinwuerfenGehen(): void {
    this.navigationService.navigateToMeineEinwuerfe();
  }

  /**
   * Bei einem fremden Einwurf, solange unklar ist, wessen er ist, und wenn die
   * Verknuepfung gescheitert ist (dann ist er noch destilliert): in den Fangkorb, in
   * die Arbeitsliste, aus der der Einwurf kam.
   */
  zumFangkorb(): void {
    tabMerken(NACH_DEM_AUSFORMULIEREN);
    this.router.navigate(['/fangkorb']);
  }

  zurueckZurSuche(): void {
    const suche = this.route.snapshot.queryParamMap.get(SUCHE_PARAM);
    if (suche) {
      this.navigationService.navigateToResult(suche);
      return;
    }
    this.router.navigate(['/search']);
  }

  /**
   * "Luecke zu" (Nutzerfuehrung 13.11.): Der Beitrag beantwortet eine Aussage aus "Hier
   * fehlt eine Antwort". Das ist der staerkste Wirkungsmoment, deshalb statt des
   * allgemeinen Satzes die Nachfrage und als Hauptknopf die naechste Luecke. Nicht,
   * wenn die Verknuepfung mit der Aussage gescheitert ist: Dann ist die Luecke offen.
   */
  get lueckeZu(): boolean {
    return (
      this.typ === 'commentary' &&
      vonHierFehltEineAntwort(this.route.snapshot.queryParamMap) &&
      this.zustand.verknuepft !== false
    );
  }

  get lueckeZuSatz(): string {
    return lueckeZuSatz(gesuchtAus(this.route.snapshot.queryParamMap));
  }

  /**
   * „Lücke zu!“ als großer Moment (#787, Basisfunktion seit dem Schalter-Umbau 27.11.):
   * einmal je Antwort, direkt nach dem Speichern. Nach dem Neuladen oder „Zurück“ traegt
   * der Router-State den Vermerk; dann steht der kleine Satz.
   */
  get lueckeZuGross(): boolean {
    return this.lueckeZu && this.lueckeZuFrisch;
  }

  get lueckeZuMomentSatz(): string {
    return lueckeZuMomentSatz(gesuchtAus(this.route.snapshot.queryParamMap));
  }

  /**
   * Erscheint der große Moment, geht der Fokus einmal auf seine Überschrift, und der Ton
   * spielt, wenn die Person ihn eingeschaltet hat (sonst bleibt es still).
   */
  @ViewChild('lueckeZuMomentTitel')
  set lueckeZuMomentTitel(el: ElementRef<HTMLElement> | undefined) {
    if (el && this.momentFokussieren) {
      this.momentFokussieren = false;
      afterNextRender(
        () => {
          // Nicht wegziehen, wenn die Person den Fokus schon woanders hat
          const aktiv = document.activeElement;
          if (!aktiv || aktiv === document.body) {
            el.nativeElement.focus();
          }
          this.momentAnsage.set(this.lueckeZuMomentSatz);
          this.feierTon.spielen();
        },
        { injector: this.injector },
      );
    }
  }

  /** Der Fund-Moment steht: Beitrag aus einem destillierten Satz, eben gespeichert. */
  get fundMomentGross(): boolean {
    return this.fundZeilen !== null && !this.lueckeZuGross;
  }

  /**
   * Wie bei „Lücke zu!“: Der Fokus geht einmal auf die Überschrift, die Live-Region sagt
   * Überschrift und Kette an. Ohne Ton (Entscheidung 28.11.2026).
   */
  @ViewChild('fundMomentUeberschrift')
  set fundMomentUeberschrift(el: ElementRef<HTMLElement> | undefined) {
    const zeilen = this.fundZeilen;
    if (el && zeilen && this.momentFokussieren) {
      this.momentFokussieren = false;
      afterNextRender(
        () => {
          const aktiv = document.activeElement;
          if (!aktiv || aktiv === document.body) {
            el.nativeElement.focus();
          }
          this.momentAnsage.set(fundMomentAnsage(zeilen));
        },
        { injector: this.injector },
      );
    }
  }

  naechsteLuecke(): void {
    this.router.navigate([ROUTES.HIER_FEHLT_EINE_ANTWORT]);
  }

  nochEiner(): void {
    this.router.navigate([FORMULAR_PFAD[this.typ]]);
  }

  /**
   * "Zur Aussage" nur mit Aussage, und nicht, wenn "Zurueck zur Suche" schon genau
   * dorthin fuehrt.
   */
  get zurAussageZeigen(): boolean {
    if (!this.aussageKopf) {
      return false;
    }
    const suche = this.route.snapshot.queryParamMap.get(SUCHE_PARAM)?.trim();
    return !(this.herkunft === 'suche' && suche && suche === this.zustand.aussage?.text.trim());
  }

  /** Die Suche nach der Aussage: dort stehen alle Antworten auf sie (#617). */
  zurAussage(): void {
    const text = this.zustand.aussage?.text;
    if (text) {
      this.navigationService.navigateToResult(text);
    }
  }

  /**
   * Den eigenen neuen Beitrag teilen (B7, vorher "Link kopieren", #617): das
   * Teilen-Menue, wo das Geraet eines hat, mit Text und Link auf die Beitragsseite (/beitrag/:id, oeffentlich),
   * sonst der Link in die Zwischenablage. Keine Nutzung: Es ist der eigene Beitrag.
   * Der Text ist der, den auch „Teilen“ im ⋮-Menü der Karte schickt: die gewaehlte Fassung
   * (P03, Persona-Runde 2), nicht immer Mittel.
   */
  async teilen(): Promise<void> {
    if (!this.beitragId) {
      return;
    }
    await this.teilenService.teilen({
      url: beitragLink(this.beitragId),
      text: this.karteAnsicht?.kopierText || this.karte?.text || undefined,
      titel: this.karteAnsicht?.titelAnzeige?.trim() || this.karte?.titel || undefined,
    });
  }

  /**
   * Vermerkt einen großen Moment im Verlaufseintrag dieser Seite (mitLueckeZuGezeigt,
   * mitFundMomentGezeigt). Der Vermerk erst nach dem Ende der Navigation: Vorher gehoert
   * der Eintrag womoeglich noch der vorigen Seite.
   */
  private momentVermerken(vermerk: (state: unknown) => Record<string, unknown>): void {
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        try {
          window.history.replaceState(vermerk(window.history.state), '');
        } catch (error) {
          this.logger.warn('Vermerk zum großen Moment nicht gesetzt', error);
        }
      });
  }

  /**
   * Wessen Einwurf es ist, sagt nur der Server (Kennzeichen, #385). Gefragt wird nur,
   * wenn die Verknuepfung geklappt hat; laesst er sich nicht laden, bleibt es beim
   * Fangkorb.
   */
  private eigenenEinwurfPruefen(): void {
    const einwurfId = this.einwurfId;
    if (this.herkunft !== 'fangkorb' || !einwurfId || this.zustand.einwurfVerknuepft === false) {
      this.fundPruefung = false;
      return;
    }
    this.einwurfService
      .einwurfLaden(einwurfId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (einwurf) => {
          this.einwurfEigen = einwurf.ist_eigener_einwurf === true;
          if (this.fundFrisch) {
            this.fundZeilen = fundKette(einwurf, this.beitragId);
          }
          this.fundPruefung = false;
        },
        error: (error) => {
          this.logger.warn('Einwurf nach dem Ausformulieren nicht ladbar', error);
          this.fundPruefung = false;
        },
      });
  }

  private laden(id: string): Observable<KartenDaten> {
    return this.beitragAnsehen.karteLaden(id, this.typ) ?? throwError(() => new Error(`Typ ${this.typ} nicht ladbar`));
  }
}
