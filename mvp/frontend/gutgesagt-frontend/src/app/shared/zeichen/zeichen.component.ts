import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { LesezeichenComponent } from '../merkliste/lesezeichen.component';
import { SiegelComponent } from '../components/siegel/siegel.component';
import { TYP_ICON_ARTEN, TypIconArt, TypIconComponent } from '../typ-icon/typ-icon.component';

/** Die gezeichneten Zeichen aus public/perlen, soweit sie neben Text stehen. */
const PERLEN: readonly string[] = [
  'ablegen', 'antwort', 'etikett', 'finden', 'fund', 'mitschreiben', 'satz', 'schloss', 'ueben',
];

/**
 * Ein Zeichen neben Text (Maintainer 23.12.2026: „Alles gezeichnet“). `z` ist der Name eines
 * gezeichneten Zeichens (Perle, `typ:<art>`, `lesezeichen`, `daumen`). Alles andere steht wie es ist:
 * Motive aus Daten und Stellen, für die es noch keine Zeichnung gibt. Für Screenreader stumm.
 */
@Component({
  selector: 'app-zeichen',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LesezeichenComponent, SiegelComponent, TypIconComponent],
  template: `
    @if (perle()) {
      <img [src]="'perlen/' + z() + '.svg'" alt="" />
    } @else if (typ()) {
      <app-typ-icon [art]="typ()!" [breite]="24" />
    } @else if (z() === 'lesezeichen') {
      <app-lesezeichen groesse="1.3em" />
    } @else if (z() === 'daumen') {
      <app-siegel [guete]="10" [frei]="true" />
    } @else {{{ z() }}}
  `,
  host: { 'aria-hidden': 'true' },
  styles: `
    :host { display: inline-flex; vertical-align: -0.28em; line-height: 1; }
    img { width: 1.35em; height: 1.35em; }
    app-typ-icon { display: inline-flex; }
    :host ::ng-deep app-typ-icon svg { width: 1.45em; height: auto; }
    app-siegel { display: inline-block; width: 1.35em; height: 1.5em; }
  `,
})
export class ZeichenComponent {
  readonly z = input.required<string | undefined>();
  protected readonly perle = computed(() => PERLEN.includes(this.z() ?? ''));
  protected readonly typ = computed(() => {
    const z = this.z() ?? '';
    const art = z.startsWith('typ:') ? z.slice(4) : '';
    return art === 'source' || TYP_ICON_ARTEN.includes(art) ? (art as TypIconArt) : null;
  });
}
