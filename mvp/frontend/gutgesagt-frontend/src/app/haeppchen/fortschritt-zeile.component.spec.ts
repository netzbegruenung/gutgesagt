import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';

import { AuthService, UserInfo } from '../auth/auth.service';
import { FunktionenService } from '../services/funktionen.service';
import { SpielgefuehlService, SpielgefuehlStand, SpielgefuehlStufe } from '../services/spielgefuehl.service';
import { FORTSCHRITT_ZEILE_SCHALTER, FortschrittZeileComponent } from './fortschritt-zeile.component';

describe('FortschrittZeileComponent: „Punkte sammeln, nur für dich?“', () => {
  const stand = (stufe: SpielgefuehlStufe | null): SpielgefuehlStand => ({ stufe }) as SpielgefuehlStand;
  let schalter: ReturnType<typeof signal<boolean>>;
  let nachUndNach: ReturnType<typeof signal<boolean>>;
  let angemeldet: boolean;
  let bekannt: SpielgefuehlStand | null | undefined;
  let laden: jasmine.Spy<(still?: boolean) => Observable<SpielgefuehlStand | null>>;
  let waehlen: jasmine.Spy;

  let sitzung: BehaviorSubject<UserInfo | null>;
  let fixture: ComponentFixture<FortschrittZeileComponent>;
  const person = (isAuthenticated: boolean): UserInfo => ({ isAuthenticated, userId: 'kim', userName: null, claims: null });
  const finden = (): HTMLElement | null => {
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('[data-testid="fortschritt-zeile"]');
  };

  function zeile(): HTMLElement | null {
    sitzung ??= new BehaviorSubject<UserInfo | null>(person(angemeldet));
    const an = jasmine.createSpy('an').and.callFake((name: string) => (name === FORTSCHRITT_ZEILE_SCHALTER ? schalter : nachUndNach));
    TestBed.configureTestingModule({
      imports: [FortschrittZeileComponent],
      providers: [
        provideRouter([]),
        { provide: FunktionenService, useValue: { an } },
        { provide: SpielgefuehlService, useValue: { stand$: new BehaviorSubject(bekannt), laden, waehlen } },
        {
          provide: AuthService,
          useValue: { userInfo$: sitzung },
        },
      ],
    });
    fixture = TestBed.createComponent(FortschrittZeileComponent);
    expect(an.calls.allArgs()).toEqual([[FORTSCHRITT_ZEILE_SCHALTER], ['nach_und_nach']]);
    return finden();
  }

  beforeEach(() => {
    schalter = signal(true);
    nachUndNach = signal(false);
    angemeldet = true;
    sitzung = undefined!;
    bekannt = undefined;
    laden = jasmine.createSpy('laden').and.returnValue(of(stand(null)));
    waehlen = jasmine.createSpy('waehlen');
  });

  it('angemeldet und noch nie geantwortet: ein Link zur vorhandenen Frage, der nichts wählt', () => {
    const p = zeile()!;
    const link = p.querySelector('a')!;
    expect(link.textContent).toBe('Punkte sammeln, nur für dich?');
    expect(link.getAttribute('href')).toBe('/fortschritt');
    expect(p.textContent).toContain('Freiwillig, jederzeit abschaltbar.');
    expect(p.querySelector('button, input')).toBeNull();
    expect(waehlen).not.toHaveBeenCalled();
    expect(laden).toHaveBeenCalledOnceWith(true);
  });

  it('Schalter aus: keine Zeile und keine Abfrage; geht er an, kommt sie', () => {
    schalter.set(false);
    expect(zeile()).toBeNull();
    expect(laden).not.toHaveBeenCalled();
    schalter.set(true);
    expect(finden()).not.toBeNull();
  });

  it('Schalter nach_und_nach allein zeigt die Zeile auch; wer schon gewählt hat, bekommt keine', () => {
    schalter.set(false);
    nachUndNach.set(true);
    expect(zeile()).not.toBeNull();
    TestBed.resetTestingModule();
    laden.and.returnValue(of(stand('fuer_mich')));
    expect(zeile()).toBeNull();
  });

  it('kommt die Sitzung erst später, erscheint die Zeile dann', () => {
    sitzung = new BehaviorSubject<UserInfo | null>(null);
    expect(zeile()).toBeNull();
    sitzung.next(person(true));
    expect(finden()).not.toBeNull();
  });

  it('ohne Anmeldung: keine Zeile und keine Abfrage', () => {
    angemeldet = false;
    expect(zeile()).toBeNull();
    expect(laden).not.toHaveBeenCalled();
  });

  for (const stufe of ['fuer_mich', 'rangliste', 'aus'] as const) {
    it(`Stufe „${stufe}“ schon gewählt: keine Zeile, auch wenn hier noch der alte Stand liegt`, () => {
      bekannt = stand(null);
      laden.and.returnValue(of(stand(stufe)));
      expect(zeile()).toBeNull();
      expect(laden).toHaveBeenCalledOnceWith(true);
    });
  }

  it('Spielgefühl nicht angeboten oder nicht ladbar: keine Zeile', () => {
    laden.and.returnValue(of(null));
    expect(zeile()).toBeNull();
    TestBed.resetTestingModule();
    laden.and.returnValue(throwError(() => ({ status: 500 })));
    expect(zeile()).toBeNull();
  });
});
