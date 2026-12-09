import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { environment } from '../../environments/environment';
import { ProbeUebernehmenComponent } from './probe-uebernehmen.component';
import { ProbeService } from './probe.service';
import { PROBE_SCHLUESSEL } from './probe-speicher';
import { BEISPIEL_AUSSAGE } from './probe-beispiele';

const STAND_URL = `${environment.baseUrl}/api/v1/art9-einwilligung`;
const KOMMENTAR_URL = `${environment.baseUrl}/api/v1/commentary/addCommentary`;

function stand(eingewilligt: boolean, ohne: string | null = null) {
  return {
    eingewilligt,
    wortlaut: eingewilligt ? 'w1' : null,
    eingewilligt_am: null,
    widerrufen_am: null,
    aktueller_wortlaut: { kennung: 'w1', text: 'Wortlaut' },
    ohne_wortlaut: ohne,
    nutzungsbedingungen: { zugestimmt: true, stand: 's', zugestimmt_am: null, aktueller_stand: { kennung: 's', stand: 's' } },
  };
}

/** Jura-Akte 09.12.2026, Bedingung 5: erst Einwilligungen, dann je Entwurf ein eigener Klick. */
describe('ProbeUebernehmenComponent', () => {
  let fixture: ComponentFixture<ProbeUebernehmenComponent>;
  let http: HttpTestingController;
  let router: Router;
  let probe: ProbeService;

  beforeEach(async () => {
    sessionStorage.removeItem(PROBE_SCHLUESSEL);
    await TestBed.configureTestingModule({
      imports: [ProbeUebernehmenComponent, NoopAnimationsModule],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    spyOn(router, 'navigate').and.resolveTo(true);
    probe = TestBed.inject(ProbeService);
    probe.ablegen({ art: 'kommentar', titel: 'Im Altbau läuft sie längst', text: 'Verstehe ich, niemand will frieren.' });
    probe.ablegen({ art: 'einwurf', link: 'https://example.org/a', hinweis: 'Drei Winter' });
    fixture = TestBed.createComponent(ProbeUebernehmenComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    sessionStorage.removeItem(PROBE_SCHLUESSEL);
  });

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function klick(selektor: string): void {
    (el().querySelector(selektor) as HTMLElement).click();
    fixture.detectChanges();
  }

  it('Jura F2: ohne Wahl der Aussage geht nichts raus, die Wahl ist nicht vorbelegt', () => {
    http.expectOne(STAND_URL).flush(stand(true));
    fixture.detectChanges();
    const radios = Array.from(el().querySelectorAll<HTMLInputElement>('[data-testid="aussage-wahl"] input[type="radio"]'));
    expect(radios.length).toBe(2);
    expect(radios.some((r) => r.checked)).toBeFalse();
    expect(el().querySelector('[data-testid="aussage-hinweis"]')).toBeNull();
    klick('[data-testid="probe-veroeffentlichen"]');
    http.expectNone(KOMMENTAR_URL);
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('Wähl erst');
    expect(document.activeElement).toBe(radios[0]);
  });

  it('Jura F2: eine eigene, echte Aussage statt der Beispiel-Aussage', () => {
    http.expectOne(STAND_URL).flush(stand(true));
    fixture.detectChanges();
    klick('[data-testid="aussage-eigene"]');
    const feld = el().querySelector('[data-testid="aussage-eigene-text"]') as HTMLInputElement;
    feld.value = 'Tempo 30 macht die Stadt langsamer';
    feld.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="aussage-hinweis"]')?.textContent).toContain('„Tempo 30 macht die Stadt langsamer“');
    klick('[data-testid="probe-veroeffentlichen"]');
    expect(http.expectOne(KOMMENTAR_URL).request.body.statement_text).toBe('Tempo 30 macht die Stadt langsamer');
  });

  it('mit Einwilligung: voller Text, zwei gleiche Knöpfe, nichts von selbst', () => {
    http.expectOne(STAND_URL).flush(stand(true));
    fixture.detectChanges();
    expect(el().textContent).toContain('Diesen Entwurf jetzt veröffentlichen?');
    expect(el().textContent).toContain('Verstehe ich, niemand will frieren.');
    expect(el().textContent).toContain(BEISPIEL_AUSSAGE);
    const knoepfe = Array.from(el().querySelectorAll('.h-knoepfe button'));
    expect(knoepfe.length).toBe(2);
    expect(knoepfe[0].className).toBe(knoepfe[1].className);
    // Kein Speichern ohne Klick
    http.expectNone(KOMMENTAR_URL);
  });

  it('„Veröffentlichen“ schickt den Kommentar erst auf Klick, dann kommt der nächste Entwurf', () => {
    http.expectOne(STAND_URL).flush(stand(true));
    fixture.detectChanges();
    klick('[data-testid="aussage-beispiel"]');
    expect(el().querySelector('[data-testid="aussage-hinweis"]')?.textContent).toContain(
      `Die Aussage „${BEISPIEL_AUSSAGE}“ legen wir dabei als neue Aussage an; sie ist dann wie jede Aussage sichtbar.`,
    );
    (el().querySelector('[data-testid="probe-veroeffentlichen"]') as HTMLButtonElement).click();
    const anfrage = http.expectOne(KOMMENTAR_URL);
    expect(anfrage.request.body.commentary.title).toBe('Im Altbau läuft sie längst');
    expect(anfrage.request.body.statement_text).toBe(BEISPIEL_AUSSAGE);
    expect(anfrage.request.body.cc0_wortlaut).toBeTruthy();
    anfrage.flush({ id: 'k1' });
    fixture.detectChanges();
    expect(el().textContent).toContain('Diesen Einwurf jetzt in den Fangkorb?');
    // Verwerfen des letzten: Schlüssel weg, keine Anfrage
    (el().querySelector('[data-testid="probe-entwurf-verwerfen"]') as HTMLButtonElement).click();
    expect(sessionStorage.getItem(PROBE_SCHLUESSEL)).toBeNull();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/contributions');
  });

  it('ohne Art.-9-Einwilligung (bewusst ohne weiter): nichts veröffentlicht, Probe gelöscht', () => {
    http.expectOne(STAND_URL).flush(stand(false, 'w1'));
    fixture.detectChanges();
    expect(sessionStorage.getItem(PROBE_SCHLUESSEL)).toBeNull();
    expect(el().querySelector('[data-testid="probe-entwurf"]')).toBeNull();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/search');
  });

  it('noch nicht gefragt: zuerst die Einwilligung, der Entwurf bleibt und wird nicht gezeigt', () => {
    http.expectOne(STAND_URL).flush(stand(false));
    fixture.detectChanges();
    expect(router.navigate).toHaveBeenCalledWith(['/einwilligung'], jasmine.anything());
    expect(el().querySelector('[data-testid="probe-entwurf"]')).toBeNull();
    expect(probe.proben().length).toBe(2);
  });
});
