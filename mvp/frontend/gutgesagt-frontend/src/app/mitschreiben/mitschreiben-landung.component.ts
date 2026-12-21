import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  DestroyRef,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { catchError, of, timeout } from 'rxjs';

import { Einwurf, EinwurfService } from '../services/einwurf.service';
import { SCHRITTE, Schritt, naechsterSchritt } from '../wegweiser/richtung';

/** So viele eigene Fundstücke genügen, um den nächsten offenen Schritt zu finden. */
const SEITE = 100;
/** Länger wartet die Landung nicht: Dann geht es zum Schritt „Fund“. */
const WARTEN_MS = 4000;

/** Zählt die eigenen Funde: `offen` ohne Satz, `mitSatz` mit Satz und ohne Antwort; Verworfenes zählt nicht. */
export function zaehlen(einwuerfe: readonly Pick<Einwurf, 'status'>[]): {
  offen: number;
  mitSatz: number;
} {
  return {
    offen: einwuerfe.filter((e) => e.status === 'open').length,
    mitSatz: einwuerfe.filter((e) => e.status === 'in_progress').length,
  };
}

/**
 * `/mitschreiben`: der Tipp auf „Mitschreiben“ in der Leiste. Landet beim nächsten offenen Schritt
 * der eigenen Funde (richtung.ts, naechsterSchritt): Funde ohne Satz → Satz; Satz ohne Antwort →
 * Antwort; sonst Fund. Ohne Antwort des Servers gilt Fund. Ersetzt sich selbst im Verlauf, damit
 * „Zurück“ nicht wieder hier landet.
 */
@Component({
  selector: 'app-mitschreiben-landung',
  standalone: true,
  imports: [MatProgressSpinnerModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="landung" role="status">
      <mat-spinner diameter="32" aria-hidden="true"></mat-spinner>
      <span>Einen Moment …</span>
    </div>
  `,
  styles: [
    ':host { display: block; } .landung { display: flex; align-items: center; justify-content: center; gap: 12px; padding: 48px 16px; }',
  ],
})
export class MitschreibenLandungComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly einwurfService = inject(EinwurfService);
  private readonly destroyRef = inject(DestroyRef);

  /** Bewusst eine Näherung: Gezählt wird nur die erste Seite der eigenen Funde (SEITE); bei mehr Funden kann der nächste Schritt abweichen. */
  ngOnInit(): void {
    this.einwurfService
      .eigeneLaden(1, SEITE)
      .pipe(
        timeout(WARTEN_MS),
        catchError(() => of(null)),
        // Wer inzwischen woanders ist, wird von einer späten Antwort nicht zurückgeholt
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((seite) => {
        const ziel: Schritt = seite
          ? naechsterSchritt(zaehlen(seite.results ?? []))
          : SCHRITTE[0];
        void this.router.navigateByUrl(ziel.pfad, { replaceUrl: true });
      });
  }
}
