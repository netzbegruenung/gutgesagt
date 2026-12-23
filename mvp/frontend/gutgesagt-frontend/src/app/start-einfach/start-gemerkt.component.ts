import { ChangeDetectionStrategy, Component, DestroyRef, Injector, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { from, of } from 'rxjs';
import { catchError, map, mergeMap, toArray } from 'rxjs/operators';

import { ausEinzelansicht } from '../beitragskarte/karten-daten';
import { ContentService } from '../services/content.service';
import { MerklisteService } from '../services/merkliste.service';
import { ROUTES } from '../shared/constants/app.constants';
import * as T from './start-einfach-texte';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/** Der Abschnitt zeigt höchstens so viele gemerkte Antworten (die zuletzt gemerkten). */
export const GEMERKT_HOECHSTENS = 3;

/** So viele Einträge werden geladen, damit eine entfernte oder nicht mehr lesbare Antwort die Reihe nicht verkürzt. */
const GEMERKT_LADEN = GEMERKT_HOECHSTENS + 3;

/** Eine gemerkte Antwort als Karte: die Aussage oder der Titel, dahinter der Link zur Antwort. */
export interface GemerktKarte {
  id: string;
  titel: string;
}

/**
 * Der Abschnitt „Gemerkt“ auf dem Finden-Start (Navigation v1.9.0): die zuletzt gemerkten
 * Antworten als schlichte Karten, dieselben Daten wie der frühere Reiter „Gemerkt“ in „Meine
 * Beiträge“ (Merkliste, #758). Ohne Konto, ohne Einwilligung, bei ausgeschaltetem Schalter
 * und ohne Einträge steht hier nichts; was nicht mehr da ist (404), fehlt still.
 */
@Component({
  selector: 'app-start-gemerkt',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ZeichenComponent, RouterLink],
  template: `
    @if (karten().length) {
      <section id="gemerkt" class="gemerkt" aria-labelledby="gemerkt-titel" data-testid="gemerkt">
        <h2 id="gemerkt-titel" class="titel">{{ T.GEMERKT }}</h2>
        <ul class="karten" role="list">
          @for (k of karten(); track k.id) {
            <li>
              <a class="karte hover-karte" [routerLink]="[beitrag, k.id]" data-testid="gemerkt-karte">
                <app-zeichen class="stern" z="lesezeichen" />
                <span class="text">
                  <b>{{ k.titel }}</b>
                  <span class="klein">{{ T.ANTWORT_ANSEHEN }}</span>
                </span>
              </a>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styleUrl: './start-gemerkt.component.css',
})
export class StartGemerktComponent {
  protected readonly T = T;
  protected readonly beitrag = ROUTES.BEITRAG;
  private readonly merkliste = inject(MerklisteService);
  private readonly content = inject(ContentService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private angesteuert = false;
  private readonly geladen = signal(new Map<string, GemerktKarte>());

  /** In der Reihenfolge der Merkliste; Entfernte verschwinden sofort. */
  readonly karten = computed(() => {
    const geladen = this.geladen();
    return this.merkliste
      .eintraege()
      .map((e) => geladen.get(e.content_id))
      .filter((k): k is GemerktKarte => !!k)
      .slice(0, GEMERKT_HOECHSTENS);
  });

  constructor() {
    // „#gemerkt“ (Link „Ansehen“, alte Adresse ?tab=gemerkt): Der Abschnitt entsteht erst nach dem Laden,
    // der Router sucht den Anker davor. Darum hier einmal gezielt dorthin rollen.
    effect(() => {
      if (!this.karten().length || this.angesteuert) return;
      this.angesteuert = true;
      if (this.router.parseUrl(this.router.url).fragment !== 'gemerkt') return;
      afterNextRender(() => this.zumAbschnitt(), { injector: this.injector });
    });
    effect(() => {
      if (this.merkliste.bereit()) {
        untracked(() => this.laden());
      }
    });
  }

  private zumAbschnitt(): void {
    const ruhig = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('gemerkt')?.scrollIntoView({ behavior: ruhig ? 'auto' : 'smooth', block: 'start' });
  }

  private laden(): void {
    this.merkliste
      .laden(true)
      .pipe(
        map((eintraege) => eintraege.filter((e) => e.sichtbar !== false).slice(0, GEMERKT_LADEN)),
        mergeMap((eintraege) =>
          from(eintraege).pipe(
            mergeMap(
              (e) =>
                this.content.beitragLaden(e.content_id).pipe(
                  map((beitrag) => {
                    const daten = ausEinzelansicht(beitrag);
                    const titel = (daten.statement?.text ?? daten.titel ?? daten.text ?? '').trim();
                    return titel ? ({ id: e.content_id, titel: T.kurz(titel, 90) } satisfies GemerktKarte) : null;
                  }),
                  catchError(() => of(null)),
                ),
              GEMERKT_HOECHSTENS,
            ),
            toArray(),
          ),
        ),
        catchError(() => of([] as (GemerktKarte | null)[])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((karten) => {
        const neu = new Map<string, GemerktKarte>();
        karten.forEach((k) => k && neu.set(k.id, k));
        this.geladen.set(neu);
      });
  }
}
