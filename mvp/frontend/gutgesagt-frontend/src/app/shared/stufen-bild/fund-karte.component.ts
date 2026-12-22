import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { Thema } from '../../services/dtos/themenDtos';
import { FundIconComponent } from './fund-icon.component';
import { FUND_ART_WORT, FundArt, Stufe, fundKartenName } from './stufen-bild';

/**
 * Die Fund-Karte (GLOSSARY.md „Fund-Karte“, Stufen-Bild V3, Stufe Fund; Entwurf zettel6, Sebastian
 * 17.12.2026: „A ⭐ Ja, so bauen“): Nur der Fund selbst ist eine kleine weiße Karte im Formular des
 * Stapels, das Formular drumherum bleibt neutral. Oben ein leicht getöntes Kopfband (Hauch Gold bzw.
 * Hauch Braun) mit dünner Linie in der Akzentfarbe, links in einer Zeile, wer was gefunden hat
 * (`kopf`), darunter klein Stand und Zeit (Inhalt mit Attribut `fundKopf`), rechts nur das große
 * Icon, das leicht über die Unterkante des Kopfbands ragt. Darunter der Fund: Text, Herkunftslink, Themen (Inhalt ohne Attribut).
 *
 * `art`: Goldnugget oder Braunbrocken (Fundstück-Feature, wählt, wer ablegt). Das Aussehen hängt
 * nur an den Tokens `--fund-<art>-*` (custom-theme.scss).
 * `klein`: kompakte Karte ab Stufe 2 („Antwort fehlt“), Icon 70 statt 84 px.
 * `kopf`: „Du hast Gold gefunden“, „Mira hat Mist gefunden“ (`fundZeile`); ohne Angabe neutral
 * „Gold gefunden“, dort nennt die Karte niemanden.
 * `blass`: verworfen, das Kopfband tritt zurück und das Nugget glitzert nicht.
 * `themen`: die Themen des Funds, überall gleich unter seinem Text.
 *
 * Dieselbe Karte an jeder Stelle, die einen Fund zeigt (Maintainer 22.12.2026, „ein Fund, ein
 * Aussehen“): im Stapel direkt, in „Alle ansehen“, „Deine Funde“, auf der Satz-Seite und über den
 * Formularen über die Einwurf-Karte (BeitragskarteComponent). Deren Knöpfe kommen mit `fundFuss`
 * unten auf das Blatt; sie ist selbst schon ein `article` und sagt ihre Stufe als Text, deshalb
 * dort `eingebettet`.
 */
@Component({
  selector: 'app-fund-karte',
  standalone: true,
  imports: [FundIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="fund-karte-huelle" [attr.role]="eingebettet() ? 'presentation' : null" [attr.aria-label]="eingebettet() ? null : name()">
      <div class="band">
        <div class="texte" [class.fund-fokus]="fokusziel()" [attr.tabindex]="fokusziel() ? -1 : null">
          <span class="wort">{{ kopfzeile() }}</span>
          <ng-content select="[fundKopf]"></ng-content>
        </div>
        <app-fund-icon class="icon" [art]="art()" [breite]="klein() ? 70 : 84" [handy]="56" [still]="blass()"></app-fund-icon>
      </div>
      <div class="koerper">
        <ng-content></ng-content>
        @if (themen().length) {
          <ul class="themen" aria-label="Themen">
            @for (thema of themen(); track thema.name) {
              <li class="thema">@if (thema.motiv) {<img [src]="thema.motiv" alt="" width="20" height="20">}{{ thema.name }}</li>
            }
          </ul>
        }
        <ng-content select="[fundFuss]"></ng-content>
      </div>
    </article>
  `,
  styleUrls: ['./fund-karte.component.css'],
  host: {
    '[class]': "'fund-karte art-' + art()",
    '[class.fund-karte--klein]': 'klein()',
    '[class.fund-karte--blass]': 'blass()',
  },
})
export class FundKarteComponent {
  readonly art = input<FundArt>('gold');
  /** Die Stufe des Fundes, für die Ansage. */
  readonly stufe = input<Stufe>('fund');
  readonly klein = input(false);
  /** Wer was gefunden hat; ohne Angabe neutral „Gold gefunden“. */
  readonly kopf = input<string | null>(null);
  readonly blass = input(false);
  /** Der Kopf nimmt den Fokus an (`.fund-fokus`), wenn im Stapel die nächste Karte kommt. */
  readonly fokusziel = input(false);
  readonly themen = input<readonly Thema[]>([]);
  /** In einer Karte, die schon `article` ist: ohne eigene Rolle und ohne eigene Ansage. */
  readonly eingebettet = input(false);

  protected readonly kopfzeile = computed(() => this.kopf() ?? `${FUND_ART_WORT[this.art()]} gefunden`);
  /** „Goldnugget. Stufe 1 von 3: Fund. Als Nächstes: der Punkt in einem Satz.“ */
  protected readonly name = computed(() => fundKartenName(this.art(), this.stufe()));
}
