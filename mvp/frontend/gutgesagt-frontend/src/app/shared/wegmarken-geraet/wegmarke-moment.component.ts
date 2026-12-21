import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs/operators';

import { FeierKeimComponent } from '../feier/feier-keim.component';
import { FORTSCHRITT_TAB_PARAM, ROUTES } from '../constants/app.constants';
import { WegmarkenGeraetService } from './wegmarken-geraet.service';
import { BuehneService } from '../buehne/buehne.service';

/** Höhe der Karte am Handy, für die Frage, ob sie unten Kopieren verdeckt. */
const MOMENT_HOEHE_PX = 180;

/**
 * Der kleine Moment nach dem letzten Schritt eines Rundgangs (Wegmarke „Neugier befriedigt“,
 * 28.11.2026): unten auf der Seite eine Karte mit dem Keim wie bei „Lücke zu!“, Name,
 * Untertitel und Beschreibung. Ohne Ton (keinen FeierTon), angesagt über role="status" (nur
 * der kurze Satz „Neue Wegmarke: …“);
 * der Fokus bleibt, wo er ist. Mit Vermerk (angemeldet, Spielgefühl ab „Nur für mich“) ein
 * Link zur Seite „Fortschritt“, Reiter Meilensteine, wo das Medaillon „auf diesem Gerät“ steht. Weg mit „Schließen“
 * oder Escape, mit einem Tipp auf die Karte, beim nächsten Seitenwechsel oder nach spätestens 10 Sekunden
 * (MOMENT_FRIST_MS); dann ist die Bühne wieder frei. Der Meilenstein bleibt unter „Fortschritt“ zu finden.
 */
@Component({
  selector: 'app-wegmarke-moment',
  standalone: true,
  imports: [FeierKeimComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.oben]': 'oben()' },
  template: `
    <!-- Nur ein kurzer Satz in der Live-Region, die Karte daneben (Review: keine Knöpfe vorlesen) -->
    <p class="cdk-visually-hidden" role="status">{{ ansage() }}</p>
    <div class="ansage">
      @if (dienst.moment(); as m) {
        <section class="wegmarke-moment" aria-labelledby="wegmarke-moment-titel" (click)="dienst.schliessen()"
          (mouseenter)="dienst.pausieren()" (mouseleave)="dienst.fortsetzen()" (focusin)="dienst.pausieren()" (focusout)="dienst.fortsetzen()">
          <app-feier-keim class="wegmarke-moment-keim"></app-feier-keim>
          <div class="wegmarke-moment-text">
            <p class="wegmarke-moment-art">Neuer Meilenstein</p>
            <h2 id="wegmarke-moment-titel" class="wegmarke-moment-titel">{{ m.wegmarke.name }}</h2>
            <p class="wegmarke-moment-untertitel">{{ m.wegmarke.untertitel }}</p>
            <p class="wegmarke-moment-beschreibung">{{ m.wegmarke.beschreibung }}</p>
            @if (m.gemerkt) {
              <p class="wegmarke-moment-gemerkt">
                Gemerkt auf diesem Gerät, unter
                <a [routerLink]="fortschritt" [queryParams]="meilensteineReiter" (click)="dienst.schliessen()">Fortschritt</a>.
              </p>
            }
          </div>
          <button type="button" class="wegmarke-moment-schliessen" (click)="dienst.schliessen()">Schließen</button>
        </section>
      }
    </div>
  `,
  styles: [
    `
      :host {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        z-index: 1000;
        display: flex;
        justify-content: center;
        padding: 0 16px calc(16px + var(--unterleiste-sichtbar, 0px));
        pointer-events: none;
      }
      /* Kopieren bleibt frei (Bühne): Verdeckte die Karte unten einen Kopieren-Knopf, steht sie oben */
      :host(.oben) {
        top: calc(var(--kopf-klebt, 0px) + 8px);
        bottom: auto;
        padding-bottom: 0;
      }
      .ansage {
        width: 100%;
        max-width: 440px;
      }
      .wegmarke-moment {
        pointer-events: auto;
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 4px 12px;
        align-items: center;
        padding: 16px;
        border: 1px solid var(--akzent-tanne);
        border-radius: 12px;
        background: var(--primaer-tint);
        color: var(--text);
        box-shadow: var(--ebene-3-schatten);
      }
      .wegmarke-moment-keim {
        width: 72px;
      }
      .wegmarke-moment-keim ::ng-deep svg {
        width: 72px;
        height: 58px;
      }
      .wegmarke-moment-text p {
        margin: 0;
      }
      .wegmarke-moment-art {
        font-size: var(--schrift-meta);
        color: var(--text-leise);
      }
      .wegmarke-moment-titel {
        margin: 0;
        font-family: GrueneType, Roboto, sans-serif;
        font-weight: 400;
        font-size: 1.6rem;
        line-height: 1.1;
        color: var(--akzent-schrift);
      }
      .wegmarke-moment-untertitel {
        font-style: italic;
        color: var(--text-leise);
      }
      .wegmarke-moment-beschreibung,
      .wegmarke-moment-gemerkt {
        margin-top: 4px !important;
        font-size: 14px;
      }
      .wegmarke-moment-gemerkt a {
        color: var(--primaer-text);
      }
      .wegmarke-moment-schliessen {
        grid-column: 1 / -1;
        justify-self: end;
        min-height: 44px;
        padding: 0 16px;
        border: 1px solid var(--akzent-tanne);
        border-radius: 22px;
        background: var(--flaeche);
        color: var(--text);
        font: inherit;
        cursor: pointer;
      }
      .wegmarke-moment-schliessen:focus-visible {
        outline: 2px solid var(--primaer-text);
        outline-offset: 2px;
      }
      @media (prefers-reduced-motion: no-preference) {
        .wegmarke-moment {
          animation: wegmarke-auf 250ms ease-out both;
        }
      }
      @keyframes wegmarke-auf {
        from {
          opacity: 0;
          transform: translateY(12px);
        }
      }
    `,
  ],
})
export class WegmarkeMomentComponent {
  readonly dienst = inject(WegmarkenGeraetService);
  readonly fortschritt = ROUTES.FORTSCHRITT;
  readonly meilensteineReiter = { [FORTSCHRITT_TAB_PARAM]: 'meilensteine' };
  /** Was Screenreader hören: „Neuer Meilenstein: Neugier befriedigt“. */
  readonly ansage = computed(() => {
    const m = this.dienst.moment();
    return m ? `Neuer Meilenstein: ${m.wegmarke.name}` : '';
  });

  /** Escape schließt den Moment, damit er nichts verdeckt (WCAG 2.4.11). */
  @HostListener('document:keydown.escape')
  escape(): void {
    if (this.dienst.moment()) {
      this.dienst.schliessen();
    }
  }

  /** Unten läge die Karte über einem Kopieren-Knopf: dann oben (Bühne, Kopieren bleibt frei). */
  readonly oben = signal(false);

  constructor() {
    const buehne = inject(BuehneService);
    effect(() => {
      if (this.dienst.moment()) {
        untracked(() => this.oben.set(buehne.lage(MOMENT_HOEHE_PX) === 'oben'));
      }
    });
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationStart),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => this.dienst.schliessen());
  }
}
