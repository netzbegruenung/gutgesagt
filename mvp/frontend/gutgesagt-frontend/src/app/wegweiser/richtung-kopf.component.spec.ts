import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';

import { FunktionenService } from '../services/funktionen.service';
import { RichtungKopfComponent } from './richtung-kopf.component';
import { StapelStufeService } from './stapel-stufe.service';
import { RICHTUNG_SCHLUESSEL, RichtungService } from './richtung.service';

describe('RichtungKopfComponent: Richtungsmarke und Bildzeile über der Seite', () => {
  const schalter = signal(true);
  let fixture: { detectChanges(): void };

  function bauen(pfad: string, teil: 'marke' | 'bildzeile') {
    TestBed.configureTestingModule({
      imports: [RichtungKopfComponent],
      providers: [{ provide: FunktionenService, useValue: { an: () => schalter.asReadonly() } }],
    });
    const f = TestBed.createComponent(RichtungKopfComponent);
    f.componentRef.setInput('pfad', pfad);
    f.componentRef.setInput('teil', teil);
    f.detectChanges();
    fixture = f;
    return f.nativeElement as HTMLElement;
  }

  beforeEach(() => schalter.set(true));

  it('Fundstücke: Richtungsmarke „Mitschreiben“ als Text, nicht als Link', () => {
    const el = bauen('/fangkorb', 'marke');
    const marke = el.querySelector('[data-testid="richtung-marke"]')!;
    expect(marke.textContent).toContain('Mitschreiben');
    expect(el.querySelector('a, button')).toBeNull();
  });

  it('Bildzeile: drei Formen Fund · Satz · Antwort, der aktuelle mit aria-current="step" und Zustand als Text', () => {
    const el = bauen('/fangkorb', 'bildzeile');
    const liste = el.querySelector('ol')!;
    expect(liste.getAttribute('aria-label')).toBe('So entsteht eine Antwort');
    const schritte = Array.from(liste.querySelectorAll('li'));
    expect(schritte.map((s) => s.querySelector('.wort')!.textContent)).toEqual(['Fund', 'Satz', 'Antwort']);
    expect(schritte.map((s) => s.querySelector('.visually-hidden')!.textContent)).toEqual([': erledigt', ': jetzt', ': noch offen']);
    expect(schritte.map((s) => s.getAttribute('aria-current'))).toEqual([null, 'step', null]);
    // Formen statt Symbole, stumm; erledigt mit Haken, offen gestrichelt
    expect(schritte.map((s) => s.querySelector('svg')!.getAttribute('aria-hidden'))).toEqual(['true', 'true', 'true']);
    expect(schritte[0].querySelector('svg')!.classList).toContain('stufe-fund');
    expect(schritte[0].querySelector('.haken')).toBeTruthy();
    expect(schritte[2].querySelector('svg')!.classList).toContain('offen');
    expect(el.textContent).not.toContain('📥');
  });

  it('auf den Fundstücken folgt die Bildzeile der obersten Karte im Stapel', () => {
    const aktuell = (el: HTMLElement) => el.querySelector('[aria-current="step"] .wort')?.textContent;
    let el = bauen('/fangkorb', 'bildzeile');
    const stufe = TestBed.inject(StapelStufeService);
    stufe.melden(2);
    fixture.detectChanges();
    expect(aktuell(el)).toBe('Antwort');
    stufe.melden(1);
    fixture.detectChanges();
    expect(aktuell(el)).toBe('Satz');
    stufe.melden(null);
    fixture.detectChanges();
    expect(aktuell(el)).toBe('Satz');
    // auf anderen Seiten zählt die Meldung nicht
    TestBed.resetTestingModule();
    el = bauen('/contributions', 'bildzeile');
    TestBed.inject(StapelStufeService).melden(1);
    fixture.detectChanges();
    expect(aktuell(el)).toBe('Antwort');
  });

  it('Üben trägt seine eigene Bildzeile', () => {
    const el = bauen('/haeppchen', 'bildzeile');
    expect(el.querySelector('[aria-current="step"]')?.textContent).toContain('Häppchen');
  });

  it('Fortschritt trägt „Üben“ nur, wenn Üben an ist (Review #1088 Befund 7)', () => {
    localStorage.removeItem(RICHTUNG_SCHLUESSEL);
    let el = bauen('/fortschritt', 'marke');
    expect(el.textContent?.trim()).toBe('');
    TestBed.inject(RichtungService).waehlen('ueben');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="richtung-marke"]')?.textContent).toContain('Üben');
    localStorage.removeItem(RICHTUNG_SCHLUESSEL);
    TestBed.resetTestingModule();
    el = bauen('/fortschritt', 'bildzeile');
    expect(el.querySelector('ol')).toBeNull();
  });

  it('nichts auf dem Start und nichts ohne Schalter', () => {
    expect(bauen('/search', 'marke').textContent?.trim()).toBe('');
    TestBed.resetTestingModule();
    schalter.set(false);
    expect(bauen('/fangkorb', 'bildzeile').textContent?.trim()).toBe('');
  });
});
