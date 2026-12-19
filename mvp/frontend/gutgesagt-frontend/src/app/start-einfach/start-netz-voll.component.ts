import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, NgZone, OnInit, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';

import { AussageNetz, NachbarnService, wegZu } from '../netz/netz';
import { NetzComponent } from '../netz/netz.component';
import { NetzAussage } from './community';
import { NETZ_EINLADUNG } from './start-einfach-texte';
import { StartMerker } from './start-merker';

/** Kommt das Netz bis dahin nicht, fällt der Abschnitt weg. */
export const NETZ_WARTEZEIT_MS = 8000;

/** So viel vom Netz muss im Bild sein, bevor die Mitte einmal aufleuchtet. */
export const EINLADUNG_SICHTBAR_AB = 0.5;

/**
 * Das volle Netz einer Aussage als Abschluss der Startseite (Sebastian 16.12.2026: „auf der
 * Startseite einfach von dem einen Item die volle dynamische Netzansicht rendern, genauso wie auf
 * der Detailseite“; „einfach den Button weglassen“). Dieselbe Netz-Komponente wie auf der
 * Aussageseite, mit Beschriftung, Zeichenerklaerung, Zoom und Vollbild. Weiter geht es über das
 * Netz selbst: Ein Punkt führt zu seiner Seite, die Mitte zur Aussage (für Tastatur und
 * Screenreader ein Link).
 *
 * Ein Abruf, ohne Konto; Schalter `detail_netz` aus, Fehler oder keine Antwort melden `leer`.
 *
 * Darüber lädt ein leiser Satz zum Antippen ein (Tester 17.12.2026: das Netz kam unerwartet, wie
 * spielt man damit?); wird das Netz zum ersten Mal zur Hälfte sichtbar, leuchtet die Mitte einmal
 * sanft auf. Mit weniger Bewegung bleibt nur der Satz.
 */
@Component({
  selector: 'app-start-netz-voll',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NetzComponent],
  template: `
    @if (netz(); as n) {
      <div class="abschluss" [class.sofort]="sofort" [class.einladen]="einladen()">
        <p class="einladung" data-testid="netz-einladung">{{ EINLADUNG }}</p>
        <app-netz [zentrum]="{ id: n.aussage.id, art: 'aussage', text: n.aussage.text }" [nachbarn]="n.nachbarn"
                  [paare]="n.paare" [antworten]="n.antworten" [mitteOeffnet]="true" [kompakt]="true" (zumKopf)="zurAussage(n)"/>
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .abschluss {
      animation: start-netz-einblenden 0.6s ease-out;
    }
    @keyframes start-netz-einblenden {
      from { opacity: 0; }
    }
    /* Aus dem StartMerker (Rückkehr) steht es schon da, wie der Rest der Seite */
    .abschluss.sofort { animation: none; }
    /* Leise wie die Zeichenerklaerung darunter, kein Erklaertext */
    .einladung {
      /* „Tipp einen Stern an“ 8 px direkt über dem Bild (Abstands-Review 20.12.2026) */
      margin: 0 0 8px;
      color: var(--text-leise);
      font-size: 0.875rem;
      text-align: center;
    }
    /* Einmal sanft aufleuchten: die Mitte (ein Stern, wie alle Punkte antippbar) */
    .einladen ::ng-deep .knoten.ist-zentrum .k-form {
      transform-box: fill-box;
      transform-origin: center;
      animation: start-netz-einladen 1.6s ease-in-out 0.2s 1;
    }
    @keyframes start-netz-einladen {
      0%, 100% { transform: scale(1); filter: none; }
      45% { transform: scale(1.45); filter: drop-shadow(0 0 6px var(--akzent)); }
    }
    @media (prefers-reduced-motion: reduce) {
      .abschluss { animation: none; }
      .einladen ::ng-deep .knoten.ist-zentrum .k-form { animation: none; }
    }
  `,
})
export class StartNetzVollComponent implements OnInit {
  readonly aussage = input.required<NetzAussage>();
  readonly leer = output<void>();

  readonly netz = signal<AussageNetz | null>(null);
  /** Das Netz war zum ersten Mal gut sichtbar: die Mitte leuchtet einmal auf (nur per CSS, ohne Bewegung nicht). */
  readonly einladen = signal(false);
  readonly EINLADUNG = NETZ_EINLADUNG;
  /** Der Stand kam aus dem StartMerker (Rückkehr): kein Einblenden. */
  sofort = false;

  private readonly nachbarn = inject(NachbarnService);
  private readonly merker = inject(StartMerker);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly zone = inject(NgZone);

  constructor() {
    // Erst wenn das Netz da ist, beobachten; einmal, danach nicht wieder
    let beobachtet = false;
    effect(() => {
      if (!this.netz() || beobachtet) {
        return;
      }
      beobachtet = true;
      if (typeof IntersectionObserver === 'undefined') {
        this.einladen.set(true);
        return;
      }
      const beobachter = new IntersectionObserver(
        (eintraege) => {
          if (eintraege.some((e) => e.isIntersecting)) {
            beobachter.disconnect();
            this.zone.run(() => this.einladen.set(true));
          }
        },
        { threshold: EINLADUNG_SICHTBAR_AB },
      );
      beobachter.observe(this.host.nativeElement);
      this.destroyRef.onDestroy(() => beobachter.disconnect());
    });
  }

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
