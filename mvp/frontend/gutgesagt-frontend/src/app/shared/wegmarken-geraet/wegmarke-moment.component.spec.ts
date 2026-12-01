import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { FEIER_BEWEGUNG } from '../feier/feier-keim.component';
import { FeierTonService } from '../feier/feier-ton.service';
import { WegmarkeMomentComponent } from './wegmarke-moment.component';
import { WEGMARKEN_GERAET } from './wegmarken-geraet';
import { WegmarkeMoment, WegmarkenGeraetService } from './wegmarken-geraet.service';

describe('WegmarkeMomentComponent (Neugier befriedigt, 28.11.2026)', () => {
  const moment = signal<WegmarkeMoment | null>(null);
  let schliessen: jasmine.Spy;
  let ton: jasmine.Spy;
  let fixture: ComponentFixture<WegmarkeMomentComponent>;

  function erstellen(): HTMLElement {
    schliessen = jasmine.createSpy('schliessen').and.callFake(() => moment.set(null));
    ton = jasmine.createSpy('spielen');
    TestBed.configureTestingModule({
      imports: [WegmarkeMomentComponent],
      providers: [
        provideRouter([]),
        { provide: WegmarkenGeraetService, useValue: { moment: moment.asReadonly(), schliessen } },
        { provide: FeierTonService, useValue: { spielen: ton } },
        { provide: FEIER_BEWEGUNG, useValue: false },
      ],
    });
    fixture = TestBed.createComponent(WegmarkeMomentComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => moment.set(null));

  it('hält die Live-Region bereit, auch ohne Moment', () => {
    const element = erstellen();
    expect(element.querySelector('[role="status"]')).not.toBeNull();
    expect(element.querySelector('.wegmarke-moment')).toBeNull();
  });

  it('zeigt den Moment mit Keim, ohne Ton; gemerkt mit Link zu den Meilensteinen auf „Fortschritt“', () => {
    const element = erstellen();
    moment.set({ wegmarke: WEGMARKEN_GERAET['neugier-1'], gemerkt: true });
    fixture.detectChanges();

    // Die Live-Region sagt nur den kurzen Satz an, nicht Link und Knopf
    const status = element.querySelector('[role="status"]')!;
    expect(status.textContent?.trim()).toBe('Neuer Meilenstein: Neugier befriedigt');
    expect(status.querySelector('button, a')).toBeNull();
    expect(element.querySelector('app-feier-keim')).not.toBeNull();
    expect(element.querySelector('h2')?.textContent?.trim()).toBe('Neugier befriedigt');
    const link = element.querySelector('.wegmarke-moment-gemerkt a')!;
    expect(link.textContent?.trim()).toBe('Fortschritt');
    expect(link.getAttribute('href')).toBe('/fortschritt?tab=meilensteine');
    expect(ton).not.toHaveBeenCalled();
  });

  it('ohne Vermerk kein Satz zum Gerät; „Schließen“ nimmt ihn weg', () => {
    const element = erstellen();
    moment.set({ wegmarke: WEGMARKEN_GERAET['neugier-1'], gemerkt: false });
    fixture.detectChanges();

    expect(element.querySelector('.wegmarke-moment-gemerkt')).toBeNull();
    (element.querySelector('.wegmarke-moment-schliessen') as HTMLButtonElement).click();
    expect(schliessen).toHaveBeenCalled();
    fixture.detectChanges();
    expect(element.querySelector('.wegmarke-moment')).toBeNull();
  });

  it('Escape schließt den Moment', () => {
    const element = erstellen();
    moment.set({ wegmarke: WEGMARKEN_GERAET['neugier-1'], gemerkt: true });
    fixture.detectChanges();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(schliessen).toHaveBeenCalled();
    expect(element.querySelector('.wegmarke-moment')).toBeNull();
  });
});
