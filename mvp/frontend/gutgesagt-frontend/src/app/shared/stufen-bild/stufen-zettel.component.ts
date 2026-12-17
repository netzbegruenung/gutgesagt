import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { FundArt } from './stufen-bild';

/**
 * Der Zettel um den Fund in der Karte des Stapels (Stufen-Bild V3, GLOSSARY.md „Stufen-Bild“):
 * Papier mit Klebestreifen, unten abgerissen. Der Inhalt (Zitat, Link) kommt von aussen.
 * `klein`: ab Stufe 2 auf zwei Zeilen gekuerzt, damit Blase und Karte darunter Platz haben.
 *
 * Das Aussehen steht nur hier (Klasse `.stufe-zettel`, je Art ein Block): Die Gestaltung kommt
 * aus drei Entwuerfen (Sebastian 17.12.2026) und wird dann an dieser einen Stelle eingesetzt;
 * eine zweite Art (Braunbrocken, Fundstueck-Woche) ist nur eine weitere Klasse `art-…`.
 */
@Component({
  selector: 'app-stufen-zettel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stufe-zettel-innen"><ng-content></ng-content></div>`,
  styleUrls: ['./stufen-zettel.component.css'],
  host: {
    '[class]': "'stufe-zettel art-' + art()",
    '[class.stufe-zettel--klein]': 'klein()',
  },
})
export class StufenZettelComponent {
  readonly art = input<FundArt>('gold');
  readonly klein = input(false);
}
