import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  ViewChild,
  afterEveryRender,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';

import { NetzComponent } from './netz.component';
import { NetzStandService } from './netz-stand';

/**
 * Der gemeinsame Rahmen von Aussage- und Beitragsseite: oben die Seite (router-outlet), darunter
 * das Netz. Wechselt man zwischen den Seiten (im Netz, ueber Liste und Weg oder mit Zurueck/Vor),
 * tauscht nur der Inhalt oben; das Netz bleibt dasselbe und gleitet um, statt neu aufzubauen.
 * Was es zeigt, legen die Seiten in NetzStandService ab.
 *
 * Waehrend eines Wechsels nimmt der Rahmen den alten Inhalt zurueck (aria-busy), bis der neue
 * da ist (netz-vorab.ts), und haelt das Netz an seiner Stelle im Fenster, wenn sich die Hoehe
 * darueber aendert: Ein ResizeObserver meldet das nach dem Layout und vor dem Zeichnen, so
 * springt kein Bild.
 */
@Component({
  selector: 'app-netz-rahmen',
  standalone: true,
  imports: [CommonModule, RouterOutlet, NetzComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #seite class="seite" [class.wechselt]="stand.wechselt()" [attr.aria-busy]="stand.wechselt() || null">
      <router-outlet></router-outlet>
    </div>
    <div *ngIf="stand.inhalt() as n" class="netz-spalte">
      <app-netz [zentrum]="n.zentrum" [nachbarn]="n.nachbarn" [paare]="n.paare" [antworten]="n.antworten ?? []" [hier]="n.hier ?? null" [sternbilder]="n.sternbilder ?? []"
                [ranken]="n.ranken"
                (zumKopf)="n.zumKopf()"></app-netz>
    </div>
    <div #luft class="luft" aria-hidden="true"></div>
  `,
  styles: [
    `
      :host { display: block; }
      /* Erst nach einer kurzen Pause zuruecknehmen: Was schnell da ist, flackert nicht */
      .seite.wechselt {
        opacity: 0.55;
        transition: opacity 0.2s ease 0.15s;
      }
      /* So breit wie main; Weg und Liste setzt das Netz selbst in die Spalte (.inhalt-spalte) */
      .netz-spalte {
        padding-bottom: 32px;
      }
      @media (prefers-reduced-motion: reduce) {
        .seite.wechselt { transition: none; }
      }
    `,
  ],
})
export class NetzRahmenComponent implements AfterViewInit {
  readonly stand = inject(NetzStandService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly zone = inject(NgZone);

  @ViewChild('seite') seite?: ElementRef<HTMLElement>;
  @ViewChild('luft') luft?: ElementRef<HTMLElement>;

  constructor() {
    // Nach jedem Zeichnen, noch vor dem Bild: Hat sich die Hoehe darueber geaendert, das Netz
    // an seiner Stelle halten (der ResizeObserver unten faengt, was ausserhalb Angulars waechst)
    afterEveryRender({ read: () => this.stand.ausrichten() });
    // Verlaesst man die Seiten mit Netz, beginnt das naechste Mal ohne das alte Netz
    this.destroyRef.onDestroy(() => {
      this.stand.leeren();
      this.stand.luft = null;
    });
  }

  ngAfterViewInit(): void {
    this.stand.luft = this.luft?.nativeElement ?? null;
    if (typeof window !== 'undefined') {
      const abgeben = () => this.stand.luftAbgeben();
      this.zone.runOutsideAngular(() => window.addEventListener('scroll', abgeben, { passive: true }));
      this.destroyRef.onDestroy(() => window.removeEventListener('scroll', abgeben));
    }
    const seite = this.seite?.nativeElement;
    if (!seite || typeof ResizeObserver === 'undefined') {
      return;
    }
    let hoehe = seite.offsetHeight;
    const beobachter = new ResizeObserver(() => {
      const neu = seite.offsetHeight;
      if (neu !== hoehe) {
        hoehe = neu;
        this.stand.ausrichten();
      }
    });
    this.zone.runOutsideAngular(() => beobachter.observe(seite));
    this.destroyRef.onDestroy(() => beobachter.disconnect());
  }
}
