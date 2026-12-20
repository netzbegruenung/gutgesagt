import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';

import { MeineEinwuerfeComponent } from '../meine-beitraege/meine-einwuerfe.component';
import { FORMULAR_PFAD } from '../shared/formular-adresse';
import { KETTEN_ICONS } from '../shared/fangkorb-texte';

/**
 * Schritt „Fund“ von Mitschreiben (`/mitschreiben/fund`, Navigationsumbau v1.9.0): etwas
 * einwerfen oder gleich eine Antwort schreiben (ersetzt das „+“ im Kopf), darunter die eigenen
 * Funde mit dem, was daraus wurde.
 */
@Component({
  selector: 'app-mitschreiben-fund',
  standalone: true,
  imports: [RouterLink, MatButtonModule, MeineEinwuerfeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="component-box fund-seite">
      <section aria-labelledby="fund-anfang">
        <h2 id="fund-anfang" class="fund-titel">Was ist dir begegnet?</h2>
        <p class="fund-satz">Wirf etwas ein, das eine Antwort braucht. Oder schreib gleich selbst eine.</p>
        <div class="fund-knoepfe">
          <a mat-raised-button class="gutgesagt-primary-dark" routerLink="/einwerfen" data-testid="fund-einwerfen">
            <span aria-hidden="true">{{ icons.einwerfen }}</span> Fundstück einwerfen
          </a>
          <a mat-stroked-button [routerLink]="antwortPfad" data-testid="fund-antwort-schreiben">
            <span aria-hidden="true">{{ icons.verfassen }}</span> Antwort schreiben
          </a>
        </div>
      </section>
      <section aria-labelledby="fund-eigene">
        <h2 id="fund-eigene" class="fund-titel">Deine Funde</h2>
        <app-meine-einwuerfe></app-meine-einwuerfe>
      </section>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .fund-seite { display: flex; flex-direction: column; gap: var(--spacing-lg, 24px); }
    .fund-titel { margin: 0 0 var(--spacing-sm, 8px); }
    .fund-satz { margin: 0 0 var(--spacing-md, 16px); color: var(--text-leise); }
    .fund-knoepfe { display: flex; flex-wrap: wrap; gap: 12px; }
    .fund-knoepfe a { min-height: 44px; }
  `],
})
export class MitschreibenFundComponent {
  readonly icons = KETTEN_ICONS;
  readonly antwortPfad = FORMULAR_PFAD.commentary;
}
