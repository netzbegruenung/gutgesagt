import { Component, EventEmitter, Input, Output } from '@angular/core';

import { KartenDaten, KartenVariante } from './karten-daten';

/**
 * Ersatz fuer app-beitragskarte in Specs, die nur pruefen, ob und womit eine Karte
 * gerendert wird. Die echte Karte zieht Abstimmen, Kopieren und Melden samt Diensten
 * mit; die sind in beitragskarte.component.spec.ts abgedeckt.
 */
@Component({
  selector: 'app-beitragskarte',
  standalone: true,
  template: '<article class="karte-stub"><h3 class="karte-titel" [attr.tabindex]="titelFokussierbar ? -1 : null">{{ daten?.titel }}</h3></article>',
})
export class BeitragskarteStubComponent {
  @Input() daten?: KartenDaten;
  @Input() variante: KartenVariante = 'voll';
  @Input() vorschau = false;
  @Input() abstimmenSichtbar = true;
  @Input() ansichtVerlinkt = true;
  @Input() teilbar: boolean | undefined = undefined;
  @Input() teilenAlsKnopf = false;
  @Input() titelEbene: 3 | 4 = 3;
  @Input() antwortAufZeigen = true;
  @Input() schlank = false;
  @Input() schlicht = false;
  @Input() aufklappbar = false;
  @Input() aussageEingeklappt = false;
  @Input() unpassendMelden = false;
  @Input() nutzungZeigen = true;
  @Input() angabenRechts = false;
  @Input() namenStil: 'leise' | 'voll' = 'leise';
  @Output() unpassend = new EventEmitter<KartenDaten>();
  @Output() kennzahlen = new EventEmitter<unknown>();
  @Input() titelFokussierbar = false;
  @Input() einstieg = false;
}
