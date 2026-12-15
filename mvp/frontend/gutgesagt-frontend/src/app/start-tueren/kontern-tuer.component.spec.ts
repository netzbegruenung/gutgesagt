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

describe('KonternTuerComponent: Tür „Antwort finden“ der Startseite', () => {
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

  it('das Suchfeld steht in der Tür, mit Fokus-Ziel', () => {
    fixture.detectChanges();
    http.match(METRICS).forEach((r) => r.flush(BESTAND));
    const el: HTMLElement = fixture.nativeElement;
    expect(text(el, 'h2')).toBe('Antwort finden');
    expect(el.querySelector('section.tuer.kontern app-search')).not.toBeNull();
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

  // Entscheidung Maintainer 09.12.2026: „„+N“ behalten“, nur wenn N > 0
  it('mit Zuwachs „N Antworten parat · +N diese Woche“, gerundet und nie mehr als der Bestand', () => {
    fixture.detectChanges();
    http.match(METRICS).forEach((r) => r.flush({ ...BESTAND, commentary_count: 98, zuwachs: { neu_7_tage: 98, zuletzt_ergaenzt: null } }));
    fixture.detectChanges();
    expect(text(fixture.nativeElement, '[data-testid="bestand"]')).toBe('90 Antworten parat · +90 diese Woche');
  });

  for (const zuwachs of [null, { neu_7_tage: null, zuletzt_ergaenzt: '2026-12-01' }, { neu_7_tage: 0, zuletzt_ergaenzt: null }, { neu_7_tage: 2, zuletzt_ergaenzt: null }]) {
    it(`ohne Zuwachs (${JSON.stringify(zuwachs)}) kein „+0“`, () => {
      fixture.detectChanges();
      http.match(METRICS).forEach((r) => r.flush({ ...BESTAND, zuwachs }));
      fixture.detectChanges();
      expect(text(fixture.nativeElement, '[data-testid="bestand"]')).toBe('800 Antworten parat');
    });
  }

  it('ohne Bestandszahl (zu wenig oder Fehler) die Zeile ohne Zahl', () => {
    fixture.detectChanges();
    http.match(METRICS).forEach((r) => r.flush({ ...BESTAND, commentary_count: 3, zuwachs: { neu_7_tage: 3, zuletzt_ergaenzt: null } }));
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
