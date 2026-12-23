import { Component, Input } from '@angular/core';

import { ThemenAufklapperComponent } from '../shared/themen/themen-aufklapper.component';
import { ThemenAuswahlComponent } from '../shared/themen/themen-auswahl.component';
import { ThemenWahl } from './themen-wahl';

/**
 * „Themen der neuen Aussage“ (#455) in den Beitragsformularen. Mit dem Schalter formular_reiter
 * eingeklappt hinter „Thema (optional)“ wie beim Ablegen, sonst offen wie bisher.
 */
@Component({
  selector: 'app-themen-neue-aussage',
  standalone: true,
  imports: [ThemenAufklapperComponent, ThemenAuswahlComponent],
  template: `
    @if (wahl.eingeklappt()) {
      <app-themen-aufklapper bereichId="aussage-themen-auswahl" [themen]="wahl.liste" [gewaehlt]="gewaehlt"
                             [offen]="wahl.offen" (offenChange)="wahl.umschalten()">
        @if (wahl.offen) {
          <app-themen-auswahl [themen]="wahl.liste" [gewaehlt]="gewaehlt" [vorschlaege]="wahl.themenVorschlaege.vorschlaege"
                              [beschriftung]="beschriftung" [immerOffen]="true" (gewaehltChange)="wahl.setzen($event)"></app-themen-auswahl>
        }
      </app-themen-aufklapper>
    } @else {
      <span class="feld-beschriftung">{{ beschriftung }}</span>
      <app-themen-auswahl [themen]="wahl.liste" [gewaehlt]="gewaehlt" [vorschlaege]="wahl.themenVorschlaege.vorschlaege"
                          [beschriftung]="beschriftung" (gewaehltChange)="wahl.setzen($event)"></app-themen-auswahl>
    }
  `,
  styles: `
    .feld-beschriftung {
      color: var(--text-leise);
      font-size: 0.875rem;
    }
  `,
})
export class ThemenNeueAussageComponent {
  @Input({ required: true }) wahl!: ThemenWahl;
  @Input() gewaehlt: string[] = [];
  readonly beschriftung = 'Themen der neuen Aussage';
}
