import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';

import { SAISON_NACHLADEN_MS, SaisonZielComponent } from './saison-ziel.component';
import { environment } from '../../environments/environment';
import { FunktionenService } from '../services/funktionen.service';

const URL = `${environment.baseUrl}/api/v1/saisons/aktuell`;

describe('SaisonZielComponent', () => {
  let fixture: ComponentFixture<SaisonZielComponent>;
  let http: HttpTestingController;
  /** Welche Schalter die Komponente fragt; als Basisfunktion keinen (Schalter-Umbau 27.11.). */
  let gefragt: string[];

  beforeEach(async () => {
    gefragt = [];
    await TestBed.configureTestingModule({
      imports: [SaisonZielComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: FunktionenService,
          useValue: {
            // Alle Schalter aus
            stand$: (name: string) => {
              gefragt.push(name);
              return of(false);
            },
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(SaisonZielComponent);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  function bereich(): HTMLElement | null {
    return fixture.nativeElement.querySelector('[data-testid="saison-ziel"]');
  }

  it('fragt ohne Schalter direkt den Endpunkt (Basisfunktion, antwortet im Leerfall 200)', () => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ balken: null });
    expect(gefragt).toEqual([]);
    expect(bereich()).toBeNull();
  });

  it('zeigt nichts, wenn ein älterer Server den Schalter als aus meldet (200, aktiv false)', () => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ balken: null, aktiv: false });
    fixture.detectChanges();
    expect(bereich()).toBeNull();
  });

  it('zeigt nichts bei einem 404 eines älteren Backends', () => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ detail: 'Nicht gefunden' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(bereich()).toBeNull();
  });

  it('zeigt nichts unter der Schwelle', () => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ balken: null });
    fixture.detectChanges();
    expect(bereich()).toBeNull();
  });

  // R26 #14: eine Einheit statt zwei („N-mal widersprochen“ und „N Widerspruchs-Wochen“)
  it('zählt in einer Einheit, ehrlich, nie Menschen; nur das Erreichte, ohne Ziel und Balken (13.12.2026)', () => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ balken: { name: 'Frühjahr 27', ziel: 1000, erreicht: 312 } });
    fixture.detectChanges();

    expect(bereich()).not.toBeNull();
    expect(bereich()!.getAttribute('aria-labelledby')).toBe('saison-ziel-titel');
    expect(bereich()!.querySelector('#saison-ziel-titel')!.textContent).toBe('Gemeinsam gut gesagt');
    expect(text()).toContain('Saison Frühjahr 27: zusammen schon 312-mal öffentlich widersprochen.');
    expect(text()).not.toMatch(/1\.000|\bvon\b|Ziel/);
    expect(text()).not.toContain('Widerspruchs-Wochen');
    expect(text()).not.toContain('Menschen');
    expect(fixture.nativeElement.querySelector('progress, [role="progressbar"]')).toBeNull();
  });

  it('am Saisonstart (0) gibt es den Bereich nicht: kein „0-mal“, keine Einladung, kein Ziel', () => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ balken: { name: 'Winter 26/27', ziel: 500, erreicht: 0 } });
    fixture.detectChanges();
    expect(bereich()).toBeNull();
  });

  it('über dem Ziel: nur die Zahl, kein „Ziel geschafft“', () => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ balken: { name: 'Winter 26', ziel: 100, erreicht: 130 } });
    fixture.detectChanges();
    expect(text()).toContain('zusammen schon 130-mal öffentlich widersprochen.');
    expect(text()).not.toContain('Ziel');
  });

  it('nennt kein Ende und keine Frist', () => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ balken: { name: 'Winter 26', ziel: 100, erreicht: 10 } });
    fixture.detectChanges();
    expect(text()).not.toMatch(/noch \d+ Tage|bis zum|endet/);
  });

  it('lädt selbst nach: Einschalten kommt ohne Neuladen an', fakeAsync(() => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ balken: null });
    fixture.detectChanges();
    expect(bereich()).toBeNull();

    tick(SAISON_NACHLADEN_MS);
    http.expectOne(URL).flush({ balken: { name: 'Winter 26', ziel: 100, erreicht: 10 } });
    fixture.detectChanges();
    expect(bereich()).not.toBeNull();
    fixture.destroy();
  }));

  it('erscheint nach der ersten gezählten Woche von selbst (0 → 1)', fakeAsync(() => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ balken: { name: 'Winter 26', ziel: 100, erreicht: 0 } });
    fixture.detectChanges();
    expect(bereich()).toBeNull();

    tick(SAISON_NACHLADEN_MS);
    http.expectOne(URL).flush({ balken: { name: 'Winter 26', ziel: 100, erreicht: 1 } });
    fixture.detectChanges();
    expect(text()).toContain('zusammen schon 1-mal öffentlich widersprochen.');
    fixture.destroy();
  }));

  it('behält nach einem Fehler den letzten Stand', fakeAsync(() => {
    fixture.detectChanges();
    http.expectOne(URL).flush({ balken: { name: 'Winter 26', ziel: 100, erreicht: 10 } });
    tick(SAISON_NACHLADEN_MS);
    http.expectOne(URL).flush('kaputt', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(bereich()).not.toBeNull();
    fixture.destroy();
  }));
});
