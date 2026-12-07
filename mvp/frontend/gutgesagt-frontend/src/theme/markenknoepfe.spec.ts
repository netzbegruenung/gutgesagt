import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatButtonModule } from '@angular/material/button';

/**
 * Volle Markenknoepfe (custom-theme.scss, „Material button customizations“): Im Dunkelmodus
 * werden sie nie heller, Weiss darauf bleibt bei Ruhe, Hover, Fokus und Druck mindestens 4,5:1;
 * den Fokus zeigt ein Ring statt Materials Schleier (vorher 3,4:1 bei „Destillieren“, #887).
 */
@Component({
  standalone: true,
  imports: [MatButtonModule],
  template: `
    <button mat-raised-button type="button" class="gutgesagt-primary-dark">Destillieren</button>
    <button mat-raised-button type="button" class="gutgesagt-primary">Weiter</button>
    <!-- Such-Band der Startseite: Grund wie in search-view.component.scss, Knopf mit eigenen Farben (styles.css) -->
    <section class="such-band" style="background-color: var(--kopf)">
      <div class="search-button-container">
        <button mat-raised-button type="submit" class="gutgesagt-primary-dark search-button">Suchen</button>
      </div>
    </section>
  `,
})
class KnoepfeComponent {}

type Rgb = [number, number, number];

function rgb(farbe: string): Rgb {
  const [r, g, b] = farbe.match(/[\d.]+/g)!.map(Number);
  return [r, g, b];
}

function luminanz([r, g, b]: Rgb): number {
  const kanal = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * kanal(r) + 0.7152 * kanal(g) + 0.0722 * kanal(b);
}

function kontrast(a: Rgb, b: Rgb): number {
  const [hell, dunkel] = [luminanz(a), luminanz(b)].sort((x, y) => y - x);
  return (hell + 0.05) / (dunkel + 0.05);
}

/** Eine CSS-Farbe aufgeloest, wie der Browser sie rechnet. */
function aufgeloest(farbe: string): Rgb {
  const probe = document.createElement('span');
  probe.style.color = farbe;
  document.body.appendChild(probe);
  const wert = getComputedStyle(probe).color;
  probe.remove();
  return rgb(wert);
}

describe('Volle Markenknoepfe (custom-theme.scss)', () => {
  let fixture: ComponentFixture<KnoepfeComponent>;

  const knoepfe = () => Array.from(fixture.nativeElement.querySelectorAll('button:not(.search-button)')) as HTMLButtonElement[];
  const suchKnopf = () => fixture.nativeElement.querySelector('.search-button') as HTMLButtonElement;
  const variable = (el: HTMLElement, name: string) => getComputedStyle(el).getPropertyValue(name).trim();

  /** Fuellung mit Materials Schleier im Zustand (hover, focus, pressed) gemischt. */
  function mitSchleier(knopf: HTMLButtonElement, zustand: 'hover' | 'focus' | 'pressed'): Rgb {
    const grund = rgb(getComputedStyle(knopf).backgroundColor);
    const deckkraft = parseFloat(variable(knopf, `--mat-button-protected-${zustand}-state-layer-opacity`) || '0');
    const schleier = aufgeloest(variable(knopf, '--mat-button-protected-state-layer-color') || 'transparent');
    return grund.map((g, i) => g * (1 - deckkraft) + schleier[i] * deckkraft) as Rgb;
  }

  function erstellen(): void {
    fixture = TestBed.createComponent(KnoepfeComponent);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [KnoepfeComponent] });
  });

  afterEach(() => document.documentElement.removeAttribute('data-theme'));

  for (const schema of ['hell', 'dunkel'] as const) {
    it(`zeigt den Fokus ${schema} ohne Schleier, Weiss bleibt in jedem Zustand ueber 4,5:1`, () => {
      if (schema === 'dunkel') document.documentElement.setAttribute('data-theme', 'dark');
      erstellen();

      for (const knopf of knoepfe()) {
        const schrift = rgb(getComputedStyle(knopf).color);
        expect(schrift).withContext(knopf.className).toEqual([255, 255, 255]);
        expect(variable(knopf, '--mat-button-protected-focus-state-layer-opacity')).withContext(knopf.className).toBe('0');
        for (const zustand of ['hover', 'focus', 'pressed'] as const) {
          expect(kontrast(mitSchleier(knopf, zustand), schrift))
            .withContext(`${knopf.className} ${zustand}`)
            .toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }

  it('hellt im Dunkelmodus nie auf: Hover und Druck dunkeln die Markenfarbe ab', () => {
    document.documentElement.setAttribute('data-theme', 'dark');
    erstellen();

    for (const knopf of knoepfe()) {
      const ruhig = luminanz(rgb(getComputedStyle(knopf).backgroundColor));
      for (const zustand of ['hover', 'focus', 'pressed'] as const) {
        expect(luminanz(mitSchleier(knopf, zustand))).withContext(`${knopf.className} ${zustand}`).toBeLessThanOrEqual(ruhig);
      }
    }
  });

  /** Ring (outline) nach Tastaturfokus; der Ring liegt mit Abstand auf dem Grund daneben (WCAG 1.4.11). */
  function ringNachFokus(knopf: HTMLButtonElement): CSSStyleDeclaration {
    knopf.focus();
    // Ohne vorherigen Mausklick gilt der Fokus als Tastaturfokus
    expect(knopf.matches(':focus-visible')).toBeTrue();
    const stil = getComputedStyle(knopf);
    expect(stil.outlineStyle).toBe('solid');
    expect(stil.outlineWidth).toBe('2px');
    expect(stil.outlineOffset).toBe('2px');
    return stil;
  }

  for (const schema of ['hell', 'dunkel'] as const) {
    it(`zeigt den Tastaturfokus ${schema} als Ring mit Abstand, mindestens 3:1 zur Seite`, () => {
      if (schema === 'dunkel') document.documentElement.setAttribute('data-theme', 'dark');
      erstellen();
      const seite = aufgeloest('var(--flaeche)');

      for (const knopf of knoepfe()) {
        const ring = rgb(ringNachFokus(knopf).outlineColor);
        expect(kontrast(ring, seite)).withContext(knopf.className).toBeGreaterThanOrEqual(3);
      }
    });

    it(`zeigt den Fokus am Suchen-Knopf auf dem Such-Band ${schema} als Ring, mindestens 3:1 zum Band`, () => {
      if (schema === 'dunkel') document.documentElement.setAttribute('data-theme', 'dark');
      erstellen();
      const knopf = suchKnopf();
      const band = rgb(getComputedStyle(knopf.closest('.such-band')!).backgroundColor);

      const ring = rgb(ringNachFokus(knopf).outlineColor);
      expect(kontrast(ring, band)).toBeGreaterThanOrEqual(3);
    });
  }
});
