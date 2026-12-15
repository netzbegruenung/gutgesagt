import { TestBed } from '@angular/core/testing';

import { ANTWORTEN_ODER_LIEGEN_LASSEN } from '../../schreibregeln';
import { AntwortenOderLiegenLassenComponent } from './antworten-oder-liegen-lassen.component';

/** Review 09.12.2026, Fund 4: eine Quelle, drei Zeilen mit Icon statt eines Absatzes. */
describe('AntwortenOderLiegenLassenComponent', () => {
  function liste(): HTMLElement {
    const fixture = TestBed.createComponent(AntwortenOderLiegenLassenComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('fragt „Antworten oder liegen lassen?“ und nennt drei Lagen mit Rat', () => {
    expect(ANTWORTEN_ODER_LIEGEN_LASSEN.frage).toBe('Antworten oder liegen lassen?');
    // Was ein Screenreader liest: Lage, Doppelpunkt, Rat (Icon und Pfeil sind aria-hidden)
    const gelesen = Array.from(liste().querySelectorAll('li')).map((li) =>
      Array.from(li.querySelectorAll('.lage, .cdk-visually-hidden, .rat')).map((s) => s.textContent).join(''),
    );
    expect(gelesen).toEqual([
      'Große Reichweite: antworten, für die Mitlesenden',
      'Kleiner Account oder Troll: liegen lassen oder bei der Plattform melden',
      'Privater Chat: kurz und freundlich',
    ]);
  });

  it('Icons und Pfeil sind Schmuck, Screenreader hören „Lage: Rat“', () => {
    const el = liste();
    const erste = el.querySelector('li')!;
    const versteckt = Array.from(erste.querySelectorAll('[aria-hidden="true"]')).map((s) => s.textContent!.trim());
    expect(versteckt).toEqual(['📣', '→']);
    expect(erste.querySelector('.cdk-visually-hidden')?.textContent).toBe(': ');
    expect(el.querySelector('ul')?.getAttribute('role')).toBe('list');
  });
});
