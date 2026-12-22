import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { MiteinanderService } from '../services/miteinander.service';
import { ROUTES } from '../shared/constants/app.constants';
import { MiteinanderBalkenComponent } from './miteinander-balken.component';
import { MiteinanderFrageComponent } from './miteinander-frage.component';

export const HERAUSFORDERUNG_SATZ =
  'Fordere jemanden heraus: Bis Sonntag beantwortet ihr beide je drei offene Fragen.';

/**
 * Herausforderung zwischen zwei Leuten (Schalter `rangliste_miteinander`, Entwurf 22.12.2026):
 * Einladungen an mich, was läuft, und wen ich einladen kann. „Nicht jetzt“ erfährt die andere
 * Person nicht. Bonuspunkte gibt es keine (Fachfrage im PR).
 */
@Component({
  selector: 'app-herausforderung',
  standalone: true,
  imports: [CommonModule, MatButtonModule, RouterLink, MiteinanderBalkenComponent, MiteinanderFrageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './herausforderung.component.html',
  styleUrls: ['./miteinander.css'],
})
export class HerausforderungComponent {
  readonly satz = HERAUSFORDERUNG_SATZ;
  readonly fragenPfad = ROUTES.HIER_FEHLT_EINE_ANTWORT;
  laeuft = false;
  ansage = '';
  fehler = false;
  /** Nach einer Antwort verschwinden die Knöpfe; der Fokus geht auf die Überschrift. */
  @ViewChild('titel') private titel?: ElementRef<HTMLElement>;

  private readonly service = inject(MiteinanderService);
  private readonly cdr = inject(ChangeDetectorRef);
  /** trackBy: Das Nachladen alle 30 s baut die Knöpfe nicht neu, der Fokus bleibt. */
  readonly nachId = (_: number, e: { id: string }): string => e.id;
  readonly nachAdresse = (_: number, e: { adresse: string }): string => e.adresse;
  readonly stand$ = this.service.stand$;

  einladen(e: { adresse: string; name: string }): void {
    this.senden(this.service.herausfordern(e.adresse), `${e.name} ist eingeladen.`);
  }

  beantworten(id: string, annehmen: boolean): void {
    this.senden(
      this.service.beantworten(id, annehmen),
      annehmen ? 'Angenommen. Los geht’s.' : 'In Ordnung. Die andere Person erfährt es nicht.',
    );
  }

  private senden(anfrage: Observable<unknown>, ansage: string): void {
    if (this.laeuft) {
      return;
    }
    this.laeuft = true;
    this.fehler = false;
    this.ansage = '';
    anfrage.subscribe({
      next: () => {
        this.laeuft = false;
        this.ansage = ansage;
        this.titel?.nativeElement.focus();
        this.cdr.markForCheck();
      },
      error: () => {
        this.laeuft = false;
        this.fehler = true;
        this.cdr.markForCheck();
      },
    });
  }
}
