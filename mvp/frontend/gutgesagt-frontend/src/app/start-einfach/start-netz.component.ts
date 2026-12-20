import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, NgZone, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';

import { NetzAussage } from './community';
import { StartNetzVollComponent } from './start-netz-voll.component';

/** So weit unter dem Fenster beginnt das Laden. */
export const NETZ_VORLAUF_PX = 400;

/** Was vom Platz stehen bleiben muss, damit beim Wegfallen im Fenster nichts rutscht (Browser kappt sonst die Rollposition). */
export function restHoehe(hoehe: number, rollen: number, fenster: number, seite: number): number {
  return Math.max(0, Math.min(rollen, hoehe - Math.max(0, seite - fenster - rollen)));
}

/**
 * Das Netz als Abschluss der einfachen Startseite (Entscheidung Maintainer 16.12.2026: „Unten als
 * Abschluss“; volles Netz statt Bild 16.12.2026). Hier nur der Platz; Abruf und Netz-Baustein
 * (StartNetzVollComponent, mit d3) lädt er nach, sobald er fast in Sicht ist: Wer oben bleibt,
 * lädt nichts davon. Gibt es nichts zu zeigen, fällt er weg: außer Sicht sofort, sonst nur so weit,
 * dass darüber nichts rutscht, und der Rest beim Rollen.
 */
@Component({
  selector: 'app-start-netz',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StartNetzVollComponent],
  template: `
    @if (rest() !== 0) {
      <div #platz class="platz" [style.height.px]="rest()" [style.min-height.px]="rest()" data-testid="start-netz">
        @if (rest() === null) {
          @defer (when nah()) {
            <app-start-netz-voll [aussage]="aussage()" (leer)="wegfallen()"/>
          } @error {
            <span #fehler></span>
          }
        }
      </div>
    }
  `,
  styles: `
    /* Abstands-Regel: ein Abschnitt unter dem Raster, in der Breite des Inhalts (1200) */
    :host {
      display: block;
      box-sizing: border-box;
      max-width: calc(1200px + 2 * var(--page-margin));
      margin: var(--abstand-abschnitt) auto 0;
      padding-inline: var(--page-margin);
    }
    /*
      Vorab so viel Platz wie das Netz meist braucht (Buehne HOEHE_KOMPAKT_* in
      netz.component.ts, Zeichenerklaerung, Listenknopf), damit beim Laden nichts springt; eine laengere Zeichenerklaerung darf
      es darunter verlaengern, dort steht nur noch der Fuss.
    */
    .platz { box-sizing: border-box; min-height: 540px; }
    /* Breit so viel wie das kleinste Netz (HOEHE_KOMPAKT_KLEIN): sonst bliebe bei wenigen
       Knoten unter dem Netz Platz frei (Runde 3, 20.12.2026); ein größeres verlängert es */
    @media (min-width: 600px) {
      .platz { min-height: 420px; }
    }
  `,
})
export class StartNetzComponent {
  readonly aussage = input.required<NetzAussage>();

  readonly nah = signal(false);
  /** null: voller Platz; 0: weg; dazwischen löst sich der leere Platz gerade auf. */
  readonly rest = signal<number | null>(null);

  private readonly platz = viewChild<ElementRef<HTMLElement>>('platz');
  private readonly fehler = viewChild<ElementRef<HTMLElement>>('fehler');
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      const platz = this.platz()?.nativeElement;
      if (!platz || typeof IntersectionObserver === 'undefined') {
        this.nah.set(true);
        return;
      }
      const beobachter = new IntersectionObserver(
        (eintraege) => {
          if (eintraege.some((e) => e.isIntersecting)) {
            beobachter.disconnect();
            this.zone.run(() => this.nah.set(true));
          }
        },
        { rootMargin: `${NETZ_VORLAUF_PX}px 0px` },
      );
      beobachter.observe(platz);
      this.destroyRef.onDestroy(() => beobachter.disconnect());
    });
    // Der Baustein ließ sich nicht nachladen (offline, neue Version)
    effect(() => {
      if (this.fehler()) {
        this.wegfallen();
      }
    });
  }

  wegfallen(): void {
    if (this.rest() !== null) {
      return;
    }
    const schrumpfen = () => {
      const hoehe = this.platz()?.nativeElement.offsetHeight ?? 0;
      const neu = Math.ceil(restHoehe(hoehe, window.scrollY, window.innerHeight, document.documentElement.scrollHeight));
      if (neu !== this.rest()) {
        this.zone.run(() => this.rest.set(neu));
      }
      if (neu === 0) {
        window.removeEventListener('scroll', schrumpfen);
      }
    };
    this.zone.runOutsideAngular(() => window.addEventListener('scroll', schrumpfen, { passive: true }));
    this.destroyRef.onDestroy(() => window.removeEventListener('scroll', schrumpfen));
    schrumpfen();
  }
}
