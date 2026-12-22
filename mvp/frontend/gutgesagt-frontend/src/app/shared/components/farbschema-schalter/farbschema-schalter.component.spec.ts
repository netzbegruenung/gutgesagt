import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FarbschemaService } from '../../../services/farbschema.service';
import { FarbschemaSchalterComponent } from './farbschema-schalter.component';

describe('FarbschemaSchalterComponent', () => {
  it('schaltet um und sagt den Zustand als Schalter an', () => {
    const dunkel = signal(false);
    TestBed.configureTestingModule({
      imports: [FarbschemaSchalterComponent],
      providers: [{ provide: FarbschemaService, useValue: { dunkel, umschalten: () => dunkel.update((d) => !d) } }],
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
});
