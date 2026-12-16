import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';

import { AussageNetz, NachbarnService, wegZu } from '../netz/netz';
import { NetzComponent } from '../netz/netz.component';
import { NetzAussage } from './community';
import { StartMerker } from './start-merker';

/** Kommt das Netz bis dahin nicht, fällt der Abschnitt weg. */
export const NETZ_WARTEZEIT_MS = 8000;

/**
 * Das volle Netz einer Aussage als Abschluss der Startseite (Sebastian 16.12.2026: „auf der
 * Startseite einfach von dem einen Item die volle dynamische Netzansicht rendern, genauso wie auf
 * der Detailseite“; „einfach den Button weglassen“). Dieselbe Netz-Komponente wie auf der
 * Aussageseite, mit Beschriftung, Legende als Schalter, Zoom und Vollbild. Weiter geht es über das
 * Netz selbst: Ein Punkt führt zu seiner Seite, die Mitte zur Aussage (für Tastatur und
 * Screenreader ein Link).
 *
 * Ein Abruf, ohne Konto; Schalter `detail_netz` aus, Fehler oder keine Antwort melden `leer`.
 */
@Component({
  selector: 'app-start-netz-voll',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NetzComponent],
  template: `
    @if (netz(); as n) {
      <div class="abschluss" [class.sofort]="sofort">
        <app-netz [zentrum]="{ id: n.aussage.id, art: 'aussage', text: n.aussage.text }" [nachbarn]="n.nachbarn"
                  [paare]="n.paare" [antworten]="n.antworten" [mitteOeffnet]="true" (zumKopf)="zurAussage(n)"/>
      </div>
    }
  `,
  styles: `
    .abschluss {
      animation: start-netz-einblenden 0.6s ease-out;
    }
    @keyframes start-netz-einblenden {
      from { opacity: 0; }
    }
    /* Aus dem StartMerker (Rückkehr) steht es schon da, wie der Rest der Seite */
    .abschluss.sofort { animation: none; }
    @media (prefers-reduced-motion: reduce) {
      .abschluss { animation: none; }
    }
  `,
})
export class StartNetzVollComponent implements OnInit {
  readonly aussage = input.required<NetzAussage>();
  readonly leer = output<void>();

  readonly netz = signal<AussageNetz | null>(null);
  /** Der Stand kam aus dem StartMerker (Rückkehr): kein Einblenden. */
  sofort = false;

  private readonly nachbarn = inject(NachbarnService);
  private readonly merker = inject(StartMerker);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    // vorab: ohne Sprung zur Anmeldung, und die Aussageseite nimmt die Antwort gleich danach ohne neuen Abruf.
    // Bei der Rückkehr kommt der gemerkte Stand sofort (synchron), die neue Antwort zählt beim nächsten Mal.
    let synchron = true;
    this.merker
      .mitStand(`netz:${this.aussage().id}`, this.nachbarn.vorab({ id: this.aussage().id, art: 'aussage' }))
      .pipe(
        // Nur auf die erste Antwort warten: das stille Nachladen hinter dem gemerkten Stand darf dauern
        timeout({ first: NETZ_WARTEZEIT_MS }),
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((antwort) => {
        const netz = antwort as AussageNetz | null;
        this.sofort = synchron;
        if (netz?.nachbarn.some((n) => n.kante === 'antwort')) {
          this.netz.set(netz);
        } else {
          this.leer.emit();
        }
      });
    synchron = false;
  }

  /** Die Mitte (Klick, Enter): zur Aussage mit allen Antworten. */
  zurAussage(netz: AussageNetz): void {
    this.router.navigate(wegZu({ id: netz.aussage.id, art: 'aussage' }));
  }
}
