import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { FundIconComponent } from './fund-icon.component';
import { FUND_ART_WORT, FundArt, Stufe, fundKartenName } from './stufen-bild';

/**
 * Die Fund-Karte (GLOSSARY.md „Fund-Karte“, Stufen-Bild V3, Stufe Fund; Entwurf zettel6, Sebastian
 * 17.12.2026: „A ⭐ Ja, so bauen“): Nur der Fund selbst ist eine kleine weiße Karte im Formular des
 * Stapels, das Formular drumherum bleibt neutral. Oben ein leicht getöntes Kopfband (Hauch Gold bzw.
 * Hauch Braun) mit dünner Linie in der Akzentfarbe, links das Wort der Art und die Metazeile
 * (Inhalt mit Attribut `fundKopf`, kommt von außen), rechts nur das große Icon, das leicht über die
 * Oberkante ragt. Darunter der Fund: Text, Herkunftslink, Themen (Inhalt ohne Attribut).
 *
 * `art`: Goldnugget oder Braunbrocken (Fundstück-Woche; heute nirgends gesetzt). Das Aussehen hängt
 * nur an den Tokens `--fund-<art>-*` (custom-theme.scss).
 * `klein`: kompakte Karte ab Stufe 2 („Antwort fehlt“), Icon 70 statt 84 px.
 */
@Component({
  selector: 'app-fund-karte',
  standalone: true,
  imports: [FundIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="fund-karte-huelle" [attr.aria-label]="name()">
      <div class="band">
        <div class="texte">
          <span class="wort">{{ wort() }}</span>
          <ng-content select="[fundKopf]"></ng-content>
        </div>
        <app-fund-icon class="icon" [art]="art()" [breite]="klein() ? 70 : 84" [handy]="56"></app-fund-icon>
      </div>
      <div class="koerper"><ng-content></ng-content></div>
    </article>
  `,
  styleUrls: ['./fund-karte.component.css'],
  host: {
    '[class]': "'fund-karte art-' + art()",
    '[class.fund-karte--klein]': 'klein()',
  },
})
export class FundKarteComponent {
  readonly art = input<FundArt>('gold');
  /** Die Stufe des Fundes, für die Ansage. */
  readonly stufe = input<Stufe>('fund');
  readonly klein = input(false);

  protected readonly wort = computed(() => FUND_ART_WORT[this.art()]);
  /** „Goldnugget. Stufe 1 von 3: Fund. Als Nächstes: der Punkt in einem Satz.“ */
  protected readonly name = computed(() => fundKartenName(this.art(), this.stufe()));
}
