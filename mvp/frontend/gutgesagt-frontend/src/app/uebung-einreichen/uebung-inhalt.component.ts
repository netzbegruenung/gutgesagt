import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

import { HaeppchenInhalt } from '../services/haeppchen.service';
import { AussageBlaseComponent } from '../shared/aussage-blase/aussage-blase.component';

/** Eine eingereichte Übung zum Lesen, mit allem, was später erscheint. */
@Component({
  imports: [AussageBlaseComponent],
  selector: 'app-uebung-inhalt',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="leise">{{ inhalt.kontext }}</p>
    <p appAussageBlase><strong>„{{ inhalt.aussage }}“</strong></p>
    <ol type="A">
      @for (a of inhalt.antworten; track $index) {
        <li>{{ a.text }} <span class="leise">({{ a.urteil }}{{ inhalt.beste === buchstaben[$index] ? ', beste' : '' }})</span></li>
      }
    </ol>
    <p>{{ inhalt.regel }}</p>
    <p>{{ inhalt.beispiel }}</p>
    <p><strong>{{ inhalt.warum_begriff }}:</strong> {{ inhalt.warum }}</p>
    <p class="leise">Quelle: {{ inhalt.quelle }}</p>
  `,
  styles: [`p { margin: 0 0 8px; } ol { margin: 0 0 8px; padding-left: 24px; } .leise { color: var(--text-leise); }`],
})
export class UebungInhaltComponent {
  @Input({ required: true }) inhalt!: HaeppchenInhalt;
  readonly buchstaben = ['a', 'b', 'c'] as const;
}
