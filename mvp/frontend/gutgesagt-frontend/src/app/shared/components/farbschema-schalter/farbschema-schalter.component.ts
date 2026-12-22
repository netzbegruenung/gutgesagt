import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { FarbschemaService } from '../../../services/farbschema.service';

/**
 * Der Umschalter hell/dunkel im Kopf jeder Seite, Desktop wie Handy, auch ohne Konto (Entscheidung
 * Maintainer 22.12.2026: „wieder sehr prominent“; seit v1.9.0 stand er nur im Profilmenue). Ein
 * Schieber mit Sonne und Mond: Der Knauf liegt auf dem, was gerade gilt.
 */
@Component({
  selector: 'app-farbschema-schalter',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="schalter"
      role="switch"
      aria-label="Dunkle Ansicht"
      [attr.aria-checked]="farbschema.dunkel()"
      [title]="farbschema.dunkel() ? 'Hell anzeigen' : 'Dunkel anzeigen'"
      (click)="farbschema.umschalten()"
      data-testid="farbschema-schalter"
    >
      <span class="bahn" aria-hidden="true">
        <span class="knauf"></span>
        <img class="zeichen" src="perlen/sonne.svg" alt="" width="18" height="18">
        <img class="zeichen" src="perlen/mond.svg" alt="" width="18" height="18">
      </span>
    </button>
  `,
  styleUrls: ['./farbschema-schalter.component.css'],
})
export class FarbschemaSchalterComponent {
  protected readonly farbschema = inject(FarbschemaService);
}
