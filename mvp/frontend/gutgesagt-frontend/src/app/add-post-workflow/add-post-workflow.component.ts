import { Component, DestroyRef, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FORMULAR_FLAECHE_ID, FormularReiterComponent, reiterId } from '../beitragsformular/reiter/formular-reiter.component';
import { ReiterWechsel } from '../beitragsformular/reiter/reiter-wechsel';
import { AddPostComponent } from '../add-post/add-post.component';
import { LoggingService } from '../services/logging.service';
import { ContentRefreshService } from '../services/content-refresh.service';
import { FormularTyp, gespeichertPfad } from '../shared/formular-adresse';
import type { AntwortAuf } from '../beitragsformular/antwort-auf/antwort-auf.component';
import { BeitragGespeichert, GespeichertZustand, rueckwegNachSpeichern } from '../beitragsformular/beitrag-gespeichert/gespeichert-adresse';
import { DestillierUebergabeService, Vorbefuellung } from '../destillieren/destillier-uebergabe.service';
import { EINWURF_PARAM, SATZ_PARAM } from '../destillieren/einwurf-adresse';
import { StateManagementService } from '../services/state-management.service';

/**
 * Die Seite unter /workflow/add-post: verfassen oder, mit der ID eines Einwurfs
 * in der Adresse, aus dem Fangkorb ausformulieren. Dann kommen Satz und Link aus dem Einwurf, und
 * nach dem Speichern wird er mit dem Post verknuepft.
 *
 * Nach dem Speichern immer die Ergebnisseite; sie ersetzt das Formular im Verlauf.
 */
@Component({
  standalone: true,
  selector: 'app-add-post-workflow',
  templateUrl: './add-post-workflow.component.html',
  styleUrls: ['./add-post-workflow.component.css'],
  imports: [CommonModule, AddPostComponent, FormularReiterComponent],
})
export class AddPostWorkflowComponent implements OnInit {
  private destroyRef = inject(DestroyRef);
  private readonly stateService = inject(StateManagementService);
  /** Die Reiter ueber dem Formular (Schalter formular_reiter). */
  readonly reiter = new ReiterWechsel('post');
  @ViewChild(AddPostComponent) formular?: AddPostComponent;
  readonly flaeche = FORMULAR_FLAECHE_ID;
  readonly reiterId = reiterId('post');
  /** Gesetzt, wenn das Formular aus dem Destillier-Ablauf geoeffnet wurde. */
  einwurfId: string | null = null;
  vorbefuellung: Vorbefuellung | null = null;
  /**
   * Der gewaehlte Satz (?satz=<id>), auch ein fremder zum selben Einwurf; ohne ihn der
   * eigene. Er geht als draft_id in die Verknuepfung (Entscheidung 28.11.2026).
   */
  satzId: string | null = null;

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private logger: LoggingService,
    private contentRefreshService: ContentRefreshService,
    private uebergabe: DestillierUebergabeService,
  ) {}

  /** Die Aussage aus der Adresse, wenn sie nicht schon der vorige Reiter mitgab. */
  adressAussage: AntwortAuf | null = null;

  /** Ein anderer Reiter: Das Geschriebene geht mit. */
  reiterGewaehlt(typ: FormularTyp): void {
    const geladen = this.adressAussage;
    this.reiter.wechseln(
      typ,
      this.formular,
      this.vorbefuellung,
      geladen ? { statement_id: geladen.id, statement_text: geladen.text } : undefined,
    );
  }

  ngOnInit(): void {
    this.reiter
      .adressAussage()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((aussage) => (this.adressAussage = aussage));
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => this.einwurfUebernehmen(params.get(EINWURF_PARAM), params.get(SATZ_PARAM)));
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

  onSuccess(ergebnis: BeitragGespeichert): void {
    this.contentRefreshService.triggerRefresh();
    this.reiter.gespeichert();
    // Worauf der Post antwortet (#619), wie bei Kommentar und Hintergrundinfo.
    const zustand: GespeichertZustand = {
      ...(ergebnis.aussage.text ? { aussage: ergebnis.aussage } : {}),
      verknuepft: ergebnis.verknuepft,
      ...(ergebnis.themenHinweis ? { themenHinweis: ergebnis.themenHinweis } : {}),
    };

    if (this.einwurfId) {
      const einwurfId = this.einwurfId;
      this.uebergabe
        .mitBeitragVerknuepfen(einwurfId, ergebnis.id, 'post', this.satzId)
        .subscribe((einwurfVerknuepft) =>
          this.zurErgebnisseite(ergebnis.id, { [EINWURF_PARAM]: einwurfId }, { ...zustand, einwurfVerknuepft }),
        );
      return;
    }
    // Mit den Reitern kommt auch dieses Formular aus der Suche oder „Hier fehlt eine Antwort“.
    const rueckweg = this.reiter.zeigt
      ? rueckwegNachSpeichern(this.route.snapshot.queryParamMap, this.stateService.currentState.searchQuery)
      : {};
    this.zurErgebnisseite(ergebnis.id, rueckweg, zustand);
  }

  private zurErgebnisseite(id: string, queryParams: Record<string, string>, state: GespeichertZustand): void {
    this.router.navigate(gespeichertPfad('post', id), { queryParams, state, replaceUrl: true });
  }
}
