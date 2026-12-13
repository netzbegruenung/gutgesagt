import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, inject } from '@angular/core';
import { Observable, Subject, of } from 'rxjs';
import { catchError, map, switchMap, take, takeUntil } from 'rxjs/operators';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AlleMeineBeitraege } from '../services/meine-beitraege.service';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MEINE_TAB_PARAM } from '../services/navigation.service';
import { MeineBeitraegeService } from '../services/meine-beitraege.service';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Meilenstein, UsageTrackingService } from '../services/usage-tracking.service';
import { BeitragVerwaltenService } from '../beitragskarte/beitrag-verwalten.service';
import { KartenDaten } from '../beitragskarte/karten-daten';
import { MeineEinwuerfeComponent } from './meine-einwuerfe.component';
import { SperrnachrichtenComponent } from './sperrnachrichten.component';
import { BlockiertListeComponent } from './blockiert-liste.component';
import { SpielgefuehlService, SpielgefuehlStand, punkteWirksam } from '../services/spielgefuehl.service';
import { RanglisteService } from '../services/rangliste.service';
import { FortschrittStandService } from '../fortschritt/fortschritt-navigation';
import { EINWILLIGUNG_PFAD } from '../services/art9-einwilligung.service';
import { MatIconModule } from '@angular/material/icon';
import { MEINE_TEAMS_TITEL } from '../shared/team-texte';
import { tabMitTasteWaehlen } from '../shared/tab-tasten';
import { MatButtonModule } from '@angular/material/button';
import { MEINE_REITER_TITEL, ROUTES } from '../shared/constants/app.constants';
import { StatementService } from '../services/statement.service';
import { UnbeantworteteAussage } from '../services/dtos/statementDtos';
import { beantwortenParamsJeAussage } from '../hier-fehlt-eine-antwort/hier-fehlt-eine-antwort.component';
import { FORMULAR_PFAD } from '../shared/formular-adresse';
import { AussagekarteComponent } from '../shared/aussagekarte/aussagekarte.component';
import { MeineAussagenComponent } from './meine-aussagen.component';
import { AlbumComponent } from './album/album.component';
import { GemerktComponent } from './gemerkt.component';
import { ZuletztGenutztComponent } from './zuletzt-genutzt.component';
import { MerklisteService } from '../services/merkliste.service';
import { FunktionenService } from '../services/funktionen.service';
import { HAEPPCHEN_SCHALTER } from '../services/haeppchen.service';
import { HAEPPCHEN_GERAET } from '../shared/geraetespeicher-schalter';
import { SpickzettelReiterComponent } from './spickzettel-reiter.component';
import { AlbumEintrag, albumEintrag, naechsterMeilenstein } from './album/album';
import { AlsAppHinweisComponent } from '../rundgang/als-app-hinweis.component';

/** So viele unbeantwortete Aussagen zeigt der leere Zustand als ersten Schritt (#645). */
export const ERSTE_SCHRITTE = 3;

/**
 * Die Tabs: eigene Beitraege, "Meine Einwuerfe" und, je mit Schalter, "Meine Aussagen"
 * (#760), die Merkliste (#758) und der Spickzettel (ADR 0007).
 */
export type MeineTab = 'beitraege' | 'einwuerfe' | 'aussagen' | 'gemerkt' | 'spickzettel';

/**
 * name: voller Name für Screenreader und Seitentitel; kurz: sichtbar, damit alle Reiter auch
 * bei 360 px ganz zu sehen sind (Sebastian 01.12.: „Meine Aus…“ abgeschnitten).
 */
export interface MeinReiter {
  wert: MeineTab;
  name: string;
  kurz: string;
}

