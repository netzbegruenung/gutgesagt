import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { FremdesBildComponent } from '../shared/fremdes-bild/fremdes-bild.component';
import { EigenerText } from './eigene-texte.service';
import { typName } from './eigene-texte.texte';

/**
 * Ein eigener Text mit vollem Wortlaut, für die Person (Auswahl) und für Admins
 * (Löschauftrag). Nichts wird gekürzt. Der Knopf oder das Häkchen kommt per ng-content.
 */
@Component({
  selector: 'app-eigener-text',
  standalone: true,
  imports: [DatePipe, FremdesBildComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="kopf">
      <ng-content></ng-content>
      <p class="meta">
        {{ art }}@if (text.angelegt_am) { · {{ text.angelegt_am | date: 'dd.MM.yyyy' }} }
        @if (text.zustand === 'gesperrt') { · gesperrt }
        @if (text.zustand === 'geloescht') { · schon ausgeblendet, noch gespeichert }
        @if (text.bleibt_ohnehin) { · nach neuer Einwilligung, bleibt an der Person }
      </p>
    </div>
    @if (text.bild_url) {
      <app-fremdes-bild class="bild" [src]="text.bild_url" [alt]="'Bild zu: ' + text.titel"></app-fremdes-bild>
    }
    <dl>
      @for (feld of text.felder; track $index) {
        <dt>{{ feld.name }}</dt>
        <dd>{{ feld.text }}</dd>
      }
    </dl>
    @if (text.hinweis) {
      <p class="hinweis-text">{{ text.hinweis }}</p>
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; overflow-wrap: anywhere; }
    .kopf { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 12px; }
    .meta { margin: 0; font-size: var(--schrift-meta); color: var(--text-leise); }
    .bild { display: block; max-width: 320px; max-height: 240px; margin: 8px 0; object-fit: contain; overflow: hidden; }
    dl { margin: 4px 0 0; }
    dt { font-size: var(--schrift-meta); color: var(--text-leise); margin-top: 8px; }
    dd { margin: 0; white-space: pre-wrap; line-height: 1.45; }
    .hinweis-text { margin: 8px 0 0; font-size: 14px; }
  `],
})
export class EigenerTextComponent {
  @Input({ required: true }) text!: EigenerText;

  get art(): string {
    return typName(this.text);
  }
}
