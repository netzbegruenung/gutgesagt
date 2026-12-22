import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { UEBUNG_EINREICHEN_URL } from '../services/uebung-einreichen.service';
import { leereUebung, UebungEinreichenComponent } from './uebung-einreichen.component';

describe('UebungEinreichenComponent', () => {
  let fixture: ComponentFixture<UebungEinreichenComponent>;
  let http: HttpTestingController;
  const seite = () => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [UebungEinreichenComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    fixture = TestBed.createComponent(UebungEinreichenComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const antworten = (aktiv: boolean, einreichungen: unknown[] = []) => {
    http.expectOne(UEBUNG_EINREICHEN_URL).flush({ aktiv, einreichungen });
    fixture.detectChanges();
  };

  it('zeigt ohne Schalter kein Formular, die eigenen mit Grund aber schon', () => {
    antworten(false, [{ id: 'e1', art: 'antworten', inhalt: leereUebung(), status: 'abgelehnt', grund: 'Ton passt nicht' }]);
    expect(seite().querySelector('form')).toBeNull();
    expect(seite().querySelector('[data-testid="eigene-uebung"]')!.textContent).toContain('Ton passt nicht');
  });

  it('schickt die Übung mit der Kennung des CC0-Hinweises', () => {
    antworten(true);
    const komponente = fixture.componentInstance;
    komponente.einreichen({ invalid: false, resetForm: () => undefined } as never);
    const anfrage = http.expectOne({ method: 'POST', url: UEBUNG_EINREICHEN_URL });
    expect(anfrage.request.body.art).toBe('antworten');
    expect(anfrage.request.body.cc0_wortlaut).toContain('formular');
    anfrage.flush({ aktiv: true, einreichungen: [] });
    expect(komponente.meldung()).toContain('Redaktion');
  });

  it('nennt den Grund des Servers, wenn er nicht annimmt', () => {
    antworten(true);
    fixture.componentInstance.einreichen({ invalid: false } as never);
    http.expectOne({ method: 'POST', url: UEBUNG_EINREICHEN_URL })
      .flush({ detail: 'Es warten schon 5 Übungen.' }, { status: 409, statusText: 'Conflict' });
    expect(fixture.componentInstance.meldung()).toBe('Es warten schon 5 Übungen.');
  });
});
