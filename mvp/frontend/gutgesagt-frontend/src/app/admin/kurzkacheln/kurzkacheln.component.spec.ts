import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { KurzkachelnComponent } from './kurzkacheln.component';
import { environment } from '../../../environments/environment';

const EINLADUNGEN = `${environment.baseUrl}/api/v1/einladungen`;
const LINKS = `${environment.baseUrl}/api/v1/herkunft-pruefen`;

function einladung(id: string, zustand: string) {
  return {
    id,
    code: id,
    notiz: 'Beispiel',
    erlaubte_einloesungen: 5,
    einloesungen: 0,
    gueltig_bis: '2026-12-31',
    abgeschaltet: false,
    angelegt_am: '2026-11-01T00:00:00Z',
    zustand,
  };
}

describe('KurzkachelnComponent', () => {
  let fixture: ComponentFixture<KurzkachelnComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    spyOnProperty(document, 'visibilityState', 'get').and.returnValue('hidden');
    await TestBed.configureTestingModule({
      imports: [KurzkachelnComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(KurzkachelnComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('verlinkt die eigenen Seiten Einladungen und Links', () => {
    http.expectOne(EINLADUNGEN).flush({ einloesen_eingerichtet: true, einladungen: [] });
    http.expectOne(LINKS).flush({ aktiv: true, laeuft: false, geprueft: 0, letzter_lauf: null, auffaellig_gesamt: 0, auffaellig: [] });
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="kachel-einladungen"]')?.getAttribute('href')).toBe('/admin/einladungen');
    expect(el().querySelector('[data-testid="kachel-links"]')?.getAttribute('href')).toBe('/admin/links');
  });

  it('zählt aktive Einladungen und echte Fälle unter den Links, Fehlalarme getrennt', () => {
    http.expectOne(EINLADUNGEN).flush({
      einloesen_eingerichtet: true,
      einladungen: [einladung('a', 'aktiv'), einladung('b', 'abgelaufen'), einladung('c', 'aktiv')],
    });
    http.expectOne(LINKS).flush({
      aktiv: true,
      laeuft: false,
      geprueft: 640,
      letzter_lauf: '2026-12-01T03:00:00Z',
      auffaellig_gesamt: 153,
      auffaellig: [],
      gruppen: { kaputt: 20, umgezogen: 5, harmlos: 40, nicht_pruefbar: 88 },
    });
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="einladungen-zahl"]')?.textContent?.trim()).toBe('2');
    expect(el().querySelector('[data-testid="links-zahl"]')?.textContent?.trim()).toBe('25');
    expect(el().querySelector('[data-testid="kachel-links"]')?.textContent).toContain('128 Fehlalarme oder harmlos');
  });

  it('zeigt einen Strich, solange keine Antwort da ist, und „abgeschaltet“ beim Not-Aus', () => {
    expect(el().querySelector('[data-testid="einladungen-zahl"]')?.textContent?.trim()).toBe('–');
    http.expectOne(EINLADUNGEN).flush('weg', { status: 500, statusText: 'Server Error' });
    http.expectOne(LINKS).flush({ aktiv: false, laeuft: false, geprueft: 0, letzter_lauf: null, auffaellig_gesamt: 0, auffaellig: [] });
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="einladungen-zahl"]')?.textContent?.trim()).toBe('–');
    expect(el().querySelector('[data-testid="kachel-links"]')?.textContent).toContain('abgeschaltet');
  });
});
