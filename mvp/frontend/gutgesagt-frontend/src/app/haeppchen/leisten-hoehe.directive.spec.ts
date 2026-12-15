import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HAEPPCHEN_LEISTE_VARIABLE, LeistenHoeheDirective } from './leisten-hoehe.directive';

@Component({
  standalone: true,
  imports: [LeistenHoeheDirective],
  template: `@if (da()) {<div appLeistenHoehe style="height: 93px"></div>}`,
})
class GastComponent {
  readonly da = signal(true);
}

describe('LeistenHoeheDirective', () => {
  const wert = () => document.documentElement.style.getPropertyValue(HAEPPCHEN_LEISTE_VARIABLE);

  afterEach(() => document.documentElement.style.removeProperty(HAEPPCHEN_LEISTE_VARIABLE));

  it('meldet die Höhe der Leiste am Wurzelelement, für den Platz unter der Fußzeile', () => {
    const fixture = TestBed.createComponent(GastComponent);
    fixture.detectChanges();

    expect(wert()).toBe('93px');
  });

  it('nimmt die Variable wieder weg, wenn die Leiste geht (Rückfall 76 px in styles.css)', () => {
    const fixture = TestBed.createComponent(GastComponent);
    fixture.detectChanges();
    fixture.componentInstance.da.set(false);
    fixture.detectChanges();

    expect(wert()).toBe('');
  });
});
