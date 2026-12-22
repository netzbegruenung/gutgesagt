import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { UebungWunschService, UebungWunschStand } from '../services/uebung-wunsch.service';
import { DasWillIchComponent } from './das-will-ich.component';

describe('DasWillIchComponent', () => {
  let fixture: ComponentFixture<DasWillIchComponent>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<UebungWunschService>;
  let navigiert: jasmine.Spy;

  const stand = (teil: Partial<UebungWunschStand> = {}): UebungWunschStand => ({
    aktiv: true,
    gespeichert: true,
    angemeldet: true,
    meine: false,
    anzahl: null,
    ...teil,
  });

  function starten(s: UebungWunschStand | null): void {
    service = jasmine.createSpyObj<UebungWunschService>('UebungWunschService', ['stand', 'setzen']);
    service.stand.and.returnValue(of(s));
    TestBed.configureTestingModule({
      imports: [DasWillIchComponent],
      providers: [provideRouter([]), { provide: UebungWunschService, useValue: service }],
    });
    navigiert = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(DasWillIchComponent);
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  const knopf = () => el.querySelector<HTMLButtonElement>('[data-testid="das-will-ich"]')!;
  const zeile = () => (el.querySelector('[data-testid="wunsch-zahl"]')?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const tippen = () => {
    knopf().click();
    fixture.detectChanges();
  };

  it('ohne Schalter nur der Knopf „Mitschreiben“', () => {
    starten(null);
    expect(knopf()).toBeNull();
    expect(el.querySelector('[data-testid="zum-mitschreiben"]')?.textContent?.trim()).toBe('Mitschreiben');
  });

  it('unter fünf keine Zahl; Weg zum Mitschreiben', () => {
    starten(stand());
    expect(knopf().textContent?.trim()).toBe('Das will ich');
    expect(knopf().getAttribute('aria-pressed')).toBe('false');
    expect(zeile()).toBe('');
    const link = el.querySelector('[data-testid="zum-mitschreiben"]')!;
    expect(link.textContent?.trim()).toBe('Bis dahin: Mitschreiben ›');
    expect(link.getAttribute('href')).toBe('/mitschreiben');
  });

  it('tippen setzt die Stimme, noch einmal nimmt sie zurück', () => {
    starten(stand({ anzahl: 11 }));
    expect(zeile()).toBe('11 wollen das.');

    service.setzen.and.returnValue(of(stand({ meine: true, anzahl: 12 })));
    tippen();
    expect(service.setzen).toHaveBeenCalledWith(true);
    expect(knopf().textContent).toContain('✓');
    expect(knopf().getAttribute('aria-pressed')).toBe('true');
    expect(zeile()).toBe('12 wollen das. Noch mal tippen nimmt es zurück.');

    service.setzen.and.returnValue(of(stand({ anzahl: 11 })));
    tippen();
    expect(service.setzen).toHaveBeenCalledWith(false);
    expect(knopf().getAttribute('aria-pressed')).toBe('false');
    expect(zeile()).toBe('11 wollen das.');
  });

  it('ohne Konto führt der Knopf zur Anmeldung, ohne zu speichern', () => {
    starten(stand({ angemeldet: false }));
    expect(knopf().hasAttribute('aria-pressed')).toBeFalse();
    tippen();
    expect(service.setzen).not.toHaveBeenCalled();
    expect(navigiert).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/' } });
  });

  it('Fehler beim Speichern: ein Satz, der Stand bleibt', () => {
    starten(stand());
    service.setzen.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    tippen();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('nicht geklappt');
    expect(knopf().getAttribute('aria-pressed')).toBe('false');
  });
});