export const MEINE_TABS: ReadonlyArray<MeinReiter> = [
  { wert: 'beitraege', name: MEINE_REITER_TITEL.beitraege, kurz: 'Antworten' },
  { wert: 'einwuerfe', name: MEINE_REITER_TITEL.einwuerfe, kurz: 'Fundstücke' },
  { wert: 'aussagen', name: MEINE_REITER_TITEL.aussagen, kurz: 'Aussagen' },
  /** Die Merkliste (#758); nur mit eingeschaltetem Schalter. */
  { wert: 'gemerkt', name: MEINE_REITER_TITEL.gemerkt, kurz: 'Gemerkt' },
  /** Die Regeln aus den Häppchen (ADR 0007); nur mit Schalter haeppchen und Speicher im Browser. */
  { wert: 'spickzettel', name: MEINE_REITER_TITEL.spickzettel, kurz: 'Spick\u00ADzettel' },
];

/**
 * Meine Beitraege als Album nach Thema (Variante A, Sebastian und Aila 20.11.; app-album):
 * alle eigenen Beitraege auf einmal, als volle Karten in Abschnitten je Thema, oben der
 * Deckel mit Zahlen und Wirkungssatz, darueber eine Suche ueber die eigenen Beitraege.
 * Aendern und Loeschen gehen direkt an der Karte; danach laedt die Liste still nach,
 * aufgeklappte Abschnitte bleiben offen.
 *
 * Der zweite Tab ist "Meine Einwuerfe" (app-meine-einwuerfe): was aus den eigenen
 * Einwuerfen geworden ist. Er laedt erst beim ersten Oeffnen.
 */
