import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { NetzStandService } from '../netz/netz-stand';
import { UebergangService } from '../netz/uebergang';
import { ROUTES } from '../shared/constants/app.constants';
import { HAND, SCHATTEN } from '../shared/marke/hand';
import { BlockiertAusblenden } from '../services/blockieren.service';
import { BLASE_ANTWORT } from '../start-einfach/start-einfach-texte';
import { WeitereKarte } from './weitere-karten';
import { AussageBlaseComponent } from '../shared/aussage-blase/aussage-blase.component';

export const WEITERE_ANTWORTEN = 'Weitere Antworten zu dieser Aussage';
export const AEHNLICHE_FRAGEN = 'Ähnliche Fragen';
/** So viele Karten je Gruppe, dann „Alle anzeigen“ (Maintainer 22.12.2026). */
export const ZUERST = 3;

/**
 * Weitere Antworten und ähnliche Fragen auf /beitrag/:id (Maintainer 22.12.2026): Karten aus Frage und Antwort, am Desktop rechts zweispaltig, am Handy unter der Auswertung. Ein Tipp
 * dreht die Karte zur Beitragsseite um. Zeiger oder Fokus heben ihren Punkt im Netz der Seite hervor.
 */
@Component({
  selector: 'app-weitere-karten',
  standalone: true,
  imports: [AussageBlaseComponent, NgTemplateOutlet, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (g of gruppen(); track g.art) {
      <section [attr.aria-labelledby]="'karten-' + g.art" [attr.data-gruppe]="g.art">
        <h2 [id]="'karten-' + g.art" class="weitere-titel">{{ g.titel }}</h2>
        <ul class="karten" role="list">
          @for (k of g.sichtbar; track k.id) {
            <li class="kachel antwort hover-drehen" data-testid="weitere-karte">
              <!-- Die Frage nur, wenn sie eine andere ist als die der Seite (Maintainer 22.12.2026) -->
              @if (k.art === 'aehnlich') {
                <div appAussageBlase class="nachricht frage">
                  <h3 class="zeilen"><ng-container [ngTemplateOutlet]="link" [ngTemplateOutletContext]="{ k, text: '„' + k.aussage + '“' }" /></h3>
                </div>
              }
              <div class="nachricht antwort" [class.allein]="k.art === 'weitere'">
                @if (k.art === 'aehnlich') {
                  <p class="blase zeilen"><span class="visually-hidden">{{ antwortWort }}</span>{{ k.text }}</p>
                } @else {
                  <h3 class="blase zeilen"><ng-container [ngTemplateOutlet]="link" [ngTemplateOutletContext]="{ k, text: k.text }" /></h3>
                }
                <span class="reaktion" aria-hidden="true"><svg viewBox="0 0 32 32" width="16" height="16"><path [attr.d]="HAND"/><path class="schatten" [attr.d]="SCHATTEN"/></svg></span>
              </div>
              <span class="pfeil seitlich" aria-hidden="true">›</span>
            </li>
          }
        </ul>
        @if (g.sichtbar.length < g.alle) {
          <button type="button" class="alle" (click)="alleZeigen(g.art)">Alle anzeigen<span class="visually-hidden">: {{ g.titel }}</span></button>
        }
      </section>
    }
    <ng-template #link let-k="k" let-text="text"><a class="weitere-link" [routerLink]="[beitragPfad, k.id]" (click)="umdrehen(k, $event)"
        (mouseenter)="markieren(k.id)" (mouseleave)="markieren(null)" (focus)="markieren(k.id)" (blur)="markieren(null)">{{ text }}</a></ng-template>
  `,
  styleUrls: ['../shared/gespraech-karte.css'],
  styles: [
    `
      :host { display: block; }
      section + section { margin-top: 24px; }
      .alle {
        min-height: 44px; margin-top: 4px; padding: 0 8px 0 0; border: 0; background: none; color: var(--primaer-text);
        font: inherit; font-size: var(--schrift-link); text-decoration: underline; text-underline-offset: 3px; cursor: pointer;
      }
      .alle:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; border-radius: 4px; }
      .weitere-titel { margin: 0 0 12px; font-size: 1.125rem; }
      .kachel p { margin: 0; }
      /* Ohne Frage trägt die Antwort den Link: Die Blase ist dann nicht positioniert, damit seine Klickfläche
         die ganze Karte füllt; der Daumen sitzt trotzdem an derselben Stelle */
      .nachricht.antwort.allein { position: static; display: flex; flex-direction: column; }
      .allein h3 { font-weight: 400; line-height: 1.4; }
      .allein .reaktion { position: relative; right: auto; bottom: auto; align-self: flex-end; margin: 1px -4px -27px 0; }
      .karten {
        display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); gap: 14px;
        margin: 0; padding: 0; list-style: none;
      }
    `,
  ],
})
export class WeitereKartenComponent {
  readonly karten = input<WeitereKarte[]>([]);
  /** Der Beitrag der Seite: Bei einem anderen klappt „Alle anzeigen“ wieder zu. */
  readonly beitragId = input<string>();
  private readonly offen = signal<readonly WeitereKarte['art'][]>([]);
  private readonly blockiert = inject(BlockiertAusblenden);
  readonly gruppen = computed(() =>
    ([['weitere', WEITERE_ANTWORTEN], ['aehnlich', AEHNLICHE_FRAGEN]] as const)
      .map(([art, titel]) => {
        const weg = this.blockiert.ausgeblendet();
        const alle = this.karten().filter((k) => k.art === art && !weg.has(k.id));
        return { art, titel, alle: alle.length, sichtbar: this.offen().includes(art) ? alle : alle.slice(0, ZUERST) };
      })
      .filter((g) => g.alle),
  );

  readonly antwortWort = BLASE_ANTWORT;
  readonly HAND = HAND;
  readonly SCHATTEN = SCHATTEN;
  readonly beitragPfad = ROUTES.BEITRAG;
  private readonly netzStand = inject(NetzStandService);
  private readonly uebergang = inject(UebergangService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  constructor() {
    // Ein anderer Beitrag: wieder je drei
    effect(() => {
      this.beitragId();
      untracked(() => this.offen.set([]));
    });
    // Wie gezeigte Beitragskarten angemeldet, damit „Person blockieren“ sie mitnimmt
    effect((aufraeumen) => {
      const ids = this.karten().map((k) => k.id);
      untracked(() => ids.forEach((id) => this.blockiert.anmelden(id)));
      aufraeumen(() => ids.forEach((id) => this.blockiert.abmelden(id)));
    });
  }

  /** Der Knopf verschwindet: Der Fokus geht auf die erste neue Karte. */
  alleZeigen(art: WeitereKarte['art']): void {
    this.offen.update((o) => [...o, art]);
    afterNextRender(
      () => this.host.nativeElement.querySelectorAll<HTMLElement>(`[data-gruppe='${art}'] a.weitere-link`)[ZUERST]?.focus(),
      { injector: this.injector },
    );
  }

  /** Karte unter Zeiger oder Fokus: denselben Punkt im Netz hervorheben (Sternbild der Aussage). */
  markieren(id: string | null): void {
    this.netzStand.markiert.set(id);
  }

  /** Gleich dreht sich die Karte um; nicht mit Zusatztaste (neuer Tab). */
  umdrehen(karte: WeitereKarte, e: MouseEvent): void {
    const li = (e.currentTarget as HTMLElement).closest<HTMLElement>('.kachel');
    if (li && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
      this.uebergang.wechselStarten(karte.id, li);
    }
  }
}
