import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { MetricsService } from '../../services/metrics.service';
import { EinstiegResponse } from '../../services/dtos/metricsDtos';
import { EinstiegComponent } from './einstieg.component';

const ANTWORT: EinstiegResponse = {
  aktiv: true,
  ab: '2027-01-04',
  zeilen: [
    {
      von: '2027-01-04',
      bis: '2027-01-10',
      zugestimmt: 20,
      eingewilligt: 15,
      beigetragen: null,
      mehrtaegig: null,
      wieder: null,
      wieder_offen: true,
      median_tage: null,
    },
  ],
};

function baue(antwort: EinstiegResponse): HTMLElement {
  const metrics = jasmine.createSpyObj('MetricsService', ['getEinstieg']);
  metrics.getEinstieg.and.returnValue(of(antwort));
  TestBed.configureTestingModule({
    imports: [EinstiegComponent],
    providers: [{ provide: MetricsService, useValue: metrics }],
  });
  const fixture = TestBed.createComponent(EinstiegComponent);
  fixture.detectChanges();
  return fixture.nativeElement;
}

describe('Einstieg', () => {
  it('zeigt die gerundeten Zahlen, „<5“ und „noch offen“, ohne Quoten', () => {
    const el = baue(ANTWORT);

    expect(el.querySelector('[data-testid="einstieg-satz"]')?.textContent).toContain(
      '20 zugestimmt, 15 eingewilligt, <5 beigetragen',
    );
    expect(el.textContent).toContain('noch offen');
    expect(el.textContent).not.toContain('%');
  });

  it('Schalter aus: kein Abschnitt', () => {
    expect(baue({ aktiv: false, zeilen: [] }).querySelector('[data-testid="bereich-einstieg"]')).toBeNull();
  });
});
