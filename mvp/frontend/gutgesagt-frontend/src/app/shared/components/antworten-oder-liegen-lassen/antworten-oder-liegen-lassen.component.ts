import { ChangeDetectionStrategy, Component } from '@angular/core';

import { ANTWORTEN_ODER_LIEGEN_LASSEN } from '../../schreibregeln';
import { ZeichenComponent } from '../../zeichen/zeichen.component';

/**
 * „Antworten oder liegen lassen?“ (Review 09.12.2026, Fund 4): drei Lagen mit Icon und Rat
 * statt eines Absatzes, an einer Stelle für Trefferseite, Hilfe und Formularhilfe. Die Frage
 * selbst setzt der Ort darüber (Summary, Absatz), damit jede Seite ihre Überschrift behält.
 */
@Component({
  imports: [ZeichenComponent],
  selector: 'app-antworten-oder-liegen-lassen',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- role="list": ohne Aufzählungszeichen nimmt Safari sonst die Liste weg -->
    <ul class="lagen" role="list">
      @for (z of zeilen; track z.icon) {
        <li>
          <app-zeichen class="icon" [z]="z.icon" />
          <span class="zeile"
            ><span class="lage">{{ z.lage }}</span><span class="pfeil" aria-hidden="true">→</span
            ><span class="cdk-visually-hidden">: </span><span class="rat">{{ z.rat }}</span></span
          >
        </li>
      }
    </ul>
  `,
  styles: [
    `
      .lagen {
        margin: 6px 0 0;
        padding: 0;
        list-style: none;
        text-align: left;
      }

      /* Icon in eigener Spalte, Lage und Rat brechen am Handy darunter um, nicht unters Icon */
      li {
        display: grid;
        grid-template-columns: 1.5em 1fr;
        column-gap: 6px;
        margin: 4px 0;
        line-height: 1.4;
      }

      .icon {
        text-align: center;
      }

      .lage {
        font-weight: bold;
      }

      .pfeil {
        margin: 0 0.35em;
        color: var(--text-leise);
      }
    `,
  ],
})
export class AntwortenOderLiegenLassenComponent {
  readonly zeilen = ANTWORTEN_ODER_LIEGEN_LASSEN.zeilen;
}
