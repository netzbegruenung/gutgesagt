import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SonnenlaufService } from '../../sonnenlauf/sonnenlauf.service';
import { FarbschemaSchalterComponent } from './farbschema-schalter.component';

describe('FarbschemaSchalterComponent', () => {
  it('schaltet um und sagt den Zustand als Schalter an', () => {
    const dunkel = signal(false);
    TestBed.configureTestingModule({
      imports: [FarbschemaSchalterComponent],
      providers: [{ provide: SonnenlaufService, useValue: { dunkel, umschalten: () => dunkel.update((d) => !d) } }],
    });
    const fixture = TestBed.createComponent(FarbschemaSchalterComponent);
    fixture.detectChanges();
    const knopf = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(knopf.getAttribute('role')).toBe('switch');
    expect(knopf.getAttribute('aria-checked')).toBe('false');
    knopf.click();
    fixture.detectChanges();
    expect(knopf.getAttribute('aria-checked')).toBe('true');
    expect(knopf.title).toBe('Hell anzeigen');
  });

  it('lässt den gewählten Knopf hell wie dunkel leuchten (Werte aus styles/sonne.css)', () => {
    TestBed.configureTestingModule({
      imports: [FarbschemaSchalterComponent],
      providers: [{ provide: SonnenlaufService, useValue: { dunkel: signal(false), umschalten: () => undefined } }],
    });
    const fixture = TestBed.createComponent(FarbschemaSchalterComponent);
    fixture.detectChanges();
    const knopf = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const knauf = knopf.querySelector('.knauf') as HTMLElement;
    for (const dunkel of ['false', 'true']) {
      knopf.setAttribute('aria-checked', dunkel);
      expect(getComputedStyle(knauf).boxShadow).withContext(`dunkel: ${dunkel}`).not.toBe('none');
    }
  });
});
