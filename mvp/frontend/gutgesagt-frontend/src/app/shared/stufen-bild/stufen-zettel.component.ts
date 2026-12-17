import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { FundArt } from './stufen-bild';

let naechsteNummer = 0;

/** Wie die Art des Fundes für Screenreader heißt (Name des Zettels). */
const ART_NAME: Readonly<Record<FundArt, string>> = { gold: 'Fund' };

/**
 * Der Zettel des Fundes in der Karte des Stapels (Stufen-Bild V3, GLOSSARY.md „Stufen-Bild“):
 * Papier, unten abgerissen. Art „gold“ ist Z2 „Goldrand + Glanz“ (Sebastian 17.12.2026): heller
 * Zettel, ein Goldrand folgt der Abrisskante, oben rechts ragt das Nugget über die Ecke. Beim
 * ersten Zeigen ploppen zwei Funken auf und ein Glanzstrich zieht über das Papier, nur ohne
 * Wunsch nach weniger Bewegung; sonst stehen die Funken still da. Der Zettel ersetzt das Goldband:
 * Wer es gefunden hat, wann und die Themen stehen klein darin (Inhalt kommt von außen).
 * `klein`: ab Stufe 2 auf zwei Zeilen gekürzt, damit Blase und Karte darunter Platz haben.
 *
 * Das Aussehen hängt nur an den Tokens `--zettel-<art>-*` (custom-theme.scss); eine zweite Art
 * (Braunbrocken, Fundstück-Woche) ist ein weiterer Token-Satz und ein Eintrag in FundArt.
 */
@Component({
  selector: 'app-stufen-zettel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="nugget-ecke" aria-hidden="true">
      <svg viewBox="0 0 40 32" focusable="false">
        <defs>
          <linearGradient [attr.id]="verlauf" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#FFF3A0" />
            <stop offset=".45" stop-color="#F7C948" />
            <stop offset="1" stop-color="#C98A12" />
          </linearGradient>
        </defs>
        <path d="M5 20 L9 10 L18 6 L28 8 L34 16 L31 25 L19 28 L9 27 Z" [attr.fill]="'url(#' + verlauf + ')'" stroke="#8a5a00" stroke-width="1.6" stroke-linejoin="round" />
        <path d="M9 10 L16 15 L28 8 M16 15 L19 28 M16 15 L5 20" stroke="#B57A0C" stroke-width="1.1" fill="none" opacity=".55" />
        <path class="funke" d="M35 -3 l1.3 3 3 1.3 -3 1.3 -1.3 3 -1.3 -3 -3 -1.3 3 -1.3z" fill="#FFF6C8" stroke="#B57A0C" stroke-width=".7" />
        <path class="funke zwei" d="M3 2 l1.3 3 3 1.3 -3 1.3 -1.3 3 -1.3 -3 -3 -1.3 3 -1.3z" fill="#FFF6C8" stroke="#B57A0C" stroke-width=".7" />
      </svg>
    </span>
    <section class="zettel" [attr.aria-label]="artName[art()]">
      <div class="innen"><ng-content></ng-content></div>
    </section>
  `,
  styleUrls: ['./stufen-zettel.component.css'],
  host: {
    '[class]': "'stufe-zettel art-' + art()",
    '[class.stufe-zettel--klein]': 'klein()',
  },
})
export class StufenZettelComponent {
  readonly art = input<FundArt>('gold');
  readonly klein = input(false);

  protected readonly artName = ART_NAME;
  /** Eigene Kennung je Nugget: Zwei Verläufe mit gleicher id malten sonst beide mit dem ersten. */
  protected readonly verlauf = `zettel-nugget-${++naechsteNummer}`;
}
