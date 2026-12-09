import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../environments/environment';
import { LoggingService } from '../../services/logging.service';
import { UpdateMailEinwilligungComponent } from './update-mail-einwilligung.component';
import { UpdateMailEinwilligungStand } from './update-mail-einwilligung.service';

describe('UpdateMailEinwilligungComponent (Update-Mail)', () => {
  const URL = `${environment.baseUrl}/api/v1/update-mail/einwilligung`;
  const KENNUNG = 'update-mail-2026-12-09';
  const WORTLAUT = {
    kennung: KENNUNG,
    text: 'Ich möchte höchstens alle vier Wochen eine Mail mit Neuigkeiten zu Gut gesagt bekommen. Ich kann das jederzeit abbestellen.',
  };
  let http: HttpTestingController;

  function erstellen() {
    TestBed.configureTestingModule({
      imports: [UpdateMailEinwilligungComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['error']) },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(UpdateMailEinwilligungComponent);
    fixture.detectChanges();
    return fixture;
  }

  function stand(eingewilligt: boolean, aktiv = true): UpdateMailEinwilligungStand {
    return { aktiv, eingewilligt, wortlaut: eingewilligt ? KENNUNG : null, aktueller_wortlaut: WORTLAUT };
  }

  afterEach(() => http.verify());

  it('zeigt ohne Schalter und ohne Ja nichts', () => {
    const fixture = erstellen();
    http.expectOne(URL).flush(stand(false, false));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('mat-checkbox')).toBeNull();
  });

  it('zeigt den Wortlaut als eigenes Häkchen mit Überschrift, nichts vorausgewählt', () => {
    const fixture = erstellen();
    http.expectOne(URL).flush(stand(false));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('h3')?.textContent).toContain('Neuigkeiten per Mail');
    expect(element.querySelector('mat-checkbox')?.textContent).toContain('höchstens alle vier Wochen');
    expect(element.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBeFalse();
  });

  it('willigt mit dem Haken ein und widerruft mit dem Entfernen, je mit Kennung des Wortlauts', () => {
    const fixture = erstellen();
    http.expectOne(URL).flush(stand(false));
    fixture.detectChanges();
    const haken = fixture.nativeElement.querySelector('input[type="checkbox"]') as HTMLInputElement;

    haken.click();
    const ja = http.expectOne({ method: 'PUT', url: URL });
    expect(ja.request.body).toEqual({ eingewilligt: true, wortlaut: KENNUNG });
    ja.flush(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('eingeschaltet');

    haken.click();
    const nein = http.expectOne({ method: 'PUT', url: URL });
    expect(nein.request.body).toEqual({ eingewilligt: false, wortlaut: KENNUNG });
    nein.flush(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('abbestellt');
  });

  it('lässt ein Ja ohne Schalter nur noch widerrufen', () => {
    const fixture = erstellen();
    http.expectOne(URL).flush(stand(true, false));
    fixture.detectChanges();
    const haken = fixture.nativeElement.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(haken.checked).toBeTrue();
    expect(haken.disabled).toBeFalse();

    haken.click();
    http.expectOne({ method: 'PUT', url: URL }).flush(null);
    fixture.detectChanges();

    // Danach gibt es nichts mehr anzubieten: Das Häkchen bleibt gesperrt stehen.
    expect(haken.checked).toBeFalse();
    expect(haken.disabled).toBeTrue();
  });

  it('springt bei einem Fehler zurück und sagt es', () => {
    const fixture = erstellen();
    http.expectOne(URL).flush(stand(false));
    fixture.detectChanges();
    const haken = fixture.nativeElement.querySelector('input[type="checkbox"]') as HTMLInputElement;

    haken.click();
    fixture.detectChanges(); // wie in der App: nach dem Klick läuft die Änderungserkennung
    expect(haken.checked).toBeTrue();
    http.expectOne({ method: 'PUT', url: URL }).flush('', { status: 500, statusText: 'Fehler' });
    fixture.detectChanges();

    expect(haken.checked).toBeFalse();
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('nicht geklappt');
  });

  it('verweist mit „Mehr dazu“ auf den Absatz der Datenschutzerklärung', () => {
    const fixture = erstellen();
    http.expectOne(URL).flush(stand(false));
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector('a.mehr') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe('Mehr dazu');
    expect(link.getAttribute('href')).toBe('/datenschutz#neuigkeiten-per-mail');
  });
});
