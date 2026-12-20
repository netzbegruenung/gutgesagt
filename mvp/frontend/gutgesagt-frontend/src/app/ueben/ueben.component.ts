import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs/operators';

import { HaeppchenComponent } from '../haeppchen/haeppchen.component';
import { SpickzettelReiterComponent } from '../meine-beitraege/spickzettel-reiter.component';
import { FunktionenService } from '../services/funktionen.service';
import { HAEPPCHEN_SCHALTER } from '../services/haeppchen.service';
import { ROUTES } from '../shared/constants/app.constants';
import { HAEPPCHEN_GERAET } from '../shared/geraetespeicher-schalter';
import { tabMitTasteWaehlen } from '../shared/tab-tasten';

/** Adresse des Orts „Üben“ (untere Leiste, Kopf am Desktop, Gruß-Blase des Starts). */
export const UEBEN_PFAD = '/ueben';
/** Der Reiter steht in der Adresse als `?tab=spickzettel`; Häppchen ist der Anfang und steht nicht darin. */
export const UEBEN_TAB_PARAM = 'tab';

export type UebenTab = 'haeppchen' | 'spickzettel';

export const UEBEN_TEXTE = {
  name: 'Üben',
  tabs: 'Üben',
  haeppchen: 'Häppchen',
  spickzettel: 'Spickzettel',
} as const;

/**
 * Der Ort „Üben“ (Navigation v1.9.0): eine Hülle mit zwei Reitern, Häppchen und Spickzettel, ohne
 * Schrittreihe. Der Spickzettel gehört nicht mehr zu „Meine“, er ist die Merkhilfe zum Üben. Beide
 * Reiter bleiben nach dem ersten Öffnen stehen, damit eine angefangene Übung beim Wechsel nicht
 * verloren geht. Häppchen (`?art=` wählt die Art) und Spickzettel sind unverändert die Bausteine
 * aus haeppchen/ und meine-beitraege/spickzettel-reiter.component.ts. Ohne Spickzettel (Schalter
 * haeppchen aus oder Speicher im Browser gesperrt) gibt es nur die Häppchen, ohne Reiterzeile.
 */
@Component({
  selector: 'app-ueben',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HaeppchenComponent, SpickzettelReiterComponent],
  styleUrls: ['../shared/tabs.css', './ueben.component.css'],
  template: `
    <div class="ueben sandgrund">
      @if (spickzettelAn()) {
        <!-- Tab-Muster nach WAI-ARIA: ein Tab-Stopp, Pfeiltasten wechseln den Reiter -->
        <div class="spalte">
        <div class="tabs" role="tablist" [attr.aria-label]="T.tabs" (keydown)="taste($event)">
          @for (t of tabs; track t.wert) {
            <button type="button" role="tab" class="tab" [id]="'ueben-tab-' + t.wert"
                    [attr.aria-controls]="'ueben-bereich-' + t.wert"
                    [class.aktiv]="aktiv() === t.wert"
                    [attr.aria-selected]="aktiv() === t.wert"
                    [attr.tabindex]="aktiv() === t.wert ? 0 : -1"
                    (click)="waehlen(t.wert)">{{ t.name }}</button>
          }
        </div>
        </div>
      }
      <div id="ueben-bereich-haeppchen" [attr.role]="spickzettelAn() ? 'tabpanel' : null" [attr.aria-labelledby]="spickzettelAn() ? 'ueben-tab-haeppchen' : null" [hidden]="aktiv() !== 'haeppchen'">
        <app-haeppchen />
      </div>
      @if (spickzettelAn() && spickzettelGeoeffnet()) {
        <div id="ueben-bereich-spickzettel" class="spalte" role="tabpanel" aria-labelledby="ueben-tab-spickzettel" [hidden]="aktiv() !== 'spickzettel'">
          <app-spickzettel-reiter (zuGemerkt)="zuGemerkt()" />
        </div>
      }
    </div>
  `,
})
export class UebenComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly funktionen = inject(FunktionenService);
  private readonly speicher = inject(HAEPPCHEN_GERAET);

  readonly T = UEBEN_TEXTE;
  readonly tabs: ReadonlyArray<{ wert: UebenTab; name: string }> = [
    { wert: 'haeppchen', name: UEBEN_TEXTE.haeppchen },
    { wert: 'spickzettel', name: UEBEN_TEXTE.spickzettel },
  ];

  /** Ob es den Reiter „Spickzettel“ gibt: Schalter haeppchen an und der Speicher im Browser nicht per Not-Aus aus. */
  readonly spickzettelAn = computed(() => this.speicher && this.funktionen.an(HAEPPCHEN_SCHALTER)());

  private readonly gewuenscht = toSignal(
    this.route.queryParamMap.pipe(map((p): UebenTab => (p.get(UEBEN_TAB_PARAM) === 'spickzettel' ? 'spickzettel' : 'haeppchen'))),
    { initialValue: 'haeppchen' as UebenTab },
  );
  readonly aktiv = computed<UebenTab>(() => (this.spickzettelAn() ? this.gewuenscht() : 'haeppchen'));
  /** Ab dem ersten Öffnen bleibt der Spickzettel stehen. */
  private readonly oeffnete = computed(() => this.aktiv() === 'spickzettel');
  private geoeffnet = false;
  readonly spickzettelGeoeffnet = () => (this.geoeffnet ||= this.oeffnete());

  waehlen(tab: UebenTab): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [UEBEN_TAB_PARAM]: tab === 'haeppchen' ? null : tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  taste(event: KeyboardEvent): void {
    const jetzt = this.tabs.findIndex((t) => t.wert === this.aktiv());
    tabMitTasteWaehlen(event, jetzt, this.tabs.length, (ziel) => this.waehlen(this.tabs[ziel].wert));
  }

  /** „Gemerkte Antworten anderer“ stehen jetzt auf dem Finden-Start im Abschnitt „Gemerkt“. */
  zuGemerkt(): void {
    void this.router.navigate([ROUTES.SEARCH], { fragment: 'gemerkt' });
  }
}