@Component({
  selector: 'app-meine-beitraege',
  standalone: true,
  imports: [
    CommonModule,
    MatProgressSpinnerModule,
    MatButtonModule,
    RouterLink,
    AlbumComponent,
    MeineEinwuerfeComponent,
    MeineAussagenComponent,
    MatIconModule,
    SperrnachrichtenComponent,
    BlockiertListeComponent,
    AussagekarteComponent,
    GemerktComponent,
    SpickzettelReiterComponent,
    ZuletztGenutztComponent,
    AlsAppHinweisComponent
  ],
  templateUrl: './meine-beitraege.component.html',
  styleUrls: ['../shared/tabs.css', '../shared/aussagekarte/aussagekarten.scss', './meine-beitraege.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeineBeitraegeComponent implements OnInit, OnDestroy {
  private readonly merkliste = inject(MerklisteService);
  private readonly funktionen = inject(FunktionenService);
  private readonly haeppchenGeraet = inject(HAEPPCHEN_GERAET);
  private readonly spielgefuehl = inject(SpielgefuehlService);
  private readonly fortschritt = inject(FortschrittStandService);
  /** Der Weg zu „Meine Teams“ auf „Fortschritt“; immer da (Jura 01.12.2026, Team-Aufklapper). */
  readonly meineTeamsTitel = MEINE_TEAMS_TITEL;
  readonly teamsReiter = { tab: 'teams' };
  private readonly rangliste = inject(RanglisteService);
  tab: MeineTab = 'beitraege';
  /** Ab dem ersten Oeffnen bleibt der Merkliste-Tab stehen. */
  gemerktGeoeffnet = false;
  /** Ab dem ersten Oeffnen bleibt der Spickzettel-Tab stehen. */
  spickzettelGeoeffnet = false;
  /** Ab dem ersten Oeffnen bleibt der Einwurf-Tab stehen, damit Wechseln nicht neu laedt. */
  einwuerfeGeoeffnet = false;
  aussagenGeoeffnet = false;
  /**
   * "Meine Aussagen" gibt es nur mit dem Schalter antworten_hinweis (#760): Der Besuch beim
   * App-Start sagt es (antworten_auf_eigene_aussagen ist dann eine Zahl), ohne eigenen Abruf.
   */
  aussagenAn = false;

  /** "Meine Aussagen" aus der Adresse (Kachel): erst gewaehlt, wenn der Besuch den Schalter bestaetigt. */
  private aussagenGewuenscht = false;
  eintraege: AlbumEintrag[] = [];
  private destroy$ = new Subject<void>();
  /** Nur beim ersten Laden; danach laedt die Liste still nach und bleibt stehen. */
  isLoading = true;
  ladefehler = false;
  /** Der naechste offene Meilenstein fuer den Deckel; null ohne Meilensteine. */
  naechsterMeilenstein: Meilenstein | null = null;
  /** Ohne eigene Beitraege: die ersten unbeantworteten Aussagen aus "Hier fehlt eine Antwort" (#645). */
  unbeantworteteAussagen: UnbeantworteteAussage[] = [];
  readonly kommentarFormular = FORMULAR_PFAD.commentary;
  readonly hierFehltEineAntwortPfad = ROUTES.HIER_FEHLT_EINE_ANTWORT;
  readonly beantwortenParams = beantwortenParamsJeAussage();
  /** Ziel der Punkte-Kachel und der Einladung zum Spielgefühl (Sebastian 01.12.). */
  readonly fortschrittPfad = ROUTES.FORTSCHRITT;
  readonly einstellungenPfad = EINWILLIGUNG_PFAD;
  /** Spielgefühl-Stand: undefined unbekannt, null Schalter aus (bisheriges Modell). */
  private spielgefuehlStand: SpielgefuehlStand | null | undefined = undefined;
  /** Punkte gesamt für die Kachel im Deckel; null, solange sie nicht zählen. */
  punkte: number | null = null;
  /** Eigener Platz in der Rangliste, nur bei Stufe „Rangliste“ und sichtbarer Liste. */
  platz: number | null = null;
  private platzGeladen = false;

  constructor(
    private meineBeitraegeService: MeineBeitraegeService,
    private router: Router,
    private route: ActivatedRoute,
    private usageTrackingService: UsageTrackingService,
    private cdr: ChangeDetectorRef,
    private statementService: StatementService,
    private verwalten: BeitragVerwaltenService,
    private snackBar: MatSnackBar,
  ) { }

  /** Ob der Schalter der Merkliste an ist (#758). */
  get gemerktAn(): boolean {
    return this.merkliste.an();
  }

  /**
   * Ob es den Reiter „Spickzettel“ gibt: Schalter haeppchen an und der Speicher im Browser
   * nicht per Not-Aus aus (HAEPPCHEN_GERAET), denn nur dort stehen die Regeln.
   */
  get spickzettelAn(): boolean {
    return this.haeppchenGeraet && this.funktionen.an(HAEPPCHEN_SCHALTER)();
  }

  /** Die Tabs; „Meine Aussagen“, „Gemerkt“ und „Spickzettel“ nur, solange ihr Schalter an ist. */
  get tabs(): ReadonlyArray<MeinReiter> {
    return MEINE_TABS.filter(
      (eintrag) =>
        (eintrag.wert !== 'aussagen' || this.aussagenAn) &&
        (eintrag.wert !== 'gemerkt' || this.gemerktAn) &&
        (eintrag.wert !== 'spickzettel' || this.spickzettelAn),
    );
  }

  /** Spielgefühl aus oder noch nicht beantwortet: die kleine Einladung zur Seite „Fortschritt“. */
  get spielgefuehlEinladen(): boolean {
    const stand = this.spielgefuehlStand;
    return !!stand && !punkteWirksam(stand.stufe);
  }

  /** Name der Tab-Leiste fuer Screenreader, passend zu den sichtbaren Tabs. */
  get tabsName(): string {
    const teile = ['Antworten', 'Fundstücke'];
    if (this.aussagenAn) {
      teile.push('Aussagen');
    }
    if (this.gemerktAn) {
      teile.push('Merkliste');
    }
    if (this.spickzettelAn) {
      teile.push('Spickzettel');
    }
    return `Meine ${teile.slice(0, -1).join(', ')} und ${teile[teile.length - 1]}`;
  }

  /** Der angezeigte Tab: „Gemerkt“ oder „Spickzettel“ bei ausgeschaltetem Schalter fallen auf Meine Beitraege zurueck. */
  get aktiverTab(): MeineTab {
    if ((this.tab === 'gemerkt' && !this.gemerktAn) || (this.tab === 'spickzettel' && !this.spickzettelAn)) {
      return 'beitraege';
    }
    return this.tab;
  }

  ngOnInit() {
    // Ein Tab in der Adresse, etwa nach dem Ausformulieren "Meine Einwuerfe" (#508).
    const tab = MEINE_TABS.find((eintrag) => eintrag.wert === this.route.snapshot.queryParamMap.get(MEINE_TAB_PARAM));
    if (tab) {
      if (tab.wert === 'aussagen') {
        this.aussagenGewuenscht = true;
      } else {
        this.tabWaehlen(tab.wert);
      }
    }
    this.usageTrackingService.besuchStand$.pipe(takeUntil(this.destroy$)).subscribe((stand) => {
      // Scheitert der Besuch, bleibt der Reiter fuer diesen App-Start weg (kein eigener Abruf).
      const an = typeof stand?.antworten_auf_eigene_aussagen === 'number';
      if (an !== this.aussagenAn) {
        this.aussagenAn = an;
        if (!an && this.tab === 'aussagen') {
          this.tabWaehlen('beitraege');
        }
        this.cdr.markForCheck();
      }
      if (an && this.aussagenGewuenscht) {
        this.aussagenGewuenscht = false;
        this.tabWaehlen('aussagen');
        this.cdr.markForCheck();
      } else if (stand && !an && this.aussagenGewuenscht) {
        // Ohne Schalter: nicht „Meine Aussagen“ in Adresse und Kopf, während „Beiträge“ steht
        this.aussagenGewuenscht = false;
        this.tabWaehlen('beitraege');
      }
    });
    // Die Kachel „Punkte“ im Deckel und die Einladung zum Spielgefühl (Sebastian 01.12.)
    this.spielgefuehl.stand$.pipe(takeUntil(this.destroy$)).subscribe((stand) => {
      this.spielgefuehlStand = stand;
      if (stand?.stufe === 'rangliste') {
        this.platzLaden();
      } else {
        this.platz = null;
        this.platzGeladen = false;
      }
      this.cdr.markForCheck();
    });
    this.fortschritt.punkte$.pipe(takeUntil(this.destroy$)).subscribe((punkte) => {
      this.punkte = punkte;
      this.cdr.markForCheck();
    });
    this.fortschritt.aktualisieren(true);
    this.ladenAbonnieren();
    this.laden();
    this.meilensteinLaden();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Alle eigenen Beitraege; beim Nachladen bleibt die bisherige Liste stehen, bis die neue da
   * ist. Zwei schnelle Nachladungen ueberholen sich nicht: Es gilt die letzte (switchMap).
   * Scheitert das erste Laden, steht ein Hinweis mit neuem Versuch da; scheitert ein
   * Nachladen, sagt es eine Meldung, und die Liste bleibt, wie sie ist.
   */
  laden(): void {
    this.laden$.next();
  }

  private readonly laden$ = new Subject<void>();

  private ladenAbonnieren(): void {
    this.laden$
      .pipe(
        switchMap(() =>
          this.meineBeitraegeService.alleMeineBeitraege().pipe(
            map((antwort): AlleMeineBeitraege | null => antwort),
            catchError((): Observable<AlleMeineBeitraege | null> => of(null)),
          ),
        ),
        takeUntil(this.destroy$),
      )
      .subscribe((antwort) => {
        const erstes = this.isLoading;
        this.isLoading = false;
        if (antwort === null) {
          this.ladefehler = !this.eintraege.length;
          if (!erstes && this.eintraege.length) {
            this.snackBar.open('Deine Beiträge ließen sich gerade nicht aktualisieren.', 'OK', { duration: 5000 });
          }
        } else {
          this.eintraege = antwort.beitraege.map(albumEintrag);
          this.ladefehler = false;
          if (!this.eintraege.length) {
            this.unbeantworteteLaden();
          }
        }
        this.cdr.markForCheck();
      });
  }

  /**
   * Der eigene Platz für die Kachel, einmal je Besuch der Seite und nur bei Stufe „Rangliste“
   * (dann ist der Schalter an); ohne sichtbare Rangliste (unter zehn Teilnehmenden) keiner.
   */
  private platzLaden(): void {
    if (this.platzGeladen) {
      return;
    }
    this.platzGeladen = true;
    this.rangliste
      .laden(true)
      .pipe(
        catchError(() => of(null)),
        takeUntil(this.destroy$),
      )
      .subscribe((stand) => {
        const liste = stand?.teilnehmen ? stand.rangliste : null;
        this.platz = liste ? ((liste.oben.find((p) => p.ich) ?? liste.eigener)?.platz ?? null) : null;
        this.cdr.markForCheck();
      });
  }

  /** Fuer den Deckel: der offene Meilenstein, dem die Person am naechsten ist (naechsterMeilenstein). */
  private meilensteinLaden(): void {
    this.usageTrackingService
      .getEigeneMeilensteine()
      .pipe(takeUntil(this.destroy$))
      .subscribe((meilensteine) => {
        this.naechsterMeilenstein = naechsterMeilenstein(meilensteine);
        this.cdr.markForCheck();
      });
  }

  /**
   * Der erste Schritt im leeren Zustand: unbeantwortete Aussagen zum direkten Antworten, in der
   * Reihenfolge von "Hier fehlt eine Antwort". Scheitert das Laden, bleibt nur "Beitragen".
   */
  private unbeantworteteLaden(): void {
    this.statementService.unbeantworteteAussagen().pipe(takeUntil(this.destroy$)).subscribe({
      next: (aussagen) => {
        this.unbeantworteteAussagen = aussagen.slice(0, ERSTE_SCHRITTE);
        this.cdr.markForCheck();
      },
      error: () => {
        this.unbeantworteteAussagen = [];
        this.cdr.markForCheck();
      },
    });
  }

  /**
   * Den Reiter waehlen. Die Adresse zieht mit (?tab=, ohne neuen Verlaufseintrag): Der
   * Seitentitel im Kopf nennt so den Reiter (route-config.service.ts), und ein Neuladen
   * oeffnet denselben Reiter wieder (Sebastian 01.12.).
   */
  tabWaehlen(tab: MeineTab): void {
    this.tab = tab;
    const inAdresse = tab === 'beitraege' ? null : tab;
    if (this.route.snapshot.queryParamMap.get(MEINE_TAB_PARAM) !== inAdresse) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { [MEINE_TAB_PARAM]: inAdresse },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
    this.einwuerfeGeoeffnet ||= tab === 'einwuerfe';
    this.aussagenGeoeffnet ||= tab === 'aussagen';
    this.gemerktGeoeffnet ||= tab === 'gemerkt';
    this.spickzettelGeoeffnet ||= tab === 'spickzettel';
  }

  /** Pfeiltasten, Pos1 und Ende waehlen den Tab und setzen den Fokus mit. */
  tabTaste(event: KeyboardEvent): void {
    const jetzt = this.tabs.findIndex((eintrag) => eintrag.wert === this.aktiverTab);
    tabMitTasteWaehlen(event, jetzt, this.tabs.length, (ziel) => this.tabWaehlen(this.tabs[ziel].wert));
  }

  /** "Ändern" an einer Karte (#299): nach dem Speichern laedt die Liste still nach. */
  aendern(karte: KartenDaten): void {
    this.verwalten.aendern(karte).pipe(takeUntil(this.destroy$)).subscribe((gespeichert) => {
      if (gespeichert) {
        this.laden();
      }
    });
  }

  /** "Beitrag löschen" im ⋮-Menue (#250): nach der Rueckfrage; ist er weg, laedt die Liste nach. */
  loeschen(karte: KartenDaten): void {
    this.verwalten.loeschen(karte.id).pipe(takeUntil(this.destroy$)).subscribe((weg) => {
      if (weg) {
        // Sofort aus der Liste, nicht erst nach dem Nachladen: Scheitert das, ist die Karte trotzdem weg.
        this.eintraege = this.eintraege.filter((e) => e.karte.id !== karte.id);
        this.cdr.markForCheck();
        this.laden();
        this.meilensteinLaden();
      }
    });
  }

  /** Aus dem leeren Zustand ein Weg weiter (#512). */
  zumBeitragen(): void {
    this.router.navigate([ROUTES.CONTRIBUTE]);
  }

  /**
   * Navigate back to the start/home page.
   */
  navigateToStart(): void {
    this.router.navigate(['/']);
  }
}
