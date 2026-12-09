import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { BESTAND_NACHLADEN_MS, KonternTuerComponent } from './kontern-tuer.component';
import { environment } from '../../environments/environment';

const METRICS = `${environment.baseUrl}/api/v1/metrics/getMetrics`;
const BESTAND = { content_count: 1200, statement_count: 263, commentary_count: 812, reference_count: 40 };

function text(el: ParentNode, selektor: string): string {
  return (el.querySelector(selektor)?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('KonternTuerComponent: Tür „Spruch kontern“ der Startseite', () => {
  let fixture: ComponentFixture<KonternTuerComponent>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [KonternTuerComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideNoopAnimations()],
    });
    fixture = TestBed.createComponent(KonternTuerComponent);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  it('das Suchfeld steht in der Tür, mit Ziel für Rundgang und Fokus', () => {
    fixture.detectChanges();
    http.match(METRICS).forEach((r) => r.flush(BESTAND));
    const el: HTMLElement = fixture.nativeElement;
    expect(text(el, 'h2')).toBe('Spruch kontern');
    const suche = el.querySelector('section.tuer.kontern app-search')!;
    expect(suche.getAttribute('data-rundgang')).toBe('startsuche');
    expect(el.querySelector('#suche')).not.toBeNull();
  });

  it('die Bestandszahl als „N Antworten parat“, abgerundet, ohne „ist deine die nächste?“', () => {
    fixture.detectChanges();
    http.match(METRICS).forEach((r) => r.flush(BESTAND));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(text(el, '[data-testid="bestand"]')).toBe('800 Antworten parat');
    expect(el.textContent).not.toContain('ist deine die nächste?');
  });

  it('ohne Bestandszahl (zu wenig oder Fehler) die Zeile ohne Zahl', () => {
    fixture.detectChanges();
    http.match(METRICS).forEach((r) => r.flush({ ...BESTAND, commentary_count: 3 }));
    fixture.detectChanges();
    expect(text(fixture.nativeElement, '[data-testid="bestand"]')).toBe('Antworten aus der Community');
  });

  it('lädt die Zahl still nach, ohne Neuladen', fakeAsync(() => {
    fixture.detectChanges();
    http.match(METRICS).forEach((r) => r.flush({ ...BESTAND, commentary_count: 3 }));
    tick(BESTAND_NACHLADEN_MS);
    http.match(METRICS).forEach((r) => r.flush(BESTAND));
    fixture.detectChanges();
    expect(text(fixture.nativeElement, '[data-testid="bestand"]')).toBe('800 Antworten parat');
    fixture.destroy();
  }));
});
