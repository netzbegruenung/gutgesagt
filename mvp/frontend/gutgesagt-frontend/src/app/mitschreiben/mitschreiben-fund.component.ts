import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, Signal, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { EMPTY, forkJoin, of } from 'rxjs';
import { catchError, map, switchMap, take, timeout } from 'rxjs/operators';

import { MeineEinwuerfeComponent } from '../meine-beitraege/meine-einwuerfe.component';
import { EinwurfService } from '../services/einwurf.service';
import { FunktionenService } from '../services/funktionen.service';
import { MeineBeitraegeService } from '../services/meine-beitraege.service';
import { ThemenService } from '../services/themen.service';
import { ROUTES } from '../shared/constants/app.constants';
import { FORMULAR_PFAD, FormularTyp, SUCHTEXT_PARAM, aussageParameter, istFormularTyp } from '../shared/formular-adresse';
import { EINWERFEN_TITEL, FANGKORB_KURZ, KETTEN_ICONS } from '../shared/fangkorb-texte';
import { typBeschreibung, typLabel } from '../shared/content-type-registry';
import { SORTIERRUNDE_AUSSAGEN, SORTIERRUNDE_TEXTE } from '../sortierrunde/sortierrunde-texte';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';
import { NACH_UND_NACH_SCHALTER } from '../shared/nach-und-nach';
import { seiteHatEtwas } from '../wegweiser/richtung-bestand';

/** Die vier Wege zum direkten Verfassen, mit Zeichen (wie bisher auf der Beitragen-Seite). */
const TYPEN: ReadonlyArray<{ typ: FormularTyp; icon: string }> = [
  { typ: 'commentary', icon: 'typ:commentary' },
  { typ: 'generictext', icon: 'typ:generictext' },
  { typ: 'image', icon: 'typ:image' },
  { typ: 'post', icon: 'typ:post' },
];

/** Länger wartet die Seite nicht auf die eigenen Beiträge und Funde: Dann steht alles offen. */
const BESTAND_WARTEN_MS = 4000;

/**
 * Schritt „Fund“ von Mitschreiben (`/mitschreiben/fund`, Navigationsumbau v1.9.0): oben etwas
 * einwerfen, darunter „Direkt verfassen“ mit den vier Formularen (ersetzt das „+“ im Kopf und die
 * Beitragen-Seite), darunter die eigenen Funde mit dem, was daraus wurde. Dazwischen steht eine
 * Zeile zur Themen-Runde, solange es für eine ganze Runde genug Aussagen ohne Thema gibt. Die alten Adressen
 * `?form=` und `?panel=` der Beitragen-Seite führen weiter direkt ins Formular.
 *
 * Mit dem Schalter nach_und_nach stehen beim ersten Mitschreiben (noch kein eigener Beitrag und
 * kein Fund) nur Einwerfen und die Themen-Runde offen; „Direkt verfassen“ liegt zugeklappt
 * darunter (die Überschrift ist die Aufklappzeile), „Deine Funde“ fehlt, weil dort nichts wäre.
 * Bis die Antwort da ist, steht darunter nichts, damit nichts zuklappt, was schon offen war; bei
 * Fehlern steht alles offen.
 *
 * Ob der Schalter gilt, entscheidet sich einmal beim Aufbau der Seite. Ist der Stand der
 * Funktionen dann noch nicht geladen (Direktaufruf, Neuladen), bleibt bei diesem Besuch
 * alles offen wie ohne Schalter: Gezeichnetes klappt nie nachträglich zu.
 */
