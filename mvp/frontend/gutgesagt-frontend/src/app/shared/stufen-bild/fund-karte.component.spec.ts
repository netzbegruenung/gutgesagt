import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FundKarteComponent } from './fund-karte.component';
import { FundArt, Stufe } from './stufen-bild';

@Component({
  standalone: true,
  imports: [FundKarteComponent],
  template: `
    <app-fund-karte [art]="art()" [stufe]="stufe()" [klein]="klein()">
      <p fundKopf class="meta">Mira hat etwas Gutes gefunden · vor 2 Std.</p>
      <blockquote class="text">Ein Fund.</blockquote>
    </app-fund-karte>
  `,
})
class GastgeberComponent {
  readonly art = signal<FundArt>('gold');
  readonly stufe = signal<Stufe>('fund');
  readonly klein = signal(false);
}

describe('FundKarteComponent (GLOSSARY.md „Fund-Karte“)', () => {
  let fixture: ComponentFixture<GastgeberComponent>;
  const el = (): HTMLElement => fixture.nativeElement;
  const karte = (): HTMLElement => el().querySelector('app-fund-karte')!;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [GastgeberComponent] });
    fixture = TestBed.createComponent(GastgeberComponent);
    fixture.detectChanges();
  });

  it('Goldnugget: Wort und Metazeile im Kopfband, rechts das Nugget mit drei Funken, stumm; der Fund darunter', () => {
    expect(karte().classList).toContain('art-gold');
    expect(el().querySelector('.band .wort')!.textContent).toBe('Goldnugget');
    expect(el().querySelector('.band .texte .meta')!.textContent).toContain('Mira hat etwas Gutes gefunden');
    expect(el().querySelector('.koerper .text')!.textContent).toBe('Ein Fund.');
    const icon = el().querySelector('.band app-fund-icon svg')!;
    expect(icon.classList).toContain('icon-gold');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.querySelectorAll('.funke').length).toBe(3);
  });

  it('sagt Art und Stufe an: „Goldnugget. Stufe 1 von 3: Fund. …“', () => {
    expect(el().querySelector('article')!.getAttribute('aria-label')).toBe('Goldnugget. Stufe 1 von 3: Fund. Als Nächstes: der Punkt in einem Satz.');
    fixture.componentInstance.stufe.set('satz');
    fixture.detectChanges();
    expect(el().querySelector('article')!.getAttribute('aria-label')).toBe('Goldnugget. Stufe 2 von 3: Satz. Als Nächstes: die Antwort.');
  });

  it('braun setzt Klasse, Wort und Icon (vorbereitet für die Fundstück-Woche)', () => {
    fixture.componentInstance.art.set('braun');
    fixture.detectChanges();
    expect(karte().classList).toContain('art-braun');
    expect(karte().classList).not.toContain('art-gold');
    expect(el().querySelector('.band .wort')!.textContent).toBe('Braunbrocken');
    expect(el().querySelector('article')!.getAttribute('aria-label')).toMatch(/^Braunbrocken\. Stufe 1 von 3/);
    expect(el().querySelector('app-fund-icon svg')!.classList).toContain('icon-braun');
    expect(el().querySelector('app-fund-icon .icon-gold')).toBeNull();
  });

  it('kompakt ab Stufe 2: Klasse und kleineres Icon (70 statt 84 px), am Handy 56 px', () => {
    const icon = (): HTMLElement => el().querySelector('app-fund-icon')!;
    expect(icon().style.getPropertyValue('--fund-icon-breite')).toBe('84px');
    expect(icon().style.getPropertyValue('--fund-icon-handy')).toBe('56px');
    fixture.componentInstance.klein.set(true);
    fixture.detectChanges();
    expect(karte().classList).toContain('fund-karte--klein');
    expect(icon().style.getPropertyValue('--fund-icon-breite')).toBe('70px');
  });
});
