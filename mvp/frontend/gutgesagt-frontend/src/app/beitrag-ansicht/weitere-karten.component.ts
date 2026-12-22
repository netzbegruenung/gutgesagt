import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { NetzStandService } from '../netz/netz-stand';
import { UebergangService } from '../netz/uebergang';
import { ROUTES } from '../shared/constants/app.constants';
import { HAND, SCHATTEN } from '../shared/marke/hand';
import { TEXTE } from '../start-raster/raster';
import { WeitereKarte } from './weitere-karten';

export const WEITERE_ANTWORTEN = 'Weitere Antworten zu dieser Aussage';
export const AEHNLICHE_FRAGEN = 'Ähnliche Fragen';
export const WEITERE_UND_AEHNLICHE = 'Weitere Antworten und ähnliche Fragen';

/**
 * Weitere Antworten und ähnliche Fragen auf /beitrag/:id (Sebastian 22.12.2026): dieselben Karten wie
 * im Raster der Startseite, am Desktop rechts zweispaltig, am Handy unter der Auswertung. Ein Tipp
 * dreht die Karte zur Beitragsseite um. Zeiger oder Fokus heben ihren Punkt im Netz der Seite hervor.
 */
@Component({
  selector: 'app-weitere-karten',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (karten().length) {
      <section aria-labelledby="weitere-karten-titel">
        <h2 id="weitere-karten-titel" class="weitere-titel">{{ titel() }}</h2>
        <ul class="karten" role="list">
          @for (k of karten(); track k.id) {
            <li class="kachel antwort hover-drehen" data-testid="weitere-karte">
              <!-- Die Frage nur, wenn sie eine andere ist als die der Seite (Sebastian 22.12.2026) -->
              @if (k.art === 'aehnlich') {
                <div class="nachricht frage">
                  <h3 class="zeilen"><ng-container [ngTemplateOutlet]="link" [ngTemplateOutletContext]="{ k, text: '„' + k.aussage + '“' }" /></h3>
                </div>
              }
              <div class="nachricht antwort" [class.allein]="k.art === 'weitere'">
                @if (k.art === 'aehnlich') {
                  <p class="blase zeilen"><span class="visually-hidden">{{ T.antwort }}</span>{{ k.text }}</p>
                } @else {
                  <h3 class="blase zeilen"><ng-container [ngTemplateOutlet]="link" [ngTemplateOutletContext]="{ k, text: k.text }" /></h3>
                }
                <span class="reaktion" aria-hidden="true"><svg viewBox="0 0 32 32" width="16" height="16"><path [attr.d]="HAND"/><path class="schatten" [attr.d]="SCHATTEN"/></svg></span>
              </div>
              <span class="pfeil seitlich" aria-hidden="true">›</span>
            </li>
          }
        </ul>
      </section>
    }
    <ng-template #link let-k="k" let-text="text"><a class="weitere-link" [routerLink]="[beitragPfad, k.id]" (click)="umdrehen(k, $event)"
        (mouseenter)="markieren(k.id)" (mouseleave)="markieren(null)" (focus)="markieren(k.id)" (blur)="markieren(null)">{{ text }}</a></ng-template>
  `,
  styleUrls: ['../shared/gespraech-karte.css'],
  styles: [
    `
      :host { display: block; }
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
  readonly titel = computed(() => {
    const arten = new Set(this.karten().map((k) => k.art));
    return arten.size > 1 ? WEITERE_UND_AEHNLICHE : arten.has('aehnlich') ? AEHNLICHE_FRAGEN : WEITERE_ANTWORTEN;
  });

  readonly T = TEXTE;
  readonly HAND = HAND;
  readonly SCHATTEN = SCHATTEN;
  readonly beitragPfad = ROUTES.BEITRAG;
  private readonly netzStand = inject(NetzStandService);
  private readonly uebergang = inject(UebergangService);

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
