import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, ElementRef, OnInit, inject } from '@angular/core';

/** CSS-Variable am Wurzelelement mit der Höhe der festen „Weiter“-Leiste des Häppchens. */
export const HAEPPCHEN_LEISTE_VARIABLE = '--haeppchen-leiste-hoehe';

/**
 * Meldet die Höhe der festen „Weiter“-Leiste am Handy (haeppchen.component.css, .unten.klebt)
 * als CSS-Variable. Danach hält main unter der Fußzeile Platz frei und scroll-padding hält den
 * Fokus über der Leiste (styles.css, WCAG 2.4.11), auch wenn die Leiste bei großer Schrift oder
 * umbrechendem Text höher wird. Wie die Formular-Leiste (--feste-leiste-hoehe).
 */
@Directive({
  selector: '[appLeistenHoehe]',
  standalone: true,
})
export class LeistenHoeheDirective implements OnInit {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly wurzel = inject(DOCUMENT).documentElement;
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const setzen = () => this.wurzel.style.setProperty(HAEPPCHEN_LEISTE_VARIABLE, `${this.element.nativeElement.offsetHeight}px`);
    setzen();
    const beobachter = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(setzen);
    beobachter?.observe(this.element.nativeElement);
    this.destroyRef.onDestroy(() => {
      beobachter?.disconnect();
      this.wurzel.style.removeProperty(HAEPPCHEN_LEISTE_VARIABLE);
    });
  }
}
