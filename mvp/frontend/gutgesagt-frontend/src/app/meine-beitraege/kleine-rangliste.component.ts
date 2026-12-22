import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { KleineRangliste, MiteinanderService } from '../services/miteinander.service';
import { TeilenService } from '../shared/teilen.service';
import { MiteinanderBalkenComponent } from './miteinander-balken.component';
import { MiteinanderFrageComponent } from './miteinander-frage.component';
import { MiteinanderPlaetzeComponent } from './miteinander-plaetze.component';

export const KLEINE_RANGLISTE_SATZ =
  'Ihr seid noch wenige. Wer mag, sieht die Rangliste schon, sobald drei mitmachen; sehen kann sie nur, wer selbst dabei ist.';

/** „Noch 10 bis Platz 2“; ganz vorn ein eigener Satz. */
export function abstandSatz(klein: KleineRangliste): string {
  if (klein.abstand !== null && klein.naechster_platz !== null) {
    return `Noch ${klein.abstand} bis Platz ${klein.naechster_platz}`;
  }
  return 'Du liegst vorn.';
}

/**
 * Kleine Rangliste (Schalter `rangliste_klein`, Entwurf 22.12.2026): solange weniger als
 * zehn mitspielen, der eigene Stand, der Abstand zum nächsten Platz, die Plätze derer, die dem
 * zugestimmt haben (erst ab drei), und der Weg bis zehn. Ab zehn zeigt `app-rangliste` die Saisonwertung.
 */
@Component({
  selector: 'app-kleine-rangliste',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MiteinanderBalkenComponent, MiteinanderFrageComponent, MiteinanderPlaetzeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './kleine-rangliste.component.html',
  styleUrls: ['./miteinander.css'],
})
export class KleineRanglisteComponent {
  klein: KleineRangliste | null = null;
  readonly satz = KLEINE_RANGLISTE_SATZ;
  readonly abstandSatz = abstandSatz;

  private readonly teilen = inject(TeilenService);

  constructor() {
    const cdr = inject(ChangeDetectorRef);
    inject(MiteinanderService)
      .stand$.pipe(takeUntilDestroyed())
      .subscribe((stand) => {
        this.klein = stand?.klein ?? null;
        cdr.markForCheck();
      });
  }

  /** Punkte des nächsten Platzes: das Ziel des Balkens. */
  ziel(klein: KleineRangliste): number {
    return (klein.eigene_punkte ?? 0) + (klein.abstand ?? 0);
  }

  einladen(): void {
    void this.teilen.teilen({
      url: window.location.origin,
      titel: 'Gut gesagt',
      text: 'Ab zehn Leuten gibt es bei Gut gesagt eine Saisonwertung. Spielst du mit?',
    });
  }
}
