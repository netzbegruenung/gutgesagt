import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BuehneService } from '../shared/buehne/buehne.service';
import { RundgangAngebotComponent } from './rundgang-angebot.component';
import { RundgangAngebotService } from './rundgang-angebot.service';

describe('RundgangAngebotComponent', () => {
  const aktuell = signal<{ ausloeser: string; satz: string } | null>(null);
  const annehmen = jasmine.createSpy('annehmen');
  const wegklicken = jasmine.createSpy('wegklicken');

  beforeEach(() => {
    aktuell.set(null);
    annehmen.calls.reset();
    wegklicken.calls.reset();
    TestBed.configureTestingModule({
      imports: [RundgangAngebotComponent],
      providers: [
        { provide: RundgangAngebotService, useValue: { aktuell, annehmen, wegklicken } },
        { provide: BuehneService, useValue: { lage: () => 'unten' } },
      ],
    });
  });

  it('zeigt ohne Angebot nichts', () => {
    const f = TestBed.createComponent(RundgangAngebotComponent);
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-testid="rundgang-angebot"]')).toBeNull();
  });

  it('zeigt „Kurzer Rundgang?“ mit Satz und zwei Knöpfen, die den Dienst rufen', () => {
    aktuell.set({ ausloeser: 'suche', satz: 'Ein Satz.' });
    const f = TestBed.createComponent(RundgangAngebotComponent);
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('h2')!.textContent).toBe('Kurzer Rundgang?');
    expect(el.querySelector('p')!.textContent).toBe('Ein Satz.');
    el.querySelector<HTMLButtonElement>('[data-testid="angebot-ja"]')!.click();
    el.querySelector<HTMLButtonElement>('[data-testid="angebot-nein"]')!.click();
    expect(annehmen).toHaveBeenCalledTimes(1);
    expect(wegklicken).toHaveBeenCalledTimes(1);
  });
});