@Component({
  selector: 'app-mitschreiben-fund',
  standalone: true,
  imports: [ZeichenComponent, NgTemplateOutlet, RouterLink, MatButtonModule, MatIconModule, MeineEinwuerfeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="component-box fund-seite sandgrund">
      <section aria-labelledby="fund-einwerfen-titel">
        <h2 id="fund-einwerfen-titel" class="fund-titel">Was ist dir begegnet?</h2>
        <p class="fund-satz">{{ fangkorbKurz }}</p>
        <a mat-raised-button class="gutgesagt-primary-dark" routerLink="/einwerfen" data-testid="fund-einwerfen">
          <app-zeichen [z]="icons.einwerfen" /> {{ einwerfenTitel }}
        </a>
      </section>

      @if (erstesMal() === true) {
        <ng-container *ngTemplateOutlet="runde"></ng-container>
        <details class="aufklapp rest" data-testid="fund-rest" data-rundgang="kommentar-schreiben">
          <summary>
            <h2 id="fund-verfassen-titel" class="fund-titel">Direkt verfassen</h2>
            <mat-icon class="aufklapp-pfeil" aria-hidden="true">expand_more</mat-icon>
          </summary>
          <div class="rest-inhalt">
            <ng-container *ngTemplateOutlet="formen"></ng-container>
          </div>
        </details>
      } @else if (erstesMal() === false) {
        <ng-container *ngTemplateOutlet="verfassen"></ng-container>
        <ng-container *ngTemplateOutlet="runde"></ng-container>
        <ng-container *ngTemplateOutlet="funde"></ng-container>
      }

      <ng-template #verfassen>
        <section aria-labelledby="fund-verfassen-titel" data-rundgang="kommentar-schreiben">
          <h2 id="fund-verfassen-titel" class="fund-titel">Direkt verfassen</h2>
          <ng-container *ngTemplateOutlet="formen"></ng-container>
        </section>
      </ng-template>

      <ng-template #formen>
        <ul class="typ-liste">
          @for (t of haupt; track t.typ) {
            <ng-container *ngTemplateOutlet="zeile; context: { t: t }"></ng-container>
          }
        </ul>
        <!-- Zustand wird bewusst nicht gemerkt: Jeder Besuch beginnt zugeklappt -->
        <details class="weitere" data-testid="fund-weitere">
          <summary>Weitere Formen</summary>
          <ul class="typ-liste">
            @for (t of weitere; track t.typ) {
              <ng-container *ngTemplateOutlet="zeile; context: { t: t }"></ng-container>
            }
          </ul>
        </details>
        <ng-template #zeile let-t="t">
          <li>
            <a class="typ-zeile" [routerLink]="pfad(t.typ)" [attr.data-testid]="'fund-' + t.typ">
              <app-zeichen class="typ-icon" [z]="t.icon" />
              <span class="typ-text">
                <span class="typ-titel">{{ label(t.typ) }}</span>
                <span class="typ-satz">{{ beschreibung(t.typ) }}</span>
              </span>
            </a>
          </li>
        </ng-template>
      </ng-template>

      <ng-template #runde>
        @if (rundeZeigen()) {
          <div class="typ-liste runde">
            <a class="typ-zeile" [routerLink]="rundePfad" data-testid="fund-themen-runde">
              <app-zeichen class="typ-icon" z="etikett" />
              <span class="typ-text">
                <span class="typ-titel">{{ rundeTexte.karteKnopf }}</span>
                <span class="typ-satz">{{ rundeTexte.einstiegSatz }}</span>
              </span>
            </a>
          </div>
        }
      </ng-template>

      <ng-template #funde>
        <section aria-labelledby="fund-eigene">
          <h2 id="fund-eigene" class="fund-titel">Deine Funde</h2>
          <app-meine-einwuerfe></app-meine-einwuerfe>
        </section>
      </ng-template>
    </div>
  `,
  styleUrls: ['../shared/aufklapp.css'],
  styles: [`
    :host { display: block; }
    /* Dunkel: nur die Schrittreihe ist gelb gefüllt, der Hauptknopf steht in Tanne mit heller Schrift */
    :host-context(html[data-theme='dark']) a.mat-mdc-raised-button[data-testid='fund-einwerfen'] {
      --mdc-protected-button-container-color: #005437;
      --mdc-protected-button-label-text-color: #ffffff;
      --mat-button-protected-container-color: #005437;
      background-color: #005437 !important; color: #ffffff !important;
    }
    .fund-seite { display: flex; flex-direction: column; gap: var(--spacing-lg, 24px); }
    .fund-titel { margin: 0 0 var(--spacing-sm, 8px); }
    .fund-satz { margin: 0 0 var(--spacing-md, 16px); color: var(--text-leise); }
    section > a[mat-raised-button] { min-height: 44px; }
    .typ-liste { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; grid-template-columns: 1fr; }
    @media (min-width: 700px) { .typ-liste { grid-template-columns: 1fr 1fr; } }
    .typ-zeile { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 8px 12px; box-sizing: border-box;
      border: 1px solid var(--feldrand); border-radius: 12px; background: var(--flaeche); color: var(--text); text-decoration: none; }
    .typ-zeile:hover { background: var(--primaer-tint); }
    .typ-zeile:focus-visible { outline: 3px solid var(--akzent-tanne); outline-offset: 2px; }
    .typ-icon { font-size: 24px; flex: none; }
    .typ-text { display: flex; flex-direction: column; min-width: 0; }
    .typ-titel { font-weight: 700; }
    .weitere { margin-top: 8px; }
    .weitere summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; font-weight: 600; color: var(--primaer-text); }
    .weitere .typ-liste { margin-top: 8px; }
    /* Abstand wie zwischen den Kacheln statt wie zwischen Abschnitten (gap der Seite) */
    .runde { margin-top: calc(var(--spacing-sm, 8px) - var(--spacing-lg, 24px)); }
    /* Nicht .weitere: deren Abstand zur Liste gälte auch für „Antwort“ darin */
    /* Luft für den Fokusrahmen, ohne die Überschrift aus der Flucht zu rücken */
    .rest > summary { padding-inline: 8px; margin-inline: -8px; }
    .rest-inhalt { margin-top: var(--spacing-sm, 8px); }
    .typ-satz { color: var(--text-leise); font-size: 14px; }
  `],
})
export class MitschreibenFundComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly funktionen = inject(FunktionenService);
  private readonly themenService = inject(ThemenService);

  readonly icons = KETTEN_ICONS;
  readonly einwerfenTitel = EINWERFEN_TITEL;
  readonly fangkorbKurz = FANGKORB_KURZ;
  /** Nur „Antwort“ steht offen da; Hintergrundinfo, Bild und Post stehen hinter „Weitere Formen“. */
  readonly haupt = TYPEN.filter((t) => t.typ === 'commentary');
  readonly weitere = TYPEN.filter((t) => t.typ !== 'commentary');
  readonly label = typLabel;
  readonly beschreibung = typBeschreibung;
  readonly pfad = (typ: FormularTyp): string => FORMULAR_PFAD[typ];
  readonly rundeTexte = SORTIERRUNDE_TEXTE;
  readonly rundePfad = ROUTES.SORTIERRUNDE;
  /** Ob die Zeile zur Themen-Runde steht; bis der Server geantwortet hat und bei Fehlern nicht. */
  readonly rundeZeigen = signal(false);
  private rundeGefragt = false;
  private readonly beitraege = inject(MeineBeitraegeService);
  private readonly einwuerfe = inject(EinwurfService);
  /** true: erstes Mitschreiben, Rest eingeklappt; null: noch nicht bekannt. Ohne Schalter false. */
  readonly erstesMal: Signal<boolean | null> = this.erstesMalErmitteln();

  /**
   * Fällt einmal je Besuch: Nur wenn der Stand der Funktionen schon da und der Schalter an
   * ist, wird nach eigenen Beiträgen und Funden gefragt (weder noch: erstes Mal).
   */
  private erstesMalErmitteln(): Signal<boolean | null> {
    const an = this.funktionen.an(NACH_UND_NACH_SCHALTER);
    if (!this.funktionen.geladen() || !an()) {
      return signal(false);
    }
    return toSignal(
      forkJoin([this.beitraege.meineBeitraege(1, 1), this.einwuerfe.eigeneLaden(1, 1)]).pipe(
        timeout(BESTAND_WARTEN_MS),
        map(([b, e]) => !seiteHatEtwas(b) && !seiteHatEtwas(e)),
        catchError(() => of(false)),
      ),
      { initialValue: null },
    );
  }

  /** Alte Adressen `?form=<typ>` und `?panel=<typ>`: gleich ins Formular, ohne Verlaufseintrag. */
  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const typ = [params.get('form'), params.get('panel')].find(istFormularTyp);
      if (typ) {
        void this.router.navigate([FORMULAR_PFAD[typ]], {
          queryParams: aussageParameter(null, params.get(SUCHTEXT_PARAM)),
          replaceUrl: true,
        });
      } else {
        this.rundePruefen();
      }
    });
  }

  /**
   * Fragt einmal je Besuch nach Aussagen ohne Thema, bei ausgeschaltetem Schalter `sortierrunde`
   * gar nicht. Die Antwort lässt die eigenen Aussagen schon weg, wie die Runde selbst.
   */
  private rundePruefen(): void {
    if (this.rundeGefragt) {
      return;
    }
    this.rundeGefragt = true;
    this.funktionen
      .stand$('sortierrunde')
      .pipe(
        take(1),
        switchMap((an) => (an === false ? EMPTY : this.themenService.sortierrunde())),
        catchError(() => EMPTY),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((runde) => this.rundeZeigen.set(runde.aktiv && runde.aussagen.length >= SORTIERRUNDE_AUSSAGEN));
  }
}
