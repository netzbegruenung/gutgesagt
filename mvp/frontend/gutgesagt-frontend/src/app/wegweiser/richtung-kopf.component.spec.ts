import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';

import { FunktionenService } from '../services/funktionen.service';
import { RichtungKopfComponent } from './richtung-kopf.component';

describe('RichtungKopfComponent: Etikett und Bildzeile über der Seite', () => {
  const schalter = signal(true);

  function bauen(pfad: string, teil: 'etikett' | 'bildzeile') {
    TestBed.configureTestingModule({
      imports: [RichtungKopfComponent],
      providers: [{ provide: FunktionenService, useValue: { an: () => schalter.asReadonly() } }],
    });
    const f = TestBed.createComponent(RichtungKopfComponent);
    f.componentRef.setInput('pfad', pfad);
    f.componentRef.setInput('teil', teil);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  beforeEach(() => schalter.set(true));

  it('Fundstücke: Etikett „Mitschreiben“ als Text, nicht als Link', () => {
    const el = bauen('/fangkorb', 'etikett');
    const etikett = el.querySelector('[data-testid="richtung-etikett"]')!;
    expect(etikett.textContent).toContain('Mitschreiben');
    expect(el.querySelector('a, button')).toBeNull();
  });

  it('Bildzeile: drei Schritte als Liste, der aktuelle mit aria-current="step"', () => {
    const el = bauen('/fangkorb', 'bildzeile');
    const liste = el.querySelector('ol')!;
    expect(liste.getAttribute('aria-label')).toBe('So entsteht eine Antwort');
    const schritte = Array.from(liste.querySelectorAll('li'));
    expect(schritte.map((s) => s.textContent?.trim().replace(/\s+/g, ' '))).toEqual(['📥Ablegen', '💬In einem Satz', '✍️Antwort']);
    expect(schritte.map((s) => s.getAttribute('aria-current'))).toEqual([null, 'step', null]);
  });

  it('Üben trägt seine eigene Bildzeile', () => {
    const el = bauen('/haeppchen', 'bildzeile');
    expect(el.querySelector('[aria-current="step"]')?.textContent).toContain('Häppchen');
  });

  it('nichts auf dem Start und nichts ohne Schalter', () => {
    expect(bauen('/search', 'etikett').textContent?.trim()).toBe('');
    TestBed.resetTestingModule();
    schalter.set(false);
    expect(bauen('/fangkorb', 'bildzeile').textContent?.trim()).toBe('');
  });
});
