import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';

import { environment } from '../../environments/environment';
import { UpdateMailAbbestellenComponent } from './update-mail-abbestellen.component';

describe('UpdateMailAbbestellenComponent (Abmeldelink der Update-Mail)', () => {
  const URL = `${environment.baseUrl}/api/v1/update-mail/abbestellen`;
  let http: HttpTestingController;

  function erstellen(fragment: string | null) {
    TestBed.configureTestingModule({
      imports: [UpdateMailAbbestellenComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(UpdateMailAbbestellenComponent);
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => http.verify());

  it('meldet mit einem Klick ab: das Token aus dem Teil hinter #, ohne Anmeldung', () => {
    const fixture = erstellen('t=v1.abc');
    const anfrage = http.expectOne({ method: 'POST', url: URL });
    expect(anfrage.request.body).toEqual({ token: 'v1.abc' });
    anfrage.flush({ abbestellt: true });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent!;
    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Abbestellt');
    expect(text).toContain('keine Neuigkeiten per Mail mehr');
  });

  it('sagt bei einem alten Link, wo es sonst geht', () => {
    const fixture = erstellen('t=v1.alt');
    http.expectOne({ method: 'POST', url: URL }).flush({ abbestellt: false });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent!;
    expect(text).toContain('gilt nicht mehr');
    expect(text).toContain('Datenschutz-Einstellungen');
  });

  it('ohne Token fragt sie nichts', () => {
    const fixture = erstellen(null);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('gilt nicht mehr');
  });

  it('bietet nach einem Fehler einen neuen Versuch an', () => {
    const fixture = erstellen('t=v1.abc');
    http.expectOne({ method: 'POST', url: URL }).flush('', { status: 502, statusText: 'Bad Gateway' });
    fixture.detectChanges();
    const knopf = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();

    knopf.click();
    http.expectOne({ method: 'POST', url: URL }).flush({ abbestellt: true });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Abbestellt');
  });
});
