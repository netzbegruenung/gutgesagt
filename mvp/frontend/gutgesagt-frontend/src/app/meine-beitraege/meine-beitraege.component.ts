import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, inject } from '@angular/core';
import { Subject, of } from 'rxjs';
import { catchError, map, switchMap, take, takeUntil } from 'rxjs/operators';
import { MatSnackBar } from '@angular/material/snack-bar';
import { nutzerMeldung } from '../shared/buehne/nutzer-meldung';
import { BuehneService } from '../shared/buehne/buehne.service';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MEINE_TAB_PARAM } from '../services/navigation.service';
import { MeineBeitraegeService } from '../services/meine-beitraege.service';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { BeitragVerwaltenService } from '../beitragskarte/beitrag-verwalten.service';
import { KartenDaten } from '../beitragskarte/karten-daten';
import { SperrnachrichtenComponent } from './sperrnachrichten.component';
import { BlockiertListeComponent } from './blockiert-liste.component';
import { SpielgefuehlService, SpielgefuehlStand, punkteWirksam } from '../services/spielgefuehl.service';
import { FortschrittStandService } from '../fortschritt/fortschritt-navigation';
import { HaeppchenGeraet } from '../haeppchen/haeppchen-geraet';
import { FunktionenService } from '../services/funktionen.service';
import { NACH_UND_NACH_SCHALTER } from '../shared/nach-und-nach';
import { EINWILLIGUNG_PFAD } from '../services/art9-einwilligung.service';
import { MatIconModule } from '@angular/material/icon';
import { MEINE_TEAMS_TITEL } from '../shared/team-texte';
import { LadeWiederholung } from '../shared/lade-wiederholung';
import { MatButtonModule } from '@angular/material/button';
import { MEINE_REITER_TITEL, ROUTES } from '../shared/constants/app.constants';
import { StatementService } from '../services/statement.service';
import { UnbeantworteteAussage } from '../services/dtos/statementDtos';
import { beantwortenParamsJeAussage } from '../hier-fehlt-eine-antwort/hier-fehlt-eine-antwort.component';
import { FORMULAR_PFAD } from '../shared/formular-adresse';
import { AussagekarteComponent } from '../shared/aussagekarte/aussagekarte.component';
import { MeineAussagenComponent } from './meine-aussagen.component';
import { AlbumComponent } from './album/album.component';
import { ZuletztGenutztComponent } from './zuletzt-genutzt.component';
import { AlbumEintrag, albumEintrag, kennzahlen } from './album/album';
import { AlsAppHinweisComponent } from '../rundgang/als-app-hinweis.component';

/** So viele unbeantwortete Aussagen zeigt der leere Zustand als ersten Schritt (#645). */
export const ERSTE_SCHRITTE = 3;

/**
 * Die früheren Reiter dieser Seite, nur noch als Wert in alten Adressen (`?tab=`) und in der
 * Kachelliste von „Beitragen“. Seit v1.9.0 ist die Seite der Schritt „Antwort“ von Mitschreiben
 * ohne Reiter: Antworten und Aussagen stehen untereinander, Fundstücke im Schritt „Fund“.
 */
export type MeineTab = 'beitraege' | 'einwuerfe' | 'aussagen' | 'gemerkt' | 'spickzettel';

