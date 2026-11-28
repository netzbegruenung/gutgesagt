import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

import { VORSCHLAG_TEXTE, VorschlagQuelle } from './vorschlag';

/**
 * Die Zeile unter einem vorbelegten Feld (Entscheidung 28.11.2026): sagt, dass der Text
 * ein Vorschlag aus der vorigen Stufe ist, den man aendern soll, und bietet „Leeren“ fuer
 * alle, die lieber neu anfangen. Der Aufrufer zeigt sie nur, solange der Vorschlag
 * unveraendert im Feld steht, und leert und fokussiert das Feld bei ``leeren``.
 */
@Component({
  selector: 'app-vorschlag-hinweis',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="vorschlag-hinweis">
      <span class="vorschlag-text" [id]="hinweisId">{{ text }}</span>
      <button type="button" class="vorschlag-leeren" aria-label="Vorschlag leeren" (click)="leeren.emit()">Leeren</button>
    </p>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .vorschlag-hinweis {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0 12px;
        margin: 0 0 12px;
        padding: 4px 12px;
        border-left: 3px dashed var(--akzent-tanne);
        font-size: 14px;
        color: var(--text-leise);
      }

      /* Zielgroesse mind. 24 px (WCAG 2.5.8) */
      .vorschlag-leeren {
        min-height: 24px;
        padding: 0 4px;
        border: 0;
        background: none;
        color: var(--akzent-schrift);
        font: inherit;
        text-decoration: underline;
        text-underline-offset: 3px;
        cursor: pointer;
      }

      .vorschlag-leeren:focus-visible {
        outline: 2px solid var(--akzent-tanne);
        outline-offset: 2px;
      }
    `,
  ],
})
export class VorschlagHinweisComponent {
  @Input({ required: true }) quelle!: VorschlagQuelle;
  /** Kennung des Texts, fuer aria-describedby am Feld. */
  @Input() hinweisId = 'vorschlag-hinweis';
  @Output() readonly leeren = new EventEmitter<void>();

  get text(): string {
    return VORSCHLAG_TEXTE[this.quelle];
  }
}
