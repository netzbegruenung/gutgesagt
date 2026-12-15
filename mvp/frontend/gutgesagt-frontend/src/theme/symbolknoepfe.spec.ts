import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatButtonModule } from '@angular/material/button';

@Component({
  standalone: true,
  imports: [MatButtonModule],
  template: `
    <button mat-icon-button type="button" aria-label="Teilen"></button>
    <span class="cdk-visually-hidden">: antworten</span>
  `,
})
class ProbeComponent {}

describe('Regeln für alle Seiten in styles.css', () => {
  function element(auswahl: string): HTMLElement {
    const fixture = TestBed.createComponent(ProbeComponent);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector(auswahl);
  }

  // Materials outline: none schlug den allgemeinen Ring, sichtbar war nur ein Schleier (1,3:1)
  it('zeigt den Tastaturfokus an runden Symbolknöpfen als Ring', () => {
    const knopf = element('button');
    knopf.focus();
    expect(knopf.matches(':focus-visible')).toBeTrue();
    expect(getComputedStyle(knopf).outlineStyle).toBe('solid');
    expect(getComputedStyle(knopf).outlineWidth).toBe('3px');
  });

  // Die Regel des CDK kommt nur mit manchen Bauteilen; ohne sie stand „→ : antworten“ da
  it('versteckt .cdk-visually-hidden auch ohne die Regel aus dem CDK', () => {
    const text = element('.cdk-visually-hidden');
    expect(getComputedStyle(text).position).toBe('absolute');
    expect(text.offsetWidth).toBe(1);
  });
});
