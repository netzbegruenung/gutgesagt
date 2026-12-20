import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';

import { FunktionenService } from '../services/funktionen.service';
import { RichtungKopfComponent } from './richtung-kopf.component';

describe('RichtungKopfComponent: die Schrittreihe Fund · Satz · Antwort', () => {
  const schalter = signal(true);

  function bauen(pfad: string): HTMLElement {
    TestBed.configureTestingModule({
      imports: [RichtungKopfComponent],
      providers: [provideRouter([]), { provide: FunktionenService, useValue: { an: () => schalter.asReadonly() } }],
    });
    const f = TestBed.createComponent(RichtungKopfComponent);
    f.componentRef.setInput('pfad', pfad);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  beforeEach(() => schalter.set(true));

  it('drei antippbare Schritte; der aktuelle trägt aria-current="step" und den Zustand als Text', () => {
    const el = bauen('/fangkorb');
    const schritte = Array.from(el.querySelectorAll('li'));
    expect(schritte.map((s) => s.querySelector('.wort')!.textContent)).toEqual(['Fund', 'Satz', 'Antwort']);
    expect(schritte.map((s) => s.querySelector('a')!.getAttribute('href'))).toEqual(['/mitschreiben/fund', '/fangkorb', '/contributions']);
    expect(schritte.map((s) => s.querySelector('a')!.getAttribute('aria-current'))).toEqual([null, 'step', null]);
    expect(schritte.map((s) => s.querySelector('.visually-hidden')!.textContent)).toEqual([': erledigt', ': jetzt', ': noch offen']);
    expect(el.querySelector('nav')!.getAttribute('aria-label')).toBe('So entsteht eine Antwort');
    // Zeichen sind stumm: Wort und Zustand stehen als Text daneben
    expect(Array.from(el.querySelectorAll('.kreis')).every((k) => k.getAttribute('aria-hidden') === 'true')).toBeTrue();
  });

  it('der Schritt folgt der Seite: Fund, Schreibseite = Satz, Antwort', () => {
    const aktuell = (el: HTMLElement) => el.querySelector('[aria-current="step"] .wort')?.textContent;
    expect(aktuell(bauen('/mitschreiben/fund'))).toBe('Fund');
    TestBed.resetTestingModule();
    expect(aktuell(bauen('/destillieren/abc'))).toBe('Satz');
    TestBed.resetTestingModule();
    expect(aktuell(bauen('/contributions'))).toBe('Antwort');
  });

  it('keine Reihe auf Start, Üben und Fortschritt', () => {
    for (const pfad of ['/search', '/haeppchen', '/fortschritt']) {
      TestBed.resetTestingModule();
      expect(bauen(pfad).textContent?.trim()).withContext(pfad).toBe('');
    }
  });

  it('nichts ohne Schalter', () => {
    schalter.set(false);
    expect(bauen('/fangkorb').textContent?.trim()).toBe('');
  });
});
