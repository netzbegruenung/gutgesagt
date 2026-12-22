import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

import { MiteinanderPlatz } from '../services/miteinander.service';

/**
 * Die Plätze der kleinen Rangliste und der Rangliste im Team (Entwurf 22.12.2026): je Person
 * eine Zeile, die eigene als „Du“ hervorgehoben. Reine Anzeige, keine Knöpfe.
 */
@Component({
  selector: 'app-miteinander-plaetze',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol [attr.aria-label]="titel">
      <li *ngFor="let p of plaetze" [class.ich]="p.ich" data-testid="miteinander-platz">
        <span class="platz">{{ p.platz }}</span>
        <span class="name">{{ p.ich ? 'Du' : p.name }}</span>
        <span class="zahl">{{ p.zahl }}<span *ngIf="einheit === 'antworten'"> {{ p.zahl === 1 ? 'Antwort' : 'Antworten' }}</span><span *ngIf="einheit === 'punkte'" class="cdk-visually-hidden"> Punkte</span></span>
      </li>
    </ol>
  `,
  styles: [
    `
      ol { display: flex; flex-direction: column; gap: 6px; margin: 0 0 12px; padding: 0; list-style: none; }
      li {
        display: flex;
        align-items: baseline;
        gap: 8px;
        min-width: 0;
        padding: 9px 12px;
        border: 1px solid var(--linie);
        border-radius: 10px;
        background: var(--flaeche);
      }
      /* Die eine gelbe Fläche des Bildschirms; im Dunkeln dunkel mit gelbem Rand */
      li.ich { padding: 8px 11px; border: 2px solid var(--akzent-tanne); background: var(--kopf); color: var(--text); }
      .platz { flex: none; min-width: 2.5ch; font-weight: 700; }
      .name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .zahl { flex: none; font-weight: 700; }
    `,
  ],
})
export class MiteinanderPlaetzeComponent {
  @Input({ required: true }) plaetze!: readonly MiteinanderPlatz[];
  @Input({ required: true }) einheit!: 'punkte' | 'antworten';
  /** Name der Liste für Screenreader. */
  @Input({ required: true }) titel!: string;
}
