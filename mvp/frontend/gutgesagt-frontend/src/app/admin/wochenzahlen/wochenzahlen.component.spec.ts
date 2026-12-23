import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { MetricsService } from '../../services/metrics.service';
import { Wochenzahl } from '../../services/dtos/metricsDtos';
import { wochenSatz } from './wochenzahlen-satz';
import { WochenzahlenComponent } from './wochenzahlen.component';

const woche = (woche_ab: string, laeuft: boolean, n: number[]): Wochenzahl => ({
  woche_ab,
  laeuft,
  beitraege: n[0],
  einwuerfe: n[1],
  saetze: n[2],
  haeppchen: n[3],
});

const WOCHEN = [
  woche('2026-12-21', true, [1, 0, 0, 0]),
  woche('2026-12-14', false, [3, 5, 2, 4]),
  woche('2026-12-07', false, [4, 9, 2, 1]),
];

describe('Wochenzahlen', () => {
  it('der Satz nennt die letzte volle Woche und den größten Rückgang', () => {
    expect(wochenSatz(WOCHEN)).toBe(
      'Letzte volle Woche (ab 14.12.): 3 Beiträge, 5 Einwürfe, 2 Sätze, 4 geübte Häppchen. ' +
        'Größte Lücke: Einwürfe, 4 weniger als in der Woche davor.',
    );
  });

  it('ohne Rückgang sagt der Satz das', () => {
    expect(wochenSatz([WOCHEN[1], WOCHEN[1]])).toContain('Nichts ging gegenüber der Woche davor zurück.');
    expect(wochenSatz([WOCHEN[0]])).toBe('Noch keine volle Woche.');
  });

  it('zeigt Satz und aufklappbare Tabelle', () => {
    const metrics = jasmine.createSpyObj('MetricsService', ['getWochenzahlen']);
    metrics.getWochenzahlen.and.returnValue(of({ wochen: WOCHEN }));
    TestBed.configureTestingModule({
      imports: [WochenzahlenComponent],
      providers: [{ provide: MetricsService, useValue: metrics }],
    });
    const fixture = TestBed.createComponent(WochenzahlenComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('[data-testid="wochenzahlen-satz"]')?.textContent).toContain('Größte Lücke: Einwürfe');
    expect(el.querySelectorAll('[data-testid="wochenzahlen-zeile"]').length).toBe(3);
    expect(el.querySelector('details')?.open).toBeFalse();
    fixture.destroy();
  });

  it('in der Bilanz je Tag: nur die Tabelle, ohne Häppchen', () => {
    const metrics = jasmine.createSpyObj('MetricsService', ['getTageszahlen']);
    metrics.getTageszahlen.and.returnValue(
      of({ tage: [{ tag: '2026-12-23', laeuft: true, beitraege: 1, einwuerfe: 2, saetze: 0 }] }),
    );
    TestBed.configureTestingModule({
      imports: [WochenzahlenComponent],
      providers: [{ provide: MetricsService, useValue: metrics }],
    });
    const fixture = TestBed.createComponent(WochenzahlenComponent);
    fixture.componentRef.setInput('ansicht', 'tage');
    fixture.componentRef.setInput('zeitraum', 14);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(metrics.getTageszahlen).toHaveBeenCalledOnceWith(14, true);
    expect(el.querySelector('[data-testid="wochenzahlen-satz"]')).toBeNull();
    expect(el.querySelector('[data-testid="wochenzahlen-zeile"]')?.textContent).toContain('23.12.');
    expect(el.querySelector('thead')?.textContent).not.toContain('chen');
    expect(el.querySelector('thead')?.textContent).toContain('nach letztem Speichern');
    fixture.destroy();
  });
});
