import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { CommonModule } from '@angular/common';

import { MiteinanderService, MiteinanderStand, TeamRangliste } from '../services/miteinander.service';
import { MiteinanderBalkenComponent } from './miteinander-balken.component';
import { MiteinanderFrageComponent } from './miteinander-frage.component';
import { MiteinanderPlaetzeComponent } from './miteinander-plaetze.component';

export const TEAM_RANGLISTE_SATZ =
  'Wer aus dem Team mitmacht, sieht ab drei Leuten voneinander, wie viele Antworten jede Person diese Woche geschrieben hat, unter einem Zufallsnamen nur für dieses Team.';

export function zielSatz(gemeinsam: number, ziel: number): string {
  return gemeinsam >= ziel ? 'Das Wochenziel ist geschafft.' : `Noch ${ziel - gemeinsam}, dann ist das Wochenziel geschafft.`;
}

/**
 * Rangliste im Team (Schalter `rangliste_team`, Entwurf 22.12.2026) an einem Team der
 * aktuellen Saison: die Antworten der laufenden Woche je Person, die mitmacht (erst ab drei,
 * unter eigenem Zufallsnamen), und ihr gemeinsames Ziel. Blockierte Personen lässt der Server füreinander weg.
 */
@Component({
  selector: 'app-team-rangliste',
  standalone: true,
  imports: [CommonModule, MiteinanderBalkenComponent, MiteinanderFrageComponent, MiteinanderPlaetzeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./miteinander.css'],
  template: `
    <section *ngIf="team(stand$ | async) as t" data-testid="team-rangliste" [attr.aria-label]="'Diese Woche im Team ' + t.team_name">
      <h3>Diese Woche im Team</h3>
      <ng-container *ngIf="t.plaetze.length">
        <app-miteinander-plaetze [plaetze]="t.plaetze" einheit="antworten" titel="Diese Woche im Team"></app-miteinander-plaetze>
        <p class="leise">Nur wer mitmacht, steht hier und sieht die Liste.</p>
        <h3>Gemeinsam</h3>
        <div *ngIf="t.gemeinsam !== null && t.ziel !== null" class="karte" data-testid="gemeinsam">
          <p>{{ t.gemeinsam }} von {{ t.ziel }} Antworten</p>
          <app-miteinander-balken name="Wochenziel" [wert]="t.gemeinsam" [von]="t.ziel"></app-miteinander-balken>
          <p>{{ zielSatz(t.gemeinsam, t.ziel) }}</p>
        </div>
      </ng-container>
      <p *ngIf="t.frage.ja && !t.plaetze.length" class="leise" data-testid="noch-zu-wenige">Du bist dabei. Sobald {{ t.ab_personen }} mitmachen, steht hier die Liste.</p>
      <app-miteinander-frage art="team" [frage]="t.frage" [satz]="satz" [mitgliedschaftId]="t.mitgliedschaft_id"
                             [thema]="'Diese Woche im Team ' + t.team_name"></app-miteinander-frage>
    </section>
  `,
})
export class TeamRanglisteComponent {
  @Input({ required: true }) mitgliedschaftId!: string;
  readonly stand$ = inject(MiteinanderService).stand$;
  readonly satz = TEAM_RANGLISTE_SATZ;
  readonly zielSatz = zielSatz;

  team(stand: MiteinanderStand | null): TeamRangliste | null {
    return stand?.teams.find((t) => t.mitgliedschaft_id === this.mitgliedschaftId) ?? null;
  }
}
