import { Component, DestroyRef, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { filter, switchMap } from 'rxjs/operators';
import { FORMULAR_FLAECHE_ID, FormularReiterComponent, reiterId } from '../beitragsformular/reiter/formular-reiter.component';
import { FORMULAR_REITER, ReiterWechsel } from '../beitragsformular/reiter/reiter-wechsel';
import { AddImageComponent } from '../add-image/add-image.component';
import { ContentRefreshService } from '../services/content-refresh.service';
import { FunktionenService } from '../services/funktionen.service';
import { LoggingService } from '../services/logging.service';
import { StateManagementService } from '../services/state-management.service';
import { FormularTyp, gespeichertPfad } from '../shared/formular-adresse';
import type { AntwortAuf } from '../beitragsformular/antwort-auf/antwort-auf.component';
import { BeitragGespeichert, GespeichertZustand, rueckwegNachSpeichern } from '../beitragsformular/beitrag-gespeichert/gespeichert-adresse';
import { DestillierUebergabeService, Vorbefuellung } from '../destillieren/destillier-uebergabe.service';
import { EINWURF_PARAM, SATZ_PARAM } from '../destillieren/einwurf-adresse';

/**
 * Die Seite unter /workflow/add-image. Nach dem Speichern die Ergebnisseite wie bei
 * Kommentar, Hintergrundinfo und Post (#619); sie ersetzt das Formular im Verlauf.
 *
 * Mit den Formular-Reitern (Schalter formular_reiter) entsteht auch ein Bild aus einem Fund:
 * Satz und Bild kommen dann aus ihm, und nach dem Speichern wird er mit dem Bild verknuepft.
 * Ohne Schalter bleibt ?einwurf= hier nur der Rueckweg des Pfeils.
 */
@Component({
  standalone: true,
  selector: 'app-add-image-workflow',
  templateUrl: './add-image-workflow.component.html',
  styleUrls: ['./add-image-workflow.component.css'],
  imports: [CommonModule, AddImageComponent, FormularReiterComponent],
})
export class AddImageWorkflowComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly funktionen = inject(FunktionenService);
  private readonly uebergabe = inject(DestillierUebergabeService);
  private readonly logger = inject(LoggingService);
  private readonly stateService = inject(StateManagementService);
  /** Die Reiter ueber dem Formular (Schalter formular_reiter). */
  readonly reiter = new ReiterWechsel('image');
  @ViewChild(AddImageComponent) formular?: AddImageComponent;
  readonly flaeche = FORMULAR_FLAECHE_ID;
  readonly reiterId = reiterId('image');
  /** Der Fund, aus dem das Bild entsteht, und der gewaehlte Satz; null ohne. */
  einwurfId: string | null = null;
  vorbefuellung: Vorbefuellung | null = null;
  private satzId: string | null = null;

  constructor(
    private router: Router,
    private contentRefreshService: ContentRefreshService,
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
    const { queryParamMap } = this.route.snapshot;
    const einwurfId = queryParamMap.get(EINWURF_PARAM);
    if (!einwurfId) {
      return;
    }
    // Nach einem Reiterwechsel ist der Fund da. Sonst erst fragen, ob der Schalter an ist:
    // Beim Neuladen steht das noch nicht fest.
    const geladen = this.reiter.geladenerFund(einwurfId);
    if (geladen) {
      this.einwurfId = einwurfId;
      this.vorbefuellung = geladen;
      this.satzId = geladen.satzId ?? null;
      return;
    }
    this.funktionen
      .stand$(FORMULAR_REITER)
      .pipe(
        filter((an) => an === true),
        switchMap(() => {
          this.einwurfId = einwurfId;
          this.satzId = queryParamMap.get(SATZ_PARAM);
          return this.uebergabe.vorbefuellungLaden(einwurfId, this.satzId);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (vorbefuellung) => {
          this.vorbefuellung = vorbefuellung;
          // Gibt es den gewaehlten Satz nicht mehr, gilt wie beim Titel der eigene.
          this.satzId = vorbefuellung.satzId ?? null;
        },
        error: (error) => this.logger.error('Einwurf fuer die Vorbefuellung nicht ladbar', error),
      });
  }

  onSuccess(ergebnis: BeitragGespeichert): void {
    this.contentRefreshService.triggerRefresh();
    this.reiter.gespeichert();
    const state: GespeichertZustand = {
      ...(ergebnis.aussage.text ? { aussage: ergebnis.aussage } : {}),
      verknuepft: ergebnis.verknuepft,
      ...(ergebnis.themenHinweis ? { themenHinweis: ergebnis.themenHinweis } : {}),
    };
    const einwurfId = this.einwurfId;
    if (einwurfId) {
      this.uebergabe
        .mitBeitragVerknuepfen(einwurfId, ergebnis.id, 'image', this.satzId)
        .subscribe((einwurfVerknuepft) =>
          this.zurErgebnisseite(ergebnis.id, { [EINWURF_PARAM]: einwurfId }, { ...state, einwurfVerknuepft }),
        );
      return;
    }
    this.zurErgebnisseite(
      ergebnis.id,
      this.reiter.zeigt
        ? rueckwegNachSpeichern(this.route.snapshot.queryParamMap, this.stateService.currentState.searchQuery)
        : undefined,
      state,
    );
  }

  private zurErgebnisseite(id: string, queryParams: Record<string, string> | undefined, state: GespeichertZustand): void {
    this.router.navigate(gespeichertPfad('image', id), { ...(queryParams ? { queryParams } : {}), state, replaceUrl: true });
  }
}
