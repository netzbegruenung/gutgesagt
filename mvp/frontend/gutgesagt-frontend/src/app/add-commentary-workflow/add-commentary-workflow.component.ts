import { Component, DestroyRef, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { CommonModule } from '@angular/common';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { nutzerMeldung } from '../shared/buehne/nutzer-meldung';
import { BuehneService } from '../shared/buehne/buehne.service';
import { FORMULAR_FLAECHE_ID, FormularReiterComponent, reiterId } from '../beitragsformular/reiter/formular-reiter.component';
import { ReiterWechsel } from '../beitragsformular/reiter/reiter-wechsel';
import { AddCommentaryComponent } from '../add-commentary/add-commentary.component';
import { SHARED_IMPORTS } from '../shared/shared-imports';
import { StatementService } from '../services/statement.service';
import { LoggingService } from '../services/logging.service';
import { ContentRefreshService } from '../services/content-refresh.service';
import { FormularTyp, gespeichertPfad } from '../shared/formular-adresse';
import { StateManagementService } from '../services/state-management.service';
import {
  BeitragGespeichert,
  GespeichertZustand,
  rueckwegNachSpeichern,
  themenAus,
  vonBraunbrocken,
} from '../beitragsformular/beitrag-gespeichert/gespeichert-adresse';
import {
  DestillierUebergabeService,
  Vorbefuellung,
} from '../destillieren/destillier-uebergabe.service';
import { EINWURF_PARAM, SATZ_PARAM } from '../destillieren/einwurf-adresse';
import { ContentService } from '../services/content.service';
import {
  VORLAGE_NICHT_VERFUEGBAR,
  VORLAGE_PARAM,
  Vorlage,
  VorlageAusAdresse,
  kommentarVorlageLaden,
} from '../beitragsformular/vorlage';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';

/** Den vorhandenen Kommentar aus dem Fangkorb gewaehlt: gespeichert wurde nichts, verknuepft schon. */
export const EINWURF_MIT_VORHANDENEM_VERKNUEPFT = 'Das Fundstück ist jetzt mit der vorhandenen Antwort verknüpft.';

export const EINWURF_NICHT_VERKNUEPFT =
  'Das Fundstück ließ sich nicht mit der vorhandenen Antwort verknüpfen und ist noch nicht beantwortet.';

export const ERNEUT_VERKNUEPFEN = 'Erneut versuchen';

/** Hinweis im Formular, wenn ?aussage= auf nichts (mehr) zeigt. */
export const AUSSAGE_NICHT_VERFUEGBAR =
  'Die Aussage ist nicht mehr verfügbar — du kannst eine andere eintragen oder ohne speichern.';

/** Der Hinweis am leeren Aussagefeld, wenn das Formular von einem Braunbrocken kommt. */
export const AUSSAGE_IN_DEINEN_WORTEN = 'Was wird hier behauptet? Schreib die Aussage in deinen Worten, ohne Zitat und ohne Namen.';

@Component({
  standalone: true,
  selector: 'app-add-commentary-workflow',
  templateUrl: './add-commentary-workflow.component.html',
  styleUrls: ['./add-commentary-workflow.component.css'],
  imports: [
    CommonModule,
    MatProgressSpinnerModule,
    MatIconModule,
    MatButtonModule,
    ...SHARED_IMPORTS,
    AddCommentaryComponent,
    FormularReiterComponent,
  ]
})
export class AddCommentaryWorkflowComponent implements OnInit {
  private destroyRef = inject(DestroyRef);
  private contentService = inject(ContentService);
  private meilensteinHinweis = inject(MeilensteinHinweisService);
  /**
   * "Als Vorlage nehmen" (#356): das Original aus ?vorlage=. Ist es nicht ladbar
   * (gesperrt, geloescht, alter Link), bleibt das Formular leer und nutzbar; ein
   * Hinweis sagt es.
   */
  private vorlageAusAdresse = new VorlageAusAdresse(
    (id) => kommentarVorlageLaden(this.contentService, id),
    (error) => {
      this.logger.warn('Vorlage aus der Adresse nicht ladbar', error);
      nutzerMeldung(this.buehne, this.snackBar, VORLAGE_NICHT_VERFUEGBAR, 'OK', { duration: 8000 }, true);
    },
  );

  get vorlage(): Vorlage | null {
    return this.vorlageAusAdresse.vorlage;
  }
  /** Die Reiter ueber dem Formular (Schalter formular_reiter). */
  readonly reiter = new ReiterWechsel('commentary');
  @ViewChild(AddCommentaryComponent) formular?: AddCommentaryComponent;
  readonly flaeche = FORMULAR_FLAECHE_ID;
  readonly reiterId = reiterId('commentary');
  statementId: string = '';
  statementText: string = '';
  isLoadingStatement: boolean = false;
  /** Gesetzt, wenn die Aussage aus der Adresse nicht ladbar war; das Formular bleibt nutzbar. */
  aussageHinweis: string | null = null;
  /** Gesetzt, wenn das Formular aus dem Destillier-Ablauf geoeffnet wurde. */
  einwurfId: string | null = null;
  vorbefuellung: Vorbefuellung | null = null;
  /**
   * Der gewaehlte Satz (?satz=<id>), auch ein fremder zum selben Einwurf; ohne ihn der
   * eigene. Er geht als draft_id in die Verknuepfung (Entscheidung 28.11.2026).
   */
  satzId: string | null = null;
  /** Wohin die Ergebnisseite zurueckfuehrt (Suche, „Hier fehlt eine Antwort“). */
  private rueckweg: Record<string, string> = {};
  /**
   * Ueber den Weg „Antworten“ an einem Braunbrocken geoeffnet (?von=braunbrocken, Sebastian
   * 18.12.2026): der Hinweis „in deinen Worten“ am leeren Aussagefeld und die Themen des
   * Braunbrockens als Vorauswahl. Das Zitat kommt nie in die Adresse und nie ins Formular.
   */
  braunbrockenHinweis: string | null = null;
  themenVorschlag: string[] | null = null;

  private readonly buehne = inject(BuehneService);

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private statementService: StatementService,
    private logger: LoggingService,
    private contentRefreshService: ContentRefreshService,
    private uebergabe: DestillierUebergabeService,
    private stateService: StateManagementService,
    private snackBar: MatSnackBar,
  ) { }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.vorlageAusAdresse.beenden());
    // Worauf der Beitrag antwortet und aus welchem Einwurf er entsteht, steht in
    // der Adresse. Reaktiv statt ueber den Snapshot: Aendern sich die Parameter,
    // waehrend die Seite offen ist, zieht das Formular nach. Beim Oeffnen wird
    // keine Aussage angelegt.
    this.route.queryParamMap
      .pipe(
        switchMap((params) => {
          this.einwurfUebernehmen(params.get(EINWURF_PARAM), params.get(SATZ_PARAM));
          this.vorlageAusAdresse.uebernehmen(params.get(VORLAGE_PARAM));
          this.herkunftMerken(params);
          return this.aussageLaden(params);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((aussage) => {
        this.statementId = aussage.statement_id;
        this.statementText = aussage.statement_text;
        this.isLoadingStatement = false;
      });
  }

  /**
   * Die Aussage aus ?aussage= oder ?searchQuery=. Ist sie nicht ladbar (geloescht,
   * keine gueltige ID, Netz), bleibt das Formular nutzbar: leeres Feld und ein
   * Hinweis, statt eines Fehlers, an dem es nur "Erneut versuchen" gaebe.
   */
  private aussageLaden(params: ParamMap) {
    // Nach einem Reiterwechsel ist sie schon geladen; das Formular nimmt ohnehin die von dort.
    const geladen = this.reiter.stand?.adressAussage;
    if (geladen) {
      return of(geladen);
    }
    this.isLoadingStatement = true;
    this.aussageHinweis = null;
    return this.statementService.aussageAusAdresse(params).pipe(
      catchError((error) => {
        this.logger.warn('Aussage aus der Adresse nicht ladbar', error);
        this.aussageHinweis = AUSSAGE_NICHT_VERFUEGBAR;
        return of({ statement_id: '', statement_text: '' });
      }),
    );
  }

  /** Ein anderer Reiter: Das Geschriebene geht mit. */
  reiterGewaehlt(typ: FormularTyp): void {
    // Laedt die Aussage noch, fragt das andere Formular selbst nach ihr.
    const aussage = this.isLoadingStatement ? null : { statement_id: this.statementId, statement_text: this.statementText };
    this.reiter.wechseln(typ, this.formular, this.vorbefuellung, aussage);
  }

  private einwurfUebernehmen(einwurfId: string | null, satzId: string | null = null): void {
    if (einwurfId === this.einwurfId && satzId === this.satzId) {
      return;
    }
    this.einwurfId = einwurfId;
    this.satzId = einwurfId ? satzId : null;
    this.vorbefuellung = this.reiter.geladenerFund(einwurfId);
    if (this.vorbefuellung) {
      this.satzId = this.vorbefuellung.satzId ?? null;
    } else if (einwurfId) {
      this.uebergabe.vorbefuellungLaden(einwurfId, this.satzId).subscribe({
        next: (vorbefuellung) => {
          this.vorbefuellung = vorbefuellung;
          // Gibt es den gewaehlten Satz nicht mehr, gilt wie beim Titel der eigene.
          this.satzId = vorbefuellung.satzId ?? null;
        },
        error: (error) => this.logger.error('Einwurf fuer die Vorbefuellung nicht ladbar', error),
      });
    }
  }

  private herkunftMerken(params: ParamMap): void {
    const ausBraunbrocken = vonBraunbrocken(params);
    this.braunbrockenHinweis = ausBraunbrocken ? AUSSAGE_IN_DEINEN_WORTEN : null;
    const themen = ausBraunbrocken ? themenAus(params) : [];
    if (themen.join(',') !== (this.themenVorschlag ?? []).join(',')) {
      this.themenVorschlag = themen.length ? themen : null;
    }
    this.rueckweg = rueckwegNachSpeichern(params, this.stateService.currentState.searchQuery);
  }

  /**
   * Nach dem Speichern immer die Ergebnisseite - auch im Destillier-Ablauf; den
   * naechsten Einwurf waehlt man dort selbst. Sie ersetzt das Formular im
   * Verlauf: Zurueck fuehrt nicht in ein Formular, das eben gespeichert wurde.
   */
  onSuccess(ergebnis: BeitragGespeichert) {
    this.contentRefreshService.triggerRefresh();

    const zustand: GespeichertZustand = {
      aussage: ergebnis.aussage.text ? ergebnis.aussage : undefined,
      verknuepft: ergebnis.verknuepft,
      ...(ergebnis.aussageNeu ? { aussageNeu: true } : {}),
      ...(ergebnis.themenHinweis ? { themenHinweis: ergebnis.themenHinweis } : {}),
    };

    if (this.einwurfId) {
      const einwurfId = this.einwurfId;
      this.uebergabe.mitBeitragVerknuepfen(einwurfId, ergebnis.id, 'commentary', this.satzId).subscribe((einwurfVerknuepft) =>
        this.zurErgebnisseite(ergebnis.id, { [EINWURF_PARAM]: einwurfId }, { ...zustand, einwurfVerknuepft }),
      );
      return;
    }

    this.zurErgebnisseite(ergebnis.id, this.rueckweg, zustand);
  }

  /**
   * Den vorhandenen Kommentar gewaehlt (zugestimmt oder den eigenen genommen) statt
   * zu speichern. Aus dem Fangkorb zeigt die Verknuepfung des Einwurfs dann auf den
   * vorhandenen Kommentar - den Beitrag, den die Person gewaehlt hat - und es geht
   * zum naechsten Einwurf. Keine Ergebnisseite: Gespeichert wurde nichts. Scheitert
   * das Verknuepfen, laesst es sich aus der Meldung wiederholen; die Wahl selbst
   * (etwa die Stimme) steht schon. Ohne Einwurf bleibt das Formular.
   */
  onVorhandenGewaehlt(kommentarId: string): void {
    if (!this.einwurfId) {
      return;
    }
    const einwurfId = this.einwurfId;
    this.uebergabe.mitBeitragVerknuepfen(einwurfId, kommentarId, 'commentary', this.satzId).subscribe((einwurfVerknuepft) => {
      if (!einwurfVerknuepft) {
        this.snackBar
          .open(EINWURF_NICHT_VERKNUEPFT, ERNEUT_VERKNUEPFEN, { duration: 15000 })
          .onAction()
          .subscribe(() => this.onVorhandenGewaehlt(kommentarId));
        return;
      }
      // Mit einem neuen Meilenstein in einer Snackbar, sonst verdraengt einer den anderen (#351).
      this.meilensteinHinweis.bestaetigen(EINWURF_MIT_VORHANDENEM_VERKNUEPFT);
      this.uebergabe.zumNaechstenAusformulieren(einwurfId);
    });
  }

  private zurErgebnisseite(id: string, queryParams: Record<string, string>, state: GespeichertZustand): void {
    this.router.navigate(gespeichertPfad('commentary', id), { queryParams, state, replaceUrl: true });
  }
}
