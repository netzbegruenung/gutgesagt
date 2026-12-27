import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';

import { KontoBlattComponent } from './konto-blatt.component';
import { KontoMenueComponent } from './konto-menue.component';

/** „Deine Meinung“ im Blatt am Handy, unter „Hilfe und Feedback“. */
describe('KontoBlattComponent - Deine Meinung', () => {
  const LINK = 'https://umfrage.example.org/r?tool=gutgesagt';
  let weggeklickt: jasmine.Spy;
  let dismiss: jasmine.Spy;

  function hilfeEbene(link: string | null): HTMLElement {
    weggeklickt = jasmine.createSpy('weggeklickt');
    dismiss = jasmine.createSpy('dismiss');
    TestBed.configureTestingModule({
      imports: [KontoBlattComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: MAT_BOTTOM_SHEET_DATA,
          useValue: {
            umfrageLink: signal(link),
            umfrage: { weggeklickt },
            umfrageGeklickt: KontoMenueComponent.prototype.umfrageGeklickt,
            levelText: () => 'Level 1',
            meilensteinNeu: () => false,
            redaktion: () => false,
            admin: () => false,
            fortschrittPfad: '/fortschritt',
          },
        },
        { provide: MatBottomSheetRef, useValue: { dismiss } },
      ],
    });
    const fixture = TestBed.createComponent(KontoBlattComponent);
    fixture.detectChanges();
    const seite = fixture.nativeElement as HTMLElement;
    seite.querySelector<HTMLButtonElement>('[data-testid="blatt-hilfe"]')!.click();
    fixture.detectChanges();
    return seite;
  }

  it('ohne Link kein Eintrag', () => {
    const seite = hilfeEbene(null);
    expect(seite.textContent).toContain('Feedback');
    expect(seite.querySelector('[data-testid="umfrage-eintrag"]')).toBeNull();
  });

  it('mit Link: unverändert, im neuen Tab, ohne Referrer; der Klick merkt und schließt das Blatt', () => {
    const schreiben = spyOn(localStorage, 'setItem');
    const a = hilfeEbene(LINK).querySelector<HTMLAnchorElement>('[data-testid="umfrage-eintrag"]')!;
    expect(a.getAttribute('href')).toBe(LINK);
    expect(a.rel).toBe('noopener noreferrer');
    expect(a.target).toBe('_blank');
    // Der Aufbau schreibt nichts
    expect(schreiben).not.toHaveBeenCalled();
    expect(weggeklickt).not.toHaveBeenCalled();
    a.addEventListener('click', (e) => e.preventDefault());
    a.click();
    expect(weggeklickt).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalled();
  });
});