/**
 * Meine Beitraege als Album nach Thema (Variante A, Sebastian und Aila 20.11.; app-album):
 * alle eigenen Beitraege auf einmal, als volle Karten in Abschnitten je Thema, oben der
 * Deckel mit Zahlen, darueber eine Suche ueber die eigenen Beitraege.
 * Aendern und Loeschen gehen direkt an der Karte; danach laedt die Liste still nach,
 * aufgeklappte Abschnitte bleiben offen.
 *
 * Darunter „Deine Aussagen“ (app-meine-aussagen), wenn der Schalter an ist.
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
    MeineAussagenComponent,
    MatIconModule,
    SperrnachrichtenComponent,
    BlockiertListeComponent,
    AussagekarteComponent,
    ZuletztGenutztComponent,
    AlsAppHinweisComponent
  ],
  templateUrl: './meine-beitraege.component.html',
  styleUrls: ['../shared/aussagekarte/aussagekarten.scss', './meine-beitraege.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeineBeitraegeComponent implements OnInit, OnDestroy {
  private readonly spielgefuehl = inject(SpielgefuehlService);
  private readonly fortschritt = inject(FortschrittStandService);
  private readonly uebungen = inject(HaeppchenGeraet);
  private readonly nachUndNach = inject(FunktionenService).an(NACH_UND_NACH_SCHALTER);
  /** Der Weg zu „Meine Teams“ auf „Fortschritt“; immer da (Jura 01.12.2026, Team-Aufklapper). */
  readonly meineTeamsTitel = MEINE_TEAMS_TITEL;
  readonly teamsReiter = { tab: 'teams' };
  /**
   * "Meine Aussagen" gibt es nur mit dem Schalter antworten_hinweis (#760): Der Besuch beim
   * App-Start sagt es (antworten_auf_eigene_aussagen ist dann eine Zahl), ohne eigenen Abruf.
   */
  aussagenAn = false;
  eintraege: AlbumEintrag[] = [];
  private destroy$ = new Subject<void>();
  /** Nur beim ersten Laden; danach laedt die Liste still nach und bleibt stehen. */
  isLoading = true;
  ladefehler = false;
  /** Nach einem Ladefehler: Die Seite versucht es von selbst weiter (lohntWiederholung). */
  versuchtWeiter = false;
  private readonly wiederholung = new LadeWiederholung(this.destroy$);
  /** Ohne eigene Beitraege: die ersten unbeantworteten Aussagen aus "Hier fehlt eine Antwort" (#645). */
  unbeantworteteAussagen: UnbeantworteteAussage[] = [];
  readonly kommentarFormular = FORMULAR_PFAD.commentary;
  readonly hierFehltEineAntwortPfad = ROUTES.HIER_FEHLT_EINE_ANTWORT;
  readonly beantwortenParams = beantwortenParamsJeAussage();
  /** Ziel der Einladung zum Spielgefühl (Sebastian 01.12.). */
  readonly fortschrittPfad = ROUTES.FORTSCHRITT;
  readonly einstellungenPfad = EINWILLIGUNG_PFAD;
  /** Spielgefühl-Stand: undefined unbekannt, null Schalter aus (bisheriges Modell). */
  private spielgefuehlStand: SpielgefuehlStand | null | undefined = undefined;

  private readonly buehne = inject(BuehneService);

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

  /**
   * Spielgefühl aus oder noch nicht beantwortet: die kleine Einladung zur Seite „Fortschritt“. Mit
   * dem Schalter nach_und_nach nicht, solange es weder eine eigene Antwort noch eine geschaffte
   * Übung in diesem Browser gibt.
   */
  get spielgefuehlEinladen(): boolean {
    const stand = this.spielgefuehlStand;
    if (!stand || punkteWirksam(stand.stufe)) {
      return false;
    }
    return !this.nachUndNach() || this.eintraege.length > 0 || this.uebungen.geuebt() > 0;
  }

  /** Summe der Nutzung aller eigenen Antworten, die Zeile „N-mal genutzt“ oben. */
  get nutzungGesamt(): number {
    return kennzahlen(this.eintraege).nutzung;
  }

  ngOnInit() {
    // Alte Adresse „Meine Fundstücke“ (?tab=einwuerfe): Fundstücke stehen jetzt im Schritt „Fund“.
    if (this.route.snapshot.queryParamMap.get(MEINE_TAB_PARAM) === 'einwuerfe') {
      void this.router.navigateByUrl('/mitschreiben/fund', { replaceUrl: true });
    }
    this.usageTrackingService.besuchStand$.pipe(takeUntil(this.destroy$)).subscribe((stand) => {
      // Scheitert der Besuch, bleibt der Abschnitt für diesen App-Start weg (kein eigener Abruf).
      const an = typeof stand?.antworten_auf_eigene_aussagen === 'number';
      if (an !== this.aussagenAn) {
        this.aussagenAn = an;
        this.cdr.markForCheck();
      }
    });
    // Die Einladung zum Spielgefühl (Sebastian 01.12.). Punkte und Platz stehen nur noch auf
    // „Fortschritt“, nicht im Deckel (Gefüllt = tun, Sebastian 16.12.2026)
    this.spielgefuehl.stand$.pipe(takeUntil(this.destroy$)).subscribe((stand) => {
      this.spielgefuehlStand = stand;
      this.cdr.markForCheck();
    });
    this.fortschritt.aktualisieren(true);
    this.ladenAbonnieren();
    this.laden();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Alle eigenen Beitraege; beim Nachladen bleibt die bisherige Liste stehen, bis die neue da
   * ist. Zwei schnelle Nachladungen ueberholen sich nicht: Es gilt die letzte (switchMap).
   * Scheitert das erste Laden, steht ein Hinweis da, und die Seite versucht es weiter; scheitert ein
   * Nachladen, sagt es eine Meldung, und die Liste bleibt, wie sie ist.
   */
  laden(): void {
    this.wiederholung.abbrechen();
    this.laden$.next();
  }

  private readonly laden$ = new Subject<void>();

  private ladenAbonnieren(): void {
    this.laden$
      .pipe(
        switchMap(() =>
          this.meineBeitraegeService.alleMeineBeitraege().pipe(
            map((antwort) => ({ antwort, fehler: null as unknown })),
            catchError((fehler: unknown) => of({ antwort: null, fehler })),
          ),
        ),
        takeUntil(this.destroy$),
      )
      .subscribe(({ antwort, fehler }) => {
        const erstes = this.isLoading;
        this.isLoading = false;
        if (antwort === null) {
          this.ladefehler = !this.eintraege.length;
          this.versuchtWeiter = this.ladefehler && this.wiederholung.fehlgeschlagen(fehler, () => this.laden());
          if (!erstes && this.eintraege.length) {
            nutzerMeldung(this.buehne, this.snackBar, 'Deine Beiträge ließen sich gerade nicht aktualisieren.', 'OK', { duration: 5000 }, true);
          }
        } else {
          this.eintraege = antwort.beitraege.map(albumEintrag);
          this.ladefehler = false;
          this.wiederholung.erfolg();
          if (!this.eintraege.length) {
            this.unbeantworteteLaden();
          }
        }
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
