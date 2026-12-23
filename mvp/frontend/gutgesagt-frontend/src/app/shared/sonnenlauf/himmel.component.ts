import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, effect, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

import { FarbschemaService } from '../../services/farbschema.service';
import { SonnenlaufService } from './sonnenlauf.service';

/** Funkelsterne: feste, unregelmäßige Orte (in Prozent), Größe und Takt. */
function sterne(anzahl: number): string[] {
  let z = 7;
  const zufall = (): number => (z = (z * 16807) % 2147483647) / 2147483647;
  return Array.from(
    { length: anzahl },
    () =>
      `left:${(zufall() * 97).toFixed(1)}%;top:${(8 + zufall() * 80).toFixed(1)}%;` +
      `--g:${(4 + zufall() * zufall() * 8).toFixed(1)}px;--t:${(2.4 + zufall() * 3).toFixed(2)}s;--v:${(-zufall() * 5).toFixed(2)}s`,
  );
}

/**
 * Der Grund aller Seiten, fest hinter dem Inhalt: am Tag Sonnenschein, nachts Mondschein und
 * Sterne, beides vom Knopf des Umschalters aus. Karten rollen davor, der Schein bleibt stehen.
 * Während eines Wechsels ziehen hier auch Sonne, Mond und Horizontglut (SonnenlaufService) und
 * liegen so von selbst hinter Sprechblase, Band und Karten. Gestaltung: styles/sonne.css.
 */
@Component({
  selector: 'app-himmel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <div class="grund grund--tag"></div>
    <div class="grund grund--nacht"></div>
    <div class="strahlen"></div>
    <div class="abendrot"></div>
    <div class="mondschein"></div>
    <div class="funkel">@for (ort of sterne; track $index) {<s [style]="ort"></s>}</div>
    <div class="horizont"><i></i><i></i></div>
    <div class="ball"><i></i><i></i><img src="perlen/sonne.svg" alt=""></div>
    <img class="gg-mond" src="perlen/mond.svg" alt="">
  `,
})
export class HimmelComponent {
  protected readonly sterne = sterne(34);

  private readonly dokument = inject(DOCUMENT);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly farbschema = inject(FarbschemaService);
  private readonly sonnenlauf = inject(SonnenlaufService);

  constructor() {
    const fenster = this.dokument.defaultView!;
    const html = this.dokument.documentElement;
    const ab = new AbortController();
    let bild = 0;
    const messen = (): void => {
      fenster.cancelAnimationFrame(bild);
      bild = fenster.requestAnimationFrame(() => this.knaufSuchen());
    };
    const gerollt = (): void => {
      // Ein Dialog hält die Seite fest und meldet dabei „oben“; der Stand davor gilt weiter
      if (html.classList.contains('cdk-global-scrollblock')) return;
      html.classList.toggle('gg-gerollt', fenster.scrollY > 6);
    };
    fenster.addEventListener('resize', messen, { passive: true, signal: ab.signal });
    fenster.addEventListener('scroll', gerollt, { passive: true, signal: ab.signal });
    const navigation = inject(Router).events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(messen);
    // Der Knopf sitzt je Schema links oder rechts
    effect(() => {
      this.farbschema.dunkel();
      messen();
    });
    // Kopfzeile und Umschalter stehen erst nach dem ersten Bild
    afterNextRender(() => {
      this.sonnenlauf.himmel = this.element;
      gerollt();
      messen();
    });
    inject(DestroyRef).onDestroy(() => {
      ab.abort();
      navigation.unsubscribe();
      fenster.cancelAnimationFrame(bild);
    });
  }

  /** Legt die Mitte der Strahlen auf den Knopf. */
  private knaufSuchen(): void {
    const bahn = this.dokument.querySelector('app-farbschema-schalter .bahn');
    if (!bahn) return;
    const r = bahn.getBoundingClientRect();
    if (!r.width) return;
    const x = r.left + (this.farbschema.dunkel() ? r.width - 19 : 19);
    const fenster = this.dokument.defaultView!;
    // Klebt der Kopf (Handy), steht der Umschalter immer an derselben Stelle
    const kopf = bahn.closest('app-mobile-header');
    const klebt = !!kopf && fenster.getComputedStyle(kopf).position === 'sticky';
    const y = r.top + (klebt ? 0 : fenster.scrollY) + r.height / 2;
    this.element.style.setProperty('--gg-kx', `${x.toFixed(1)}px`);
    this.element.style.setProperty('--gg-ky', `${y.toFixed(1)}px`);
  }
}
